package com.mcreatik.gallery.billing;

import java.sql.Date;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.util.List;
import java.util.Locale;
import java.util.UUID;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import com.mcreatik.gallery.config.GalleryProperties;
import com.mcreatik.gallery.mail.Mailer;

/**
 * Once a day, for studios on a storage plan (Starter, Pro, Studio):
 * <ul>
 * <li><b>Plan ended</b> (the day after its paid-until date): uploads and new events stop, the galleries stay open.
 * Every gallery gets the dates the older per-event rules already act on: closed on paid-until + {@value
 * BillingService#OFFLINE_DAYS} days ("This gallery has expired") and its photos deleted on paid-until + {@value
 * BillingService#DELETE_DAYS} days by the retention job. Renewing clears them again (BillingService.reopenGalleries).
 * One email per step to the studio, not one per gallery: ended, offline, and five days before deletion.</li>
 * <li><b>Storage nearly full</b>: one email at 80 % and one at 100 % of the plan.</li>
 * </ul>
 */
@Component
public class StoragePlanJob {

    private static final Logger log = LoggerFactory.getLogger(StoragePlanJob.class);
    static final int LAST_WARNING_DAYS = 5;
    private static final DateTimeFormatter DAY = DateTimeFormatter.ofPattern("d MMMM yyyy", Locale.ENGLISH);

    private record Lapsed(UUID studioId, String email, String name, String plan, LocalDate paidUntil, LocalDate noticeFor,
                          int stage) {
    }

    private final JdbcTemplate jdbc;
    private final BillingService billing;
    private final Mailer mailer;
    private final GalleryProperties properties;

    public StoragePlanJob(JdbcTemplate jdbc, BillingService billing, Mailer mailer, GalleryProperties properties) {
        this.jdbc = jdbc;
        this.billing = billing;
        this.mailer = mailer;
        this.properties = properties;
    }

    /** 09:50 in India, just after the gallery lifecycle job. */
    @Scheduled(cron = "0 20 4 * * *", zone = "UTC")
    public void run() {
        LocalDate today = BillingService.today();
        lapsed(today);
        storageWarnings();
    }

    private String dashboard() {
        return properties.publicGalleryBaseUrl().replaceAll("/+$", "") + "/admin";
    }

    @Transactional
    public void lapsed(LocalDate today) {
        List<Lapsed> rows = jdbc.query("""
                SELECT id, email, display_name, plan, plan_paid_until, plan_notice_for, plan_notice_stage FROM admin_users
                WHERE plan IN ('STARTER', 'PRO', 'STUDIO') AND role <> 'SUPER_ADMIN' AND NOT disabled
                  AND plan_paid_until IS NOT NULL AND plan_paid_until < ?""",
                (rs, n) -> new Lapsed(rs.getObject(1, UUID.class), rs.getString(2), rs.getString(3), rs.getString(4),
                        rs.getDate(5).toLocalDate(), rs.getDate(6) == null ? null : rs.getDate(6).toLocalDate(), rs.getInt(7)),
                Date.valueOf(today));
        for (Lapsed s : rows) {
            int stage = s.paidUntil().equals(s.noticeFor()) ? s.stage() : 0; // a new paid-until date starts again
            LocalDate offline = s.paidUntil().plusDays(BillingService.OFFLINE_DAYS);
            LocalDate delete = s.paidUntil().plusDays(BillingService.DELETE_DAYS);
            String label = BillingService.Plan.valueOf(s.plan()).label();
            int next = stage;
            if (stage < 1) {
                // Every gallery still holding photos gets the closing and deletion dates; the per-gallery emails of the
                // older rules are marked as sent, because this one email covers them all.
                jdbc.update("""
                        UPDATE events SET active_until = ?, retention_until = ?, expiry_warned_for = ?, expiry_notified_for = ?
                        WHERE owner_id = ? AND photos_deleted_at IS NULL""",
                        Date.valueOf(offline), Date.valueOf(delete), Date.valueOf(offline), Date.valueOf(offline), s.studioId());
                send(s, "Your " + label + " plan has ended: renew to keep your galleries", """
                        Your McreatiK %s plan ended on %s.

                        New photos and new events are paused. Your galleries stay open for guests and couples until %s.
                        After that they go offline, and all photos are deleted for good on %s.

                        Renew now and everything carries on as before, nothing is lost:
                        %s
                        """.formatted(label, DAY.format(s.paidUntil()), DAY.format(offline), DAY.format(delete), dashboard()));
                next = 1;
            }
            if (next < 2 && today.isAfter(offline)) {
                send(s, "Your galleries are offline: renew before " + DAY.format(delete), """
                        Your McreatiK %s plan ended on %s, so your galleries are now offline for guests and couples.

                        All photos are deleted for good on %s. Renew before then and every gallery comes back at once:
                        %s
                        """.formatted(label, DAY.format(s.paidUntil()), DAY.format(delete), dashboard()));
                next = 2;
            }
            if (next < 3 && !today.isBefore(delete.minusDays(LAST_WARNING_DAYS))) {
                send(s, "Last reminder: your photos are deleted on " + DAY.format(delete), """
                        Your McreatiK %s plan ended on %s. All your galleries' photos are deleted for good on %s.

                        Renew now to keep them, or download what you need before then:
                        %s
                        """.formatted(label, DAY.format(s.paidUntil()), DAY.format(delete), dashboard()));
                next = 3;
            }
            if (next != stage || !s.paidUntil().equals(s.noticeFor())) {
                jdbc.update("UPDATE admin_users SET plan_notice_for = ?, plan_notice_stage = ? WHERE id = ?",
                        Date.valueOf(s.paidUntil()), next, s.studioId());
            }
        }
    }

