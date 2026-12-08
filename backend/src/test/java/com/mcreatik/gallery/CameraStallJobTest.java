package com.mcreatik.gallery;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.contains;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.clearInvocations;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;

import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;
import java.util.UUID;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.test.context.bean.override.mockito.MockitoBean;

import com.mcreatik.gallery.mail.Mailer;
import com.mcreatik.gallery.support.IntegrationTest;
import com.mcreatik.gallery.uploader.CameraStallJob;

/** Photos stop at a live event while the laptop stays online: the studio and McreatiK hear about it, once. */
class CameraStallJobTest extends IntegrationTest {

    @MockitoBean
    Mailer mailer;
    @Autowired
    CameraStallJob job;

    private UUID uploader(String event) throws Exception {
        createUploader(eventId(event), "Main camera");
        return jdbc.queryForObject("SELECT id FROM uploaders WHERE event_id = ?::uuid", UUID.class, eventId(event));
    }

    private void state(UUID id, Instant seen, Boolean connected, Instant lastPhoto, String error) {
        jdbc.update("UPDATE uploaders SET last_seen_at = ?, camera_connected = ?, camera_last_photo_at = ?, last_error = ? WHERE id = ?",
                Timestamp.from(seen), connected, lastPhoto == null ? null : Timestamp.from(lastPhoto), error, id);
    }

    @Test
    void aSilentCameraAtALiveEventIsReportedOncePerGap() throws Exception {
        UUID id = uploader(createEvent("Hanvika test", "LIVE"));
        Instant now = Instant.now();
        state(id, now, false, now.minus(Duration.ofMinutes(10)), null);
        assertThat(job.check(now)).as("10 quiet minutes: maybe a break").isZero();

        state(id, now, false, now.minus(Duration.ofMinutes(25)), null);
        assertThat(job.check(now)).isEqualTo(1);
        verify(mailer).send(eq("admin@mcreatik.test"), contains("No new photos since"), contains("Hanvika test"));
        clearInvocations(mailer);
        assertThat(job.check(now.plusSeconds(120))).as("one email per gap").isZero();

        // Photos flow again, then stop again: a new gap, a new email.
        Instant later = now.plus(Duration.ofHours(1));
        state(id, later, false, later.minus(Duration.ofMinutes(21)), null);
        assertThat(job.check(later)).isEqualTo(1);
    }

    @Test
    void aProblemTheUploaderNamesIsReportedSooner() throws Exception {
        UUID id = uploader(createEvent("Address test", "LIVE"));
        Instant now = Instant.now();
        state(id, now, false, now.minus(Duration.ofMinutes(6)),
                "Camera can't reach the laptop: the laptop's address changed from 192.168.43.7 to 192.168.43.12.");
        assertThat(job.check(now)).isEqualTo(1);
        verify(mailer).send(anyString(), contains("Camera can't reach the laptop"), contains("192.168.43.12"));
    }

    @Test
    void noAlertWhenItIsFine() throws Exception {
        Instant now = Instant.now();
        UUID connected = uploader(createEvent("Connected", "LIVE"));
        state(connected, now, true, now.minus(Duration.ofMinutes(40)), null); // camera there, just not shooting
        UUID offline = uploader(createEvent("Laptop off", "LIVE"));
        state(offline, now.minus(Duration.ofMinutes(10)), false, now.minus(Duration.ofMinutes(40)), null);
        UUID fresh = uploader(createEvent("Setting up", "LIVE"));
        state(fresh, now, false, null, null); // no photo yet
        UUID done = uploader(createEvent("Finished", "COMPLETED"));
        state(done, now, false, now.minus(Duration.ofMinutes(40)), null);
        UUID ended = uploader(createEvent("Ended long ago", "LIVE"));
        state(ended, now, false, now.minus(Duration.ofHours(8)), null);
        UUID paused = uploader(createEvent("Paused", "LIVE"));
        state(paused, now, false, now.minus(Duration.ofMinutes(40)), null);
        jdbc.update("UPDATE uploaders SET paused = true WHERE id = ?", paused);
        assertThat(job.check(now)).isZero();
        verify(mailer, never()).send(anyString(), anyString(), anyString());
    }
}
