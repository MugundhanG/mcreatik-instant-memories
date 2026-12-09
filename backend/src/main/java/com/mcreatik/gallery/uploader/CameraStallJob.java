package com.mcreatik.gallery.uploader;

import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.List;
import java.util.Locale;
import java.util.UUID;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import com.mcreatik.gallery.config.GalleryProperties;
import com.mcreatik.gallery.mail.Mailer;

/**
 * Photos stopped during a live event, and nobody noticed (Hanvika, 8 December 2026: a phone hotspot gave the laptop a
 * new address at 7 pm; the laptop stayed online, the camera couldn't reach it, nobody knew for hours). Every two
 * minutes this looks at live events whose laptop is online but whose camera isn't sending, and emails the studio and
 * McreatiK once per gap:
 * <ul>
 *   <li>after {@link #KNOWN_PROBLEM} when the uploader names the problem (laptop address changed, camera refused);</li>
 *   <li>after {@link #QUIET} of silence otherwise, worded softly: photographers take breaks.</li>
 * </ul>
 * A paused camera, a laptop that is offline (the dashboard shows that) and an event that never got a photo are left out.
 */
@Component
public class CameraStallJob {

    private static final Logger log = LoggerFactory.getLogger(CameraStallJob.class);
    static final Duration KNOWN_PROBLEM = Duration.ofMinutes(5);
    static final Duration QUIET = Duration.ofMinutes(20);
    /** Older silences are an event that ended without being marked completed: no email. */
    static final Duration TOO_OLD = Duration.ofHours(6);
    private static final DateTimeFormatter TIME = DateTimeFormatter.ofPattern("h:mm a", Locale.ENGLISH)
            .withZone(ZoneId.of("Asia/Kolkata"));

    record Stall(UUID uploaderId, String camera, String problem, Instant lastPhoto, String eventName, String studioEmail,
                 String studioName) {
    }

    private final JdbcTemplate jdbc;
    private final Mailer mailer;
    private final GalleryProperties properties;

    public CameraStallJob(JdbcTemplate jdbc, Mailer mailer, GalleryProperties properties) {
        this.jdbc = jdbc;
        this.mailer = mailer;
        this.properties = properties;
    }

    @Scheduled(fixedDelay = 120_000, initialDelay = 90_000)
    public void scheduled() {
        try {
            check(Instant.now());
        } catch (RuntimeException e) {
            log.warn("Camera stall check failed: {}", e.toString());
        }
    }

    /** One pass; returns how many alerts went out. Public for tests. */
    public int check(Instant now) {
        List<Stall> candidates = jdbc.query("""
                SELECT u.id, u.name, u.last_error,
                       GREATEST(u.camera_last_photo_at, (SELECT max(p.uploaded_at) FROM photos p WHERE p.uploader_id = u.id)),
                       e.name, a.email, a.display_name
                FROM uploaders u
                JOIN events e ON e.id = u.event_id
                JOIN admin_users a ON a.id = e.owner_id
                WHERE e.status = 'LIVE' AND e.photos_deleted_at IS NULL
                  AND u.last_seen_at > ? AND NOT u.paused AND COALESCE(u.camera_connected, false) = false
                  AND (u.stall_alerted_at IS NULL
                       OR u.stall_alerted_at < GREATEST(u.camera_last_photo_at,
                              (SELECT max(p.uploaded_at) FROM photos p WHERE p.uploader_id = u.id)))""",
                (rs, n) -> new Stall(rs.getObject(1, UUID.class), rs.getString(2), rs.getString(3),
                        rs.getTimestamp(4) == null ? null : rs.getTimestamp(4).toInstant(), rs.getString(5),
                        rs.getString(6), rs.getString(7)),
                java.sql.Timestamp.from(now.minus(Duration.ofMinutes(3))));
        int sent = 0;
        for (Stall s : candidates) {
            if (s.lastPhoto() == null) {
                continue; // never sent a photo yet: setting up, not a stall
            }
            Duration silent = Duration.between(s.lastPhoto(), now);
            boolean known = s.problem() != null && !s.problem().isBlank();
            if (silent.compareTo(TOO_OLD) > 0 || silent.compareTo(known ? KNOWN_PROBLEM : QUIET) < 0) {
                continue;
            }
            alert(s, silent, known);
            jdbc.update("UPDATE uploaders SET stall_alerted_at = ? WHERE id = ?", java.sql.Timestamp.from(now), s.uploaderId());
            sent++;
        }
        return sent;
    }

    private void alert(Stall s, Duration silent, boolean known) {
        String since = TIME.format(s.lastPhoto());
        String subject = (known ? "Camera can't reach the laptop: " : "No new photos since " + since + ": ") + s.eventName();
        String body = """
                Hello %s,

                %s

                Event: %s
                Camera: %s
                Last photo received: %s (%d minutes ago)
                %s
                What to do:
                1. Look at the uploader on the laptop: it says what is wrong and what to type into the camera.
                2. If its Server number changed, type the new one into the camera's FTP settings.
                3. Check the camera's Wi-Fi / FTP is on, and the camera and laptop are on the same Wi-Fi.
                4. Photos taken meanwhile are safe on the camera's card: upload them later (duplicates are skipped).

                Tip: Camera Wi-Fi from the laptop (in the uploader) keeps the address the same for the whole event.

                McreatiK Instant Memories
                """.formatted(s.studioName() == null ? "there" : s.studioName(),
                known ? "The camera at your live event has stopped sending photos to the laptop."
                        : "No new photos have arrived from the camera at your live event for a while. If the"
                        + " photographer is still shooting, please check the camera's Wi-Fi. If the event has"
                        + " finished or it's a break, you can ignore this email.",
                s.eventName(), s.camera(), since, silent.toMinutes(),
                known ? "Uploader says: " + s.problem() + "\n" : "");
        if (s.studioEmail() != null && !s.studioEmail().isBlank()) {
            mailer.send(s.studioEmail(), subject, body);
        }
        String admin = properties.security().bootstrapAdminEmail();
        if (admin != null && !admin.isBlank() && !admin.equalsIgnoreCase(s.studioEmail())) {
            mailer.send(admin, "[Studio alert] " + subject, body);
        }
        log.info("Camera stall alert for {} / {} ({} min silent, known problem: {})", s.eventName(), s.camera(),
                silent.toMinutes(), known);
    }
}