    /** One email when a plan reaches 80 % and one at 100 %; sent again only after usage drops below 70 %. */
    public void storageWarnings() {
        List<UUID> studios = jdbc.queryForList("""
                SELECT id FROM admin_users WHERE plan IN ('STARTER', 'PRO', 'STUDIO') AND role <> 'SUPER_ADMIN' AND NOT disabled""",
                UUID.class);
        for (UUID id : studios) {
            BillingService.PlanStatus p = billing.planStatus(id);
            if (p.limitGb() <= 0) {
                continue;
            }
            int pct = (int) (p.usedBytes() * 100 / (p.limitGb() * BillingService.GB));
            Integer warned = jdbc.queryForObject("SELECT storage_warned_pct FROM admin_users WHERE id = ?", Integer.class, id);
            int level = pct >= 100 ? 100 : pct >= 80 ? 80 : 0;
            if (pct < 70 && warned != null && warned > 0) {
                jdbc.update("UPDATE admin_users SET storage_warned_pct = 0 WHERE id = ?", id);
            } else if (level > 0 && (warned == null || level > warned)) {
                var row = jdbc.queryForMap("SELECT email, display_name FROM admin_users WHERE id = ?", id);
                String used = String.format(Locale.ENGLISH, "%.1f", p.usedBytes() / (double) BillingService.GB);
                mailer.send((String) row.get("email"), level == 100 ? "Your storage is full" : "Your storage is 80% full", """
                        Hello %s,

                        You use %s GB of your %s plan's %d GB.%s

                        To free space, open an old event and delete its photos (download them first if you need them),
                        or move to a bigger plan:
                        %s

                        McreatiK Instant Memories
                        """.formatted(row.get("display_name"), used, p.plan().label(), p.limitGb(),
                        level == 100 ? " New photos for client galleries are paused, and live events have a little room left."
                                : "", dashboard()));
                jdbc.update("UPDATE admin_users SET storage_warned_pct = ? WHERE id = ?", level, id);
            }
        }
    }

    private void send(Lapsed s, String subject, String body) {
        if (s.email() != null && !s.email().isBlank()) {
            mailer.send(s.email(), subject, "Hello " + (s.name() == null ? "there" : s.name()) + ",\n\n" + body
                    + "\nMcreatiK Instant Memories\n");
        }
        log.info("Storage plan notice to studio {}: {}", s.studioId(), subject);
    }
}
