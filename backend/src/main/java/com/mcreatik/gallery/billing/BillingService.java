package com.mcreatik.gallery.billing;

import java.sql.Date;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.List;
import java.util.Locale;
import java.util.UUID;

import org.springframework.dao.DuplicateKeyException;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.mcreatik.gallery.common.ApiException;
import com.mcreatik.gallery.event.EventType;
import com.mcreatik.gallery.face.FaceSearchService;

/**
 * Studio plans, event allowances and everything a studio buys.
 * <ul>
 * <li><b>Plans:</b> PER_EVENT (every event bought), the monthly packs MAIN_2 / MAIN_4 / QUICK_2 / QUICK_4 (2 or 4
 * events each calendar month, India time), UNLIMITED, and the older MONTHLY ({@code monthly_quota} events, then
 * extra events at {@code extra_event_price}).</li>
 * <li><b>Main covers Quick:</b> a Main pack or a Main credit also covers a Quick event; a Quick pack or credit never
 * covers a Main event.</li>
 * <li><b>Packs are paid month by month</b> ({@code plan_paid_until}); the allowance stops {@value #GRACE_DAYS} days
 * after that date unless renewed. Bought events never expire.</li>
 * <li><b>Carry-over:</b> a pack's unused events of last month can be used this month (one month only), counted
 * from the event charges, so nothing extra is stored.</li>
 * </ul>
 * Purchases ({@link Item}) are paid by UPI QR with the transaction ID (applied straight away, then checked by McreatiK:
 * approved, or rejected and reversed). The price is always the server's.
 */
@Service
public class BillingService {

    public enum Plan {
        PER_EVENT, MAIN_2, MAIN_4, QUICK_2, QUICK_4, MONTHLY, UNLIMITED,
        /** Monthly storage plans (from December 2026): unlimited events, one storage pool, galleries open while paid. */
        STARTER, PRO, STUDIO;

        /** One of the monthly storage plans, the only plans sold now. */
        public boolean storage() {
            return this == STARTER || this == PRO || this == STUDIO;
        }

        /** A monthly pack paid month by month. */
        public boolean pack() {
            return this == MAIN_2 || this == MAIN_4 || this == QUICK_2 || this == QUICK_4;
        }

        int monthlyEvents(int legacyQuota) {
            return switch (this) {
                case MAIN_2, QUICK_2 -> 2;
                case MAIN_4, QUICK_4 -> 4;
                case MONTHLY -> legacyQuota;
                default -> 0;
            };
        }

        /** Whether this month's allowance can be used for an event of this type. */
        boolean covers(EventType type) {
            return switch (this) {
                case MAIN_2, MAIN_4, MONTHLY -> type == EventType.MAIN || type == EventType.QUICK;
                case QUICK_2, QUICK_4 -> type == EventType.QUICK;
                default -> false;
            };
        }

        String label() {
            return switch (this) {
                case MAIN_2 -> "Main 2-event";
                case MAIN_4 -> "Main 4-event";
                case QUICK_2 -> "Quick 2-event";
                case QUICK_4 -> "Quick 4-event";
                case STARTER -> "Starter";
                case PRO -> "Pro";
                case STUDIO -> "Studio";
                default -> "monthly";
            };
        }
    }

    /**
     * What a payment buys. STORAGE: GB for one event, priced per GB per month for the months the gallery has left;
     * CLIENT_SETUP: client galleries (one used per gallery created), with the storage and open months chosen for it;
     * EXTEND: more open months for one event, per GB of its storage quota per month;
     * STORAGE_EXTEND: both at once (GB added and months added, one payment);
     * FACE_SEARCH: the "Find my photos" add-on for one Main or Quick event (price by event type);
     * FACE_PACK: Find my photos for a paid-up pack's events, month by month ({@code quantity} = months), priced per pack.
     */
    public enum Item { MAIN_EVENT, QUICK_EVENT, UPGRADE, PLAN, STORAGE, CLIENT_SETUP, EXTEND, STORAGE_EXTEND, FACE_SEARCH, FACE_PACK }

    /**
     * Prices (₹ a month) and storage (GB) of the three monthly plans, set by McreatiK. A year costs 10 months.
     * Find my photos comes with Pro and Studio: {@code proFaceEvents} / {@code studioFaceEvents} new events a month
     * (0 = no limit). Starter has none.
     */
    public record StoragePlans(int starterPrice, int proPrice, int studioPrice, int starterGb, int proGb, int studioGb,
                               Integer proFaceEvents, Integer studioFaceEvents) {
        public int faceEvents(Plan plan) {
            return switch (plan) {
                case PRO -> proFaceEvents == null ? 0 : proFaceEvents;
                case STUDIO -> studioFaceEvents == null ? 0 : studioFaceEvents;
                default -> -1; // none
            };
        }

        public int price(Plan plan) {
            return switch (plan) {
                case STARTER -> starterPrice;
                case PRO -> proPrice;
                case STUDIO -> studioPrice;
                default -> 0;
            };
        }

        public int gb(Plan plan) {
            return switch (plan) {
                case STARTER -> starterGb;
                case PRO -> proGb;
                case STUDIO -> studioGb;
                default -> 0;
            };
        }

        /** What {@code months} months cost: a full year is charged as 10 months. */
        public int amount(Plan plan, int months) {
            return price(plan) * (months == 12 ? 10 : months);
        }
    }

    /**
     * A studio's storage plan right now. {@code active}: paid up (uploads and new events allowed). After it ends the
     * galleries stay open until {@code offlineOn} and the photos are deleted on {@code deleteOn} unless renewed.
     */
    public record PlanStatus(Plan plan, boolean storagePlan, boolean active, LocalDate paidUntil, long usedBytes,
                             int limitGb, int extraGb, LocalDate offlineOn, LocalDate deleteOn, StoragePlans plans,
                             boolean free) {
    }

    /** After a storage plan ends: galleries stay viewable this long, then go offline; deleted after DELETE_DAYS. */
    public static final int OFFLINE_DAYS = 15;
    public static final int DELETE_DAYS = 30;
    /** Live (Main / Quick) events may go this far past a full plan, so an event is never cut off midway. */
    static final double LIVE_BUFFER = 1.10;

    /** A new studio's free trial event: this much storage, open this many days from the event date, no face search. */
    public static final int TRIAL_GB = 5;
    public static final int TRIAL_DAYS = 14;

    /** One GB as storage is counted and sold (1024^3 bytes). */
    public static final long GB = 1024L * 1024 * 1024;
    static final int MAX_GB_PER_PAYMENT = 1000;
    /** The smallest amount of storage sold at a time (custom sizes start here). */
    public static final int MIN_GB_PER_PAYMENT = 5;

    static final ZoneId INDIA = ZoneId.of("Asia/Kolkata");
    static final int MAX_EVENTS_PER_PAYMENT = 50;
    static final int MAX_MONTHS_PER_PAYMENT = 12;
    /** A pack keeps working this many days after its paid-until date (time to renew). */
    static final int GRACE_DAYS = 3;

    /**
     * Prices and the UPI details. {@code perEventPrice} is the single Main event price; {@code extraEventPrice} and
     * {@code monthlyPrice} belong to the older MONTHLY plan; {@code main2ExtraPrice} etc. are what an extra event costs on
     * a paid-up pack. When saving, a missing (null) newer price keeps its value.
     */
    public record Settings(String upiId, String payeeName, int perEventPrice, Integer extraEventPrice, Integer monthlyPrice,
                           Integer quickPrice, Integer main2Price, Integer main4Price, Integer quick2Price,
                           Integer quick4Price, Integer upgradePrice, Integer upgradeGuests, Integer storageGbPrice,
                           Integer freeStorageGb, Integer clientSetupPrice, Integer activeMonths,
                           Integer main2ExtraPrice, Integer main4ExtraPrice, Integer quick2ExtraPrice,
                           Integer quick4ExtraPrice, Integer quickPackMainPrice, Integer faceSearchMainPrice,
                           Integer faceSearchQuickPrice, Integer freeStorageGbQuick, Integer facePackMain2Price,
                           Integer facePackMain4Price, Integer facePackQuick2Price, Integer facePackQuick4Price) {

        /** What Find my photos adds to this pack a month (the pack's own price is on top). */
        int facePackPrice(Plan plan) {
            return switch (plan) {
                case MAIN_2 -> facePackMain2Price;
                case MAIN_4 -> facePackMain4Price;
                case QUICK_2 -> facePackQuick2Price;
                case QUICK_4 -> facePackQuick4Price;
                default -> 0;
            };
        }

        /** Storage included with a new event of this type: {@code freeStorageGb} for Main, its own value for Quick. */
        public int includedStorageGb(EventType type) {
            return type == EventType.QUICK ? freeStorageGbQuick : freeStorageGb;
        }

        /** What one event past the pack's monthly allowance costs while the pack is paid up. */
        int extraPrice(Plan plan) {
            return switch (plan) {
                case MAIN_2 -> main2ExtraPrice;
                case MAIN_4 -> main4ExtraPrice;
                case QUICK_2 -> quick2ExtraPrice;
                case QUICK_4 -> quick4ExtraPrice;
                default -> 0;
            };
        }

        int packPrice(Plan plan) {
            return switch (plan) {
                case MAIN_2 -> main2Price;
                case MAIN_4 -> main4Price;
                case QUICK_2 -> quick2Price;
                case QUICK_4 -> quick4Price;
                case MONTHLY -> monthlyPrice == null ? 0 : monthlyPrice;
                default -> 0;
            };
        }
    }

    /**
     * {@code method}: always UPI_QR (checked by McreatiK). {@code months}: the months bought (EXTEND, CLIENT_SETUP).
     * {@code applied}: what it bought is already added (false while a new studio's payment waits for McreatiK).
     */
    public record Payment(UUID id, UUID studioId, String studioName, int events, int unitPrice, int amount, String utr,
                          String status, String note, Instant createdAt, Instant reviewedAt, String method,
                          Item item, UUID eventId, String eventName, Plan plan, int months, boolean applied) {
    }

    /** Every current price, for the dashboard (the server prices each purchase again). */
    public record Prices(int main, int quick, int main2, int main4, int quick2, int quick4, int upgrade, int upgradeGuests,
                         int storageGb, int freeStorageGb, int clientSetup, int activeMonths,
                         int main2Extra, int main4Extra, int quick2Extra, int quick4Extra, int quickPackMain,
                         int faceSearchMain, int faceSearchQuick, int freeStorageGbQuick,
                         int facePackMain2, int facePackMain4, int facePackQuick2, int facePackQuick4) {
    }

    /**
     * {@code free}: McreatiK itself or an unlimited studio. {@code monthlyQuota} / {@code usedThisMonth}: the pack's
     * events this month; {@code carryOver}: last month's unused events still usable. {@code credits} is
     * {@code mainCredits + quickCredits}; {@code unitPrice} / {@code quickUnitPrice} are what one more Main / Quick event costs this studio
     * (the pack's extra price while a pack is paid up); {@code monthlyPrice}
     * what this plan costs a month. {@code packActive}: paid up (or within the grace days).
     */
    public record Summary(Plan plan, boolean free, int monthlyQuota, int usedThisMonth, int credits, int unitPrice,
                          int monthlyPrice, String upiId, String payeeName, List<Payment> payments,
                          int mainCredits, int quickCredits, int carryOver, boolean packActive, LocalDate planPaidUntil,
                          Prices prices, int clientCredits, int quickUnitPrice, LocalDate facePackPaidUntil,
                          boolean facePackActive, int trialEvents) {
    }

    /**
     * What a purchase costs this studio right now. {@code events}: how many (events, months, GB). {@code months}: the
     * months charged (STORAGE, EXTEND, CLIENT_SETUP); {@code includedGb} / {@code includedMonths}: what every Main or
     * Quick event already includes free (shown in the price breakdown; the server only prices what is on top).
     */
    public record Quote(Item item, int events, int unitPrice, int amount, UUID eventId, Plan plan, int storageGb,
                        int months, int includedGb, int includedMonths) {
        Quote(Item item, int events, int unitPrice, int amount, UUID eventId, Plan plan) {
            this(item, events, unitPrice, amount, eventId, plan, 0, 0, 0, 0);
        }
    }

    /** A purchase as asked for; {@link #normalize} fills the defaults. {@code months}: 0 = the item's default. */
    public record Purchase(Item item, int quantity, UUID eventId, Plan plan, int storageGb, int months) {
    }

    public record StudioBilling(UUID studioId, Plan plan, int monthlyQuota, int usedThisMonth, int credits,
                                int mainCredits, int quickCredits, LocalDate planPaidUntil, boolean packActive,
                                int clientCredits, int extraStorageGb) {
    }

    private final JdbcTemplate jdbc;
    private final FaceSearchService faces;

    public BillingService(JdbcTemplate jdbc, FaceSearchService faces) {
        this.jdbc = jdbc;
        this.faces = faces;
    }

    record Account(String role, Plan plan, int legacyQuota, int mainCredits, int quickCredits, LocalDate paidUntil,
                   LocalDate planSince, int clientCredits, int extraStorageGb) {
        /** A storage plan that is paid up: uploads and new events allowed. */
        boolean storageActive(LocalDate today) {
            return plan.storage() && paidUntil != null && !today.isAfter(paidUntil);
        }

        boolean free() {
            return "SUPER_ADMIN".equals(role) || plan == Plan.UNLIMITED;
        }

        int monthlyEvents() {
            return plan.monthlyEvents(legacyQuota);
        }

        /** MONTHLY studios were never asked to renew in the app, so their allowance doesn't lapse. */
        boolean packActive(LocalDate today) {
            if (plan == Plan.MONTHLY) {
                return true;
            }
            return plan.pack() && paidUntil != null && !today.isAfter(paidUntil.plusDays(GRACE_DAYS));
        }
    }

    private Account account(UUID studioId, boolean lock) {
        List<Account> rows = jdbc.query("""
                SELECT role, plan, monthly_quota, main_credits, quick_credits, plan_paid_until, plan_since, client_credits,
                       extra_storage_gb
                FROM admin_users WHERE id = ?""" + (lock ? " FOR UPDATE" : ""), (rs, n) -> new Account(rs.getString(1),
                Plan.valueOf(rs.getString(2)), rs.getInt(3), rs.getInt(4), rs.getInt(5),
                rs.getDate(6) == null ? null : rs.getDate(6).toLocalDate(), rs.getDate(7).toLocalDate(), rs.getInt(8),
                rs.getInt(9)), studioId);
        if (rows.isEmpty()) {
            throw ApiException.notFound("Studio");
        }
        return rows.getFirst();
    }

    static LocalDate today() {
        return LocalDate.now(INDIA);
    }

    static Instant monthStart() {
        return monthStart(today());
    }

    private static Instant monthStart(LocalDate day) {
        return day.withDayOfMonth(1).atStartOfDay(INDIA).toInstant();
    }

    private int charges(UUID studioId, String kind, Instant from, Instant to) {
        return jdbc.queryForObject("SELECT count(*) FROM event_charges WHERE owner_id = ? AND kind = ? AND created_at >= ? AND created_at < ?",
                Integer.class, studioId, kind, Timestamp.from(from), Timestamp.from(to));
    }

    /** This month's pack events used, counted from the day the current plan started (a new pack starts fresh). */
    private int usedThisMonth(UUID studioId, Account a) {
        Instant since = a.planSince().atStartOfDay(INDIA).toInstant();
        Instant from = since.isAfter(monthStart()) ? since : monthStart();
        return charges(studioId, "QUOTA", from, Instant.now().plusSeconds(60));
    }

    /**
     * Last month's unused pack events, minus those already used this month. Only for a pack that was already this
     * studio's plan before this month began (a pack bought or changed this month has no last month).
     */
    int carryOver(UUID studioId, Account a) {
        LocalDate today = today();
        if (!a.plan().pack() || !a.packActive(today) || !a.planSince().isBefore(today.withDayOfMonth(1))) {
            return 0;
        }
        Instant thisMonth = monthStart(today);
        Instant lastMonth = monthStart(today.minusMonths(1));
        int unused = Math.max(0, a.monthlyEvents() - charges(studioId, "QUOTA", lastMonth, thisMonth));
        return Math.max(0, unused - charges(studioId, "CARRY", thisMonth, Instant.now().plusSeconds(60)));
    }

    public StoragePlans storagePlans() {
        return jdbc.queryForObject("""
                SELECT starter_price, pro_price, studio_price, starter_gb, pro_gb, studio_gb, pro_face_events, studio_face_events
                FROM billing_settings""",
                (rs, n) -> new StoragePlans(rs.getInt(1), rs.getInt(2), rs.getInt(3), rs.getInt(4), rs.getInt(5), rs.getInt(6),
                        rs.getInt(7), rs.getInt(8)));
    }

    public StoragePlans updateStoragePlans(StoragePlans p) {
        int[] v = {p.starterPrice(), p.proPrice(), p.studioPrice(), p.starterGb(), p.proGb(), p.studioGb()};
        for (int x : v) {
            if (x < 1 || x > 100_000) {
                throw ApiException.badRequest("INVALID_PRICE", "Prices and storage must be between 1 and 100,000");
            }
        }
        StoragePlans now = storagePlans();
        int pro = p.proFaceEvents() == null ? now.proFaceEvents() : p.proFaceEvents();
        int studio = p.studioFaceEvents() == null ? now.studioFaceEvents() : p.studioFaceEvents();
        if (pro < 0 || pro > 1000 || studio < 0 || studio > 1000) {
            throw ApiException.badRequest("INVALID_PRICE", "Find my photos events a month must be between 0 (no limit) and 1,000");
        }
        jdbc.update("""
                UPDATE billing_settings SET starter_price = ?, pro_price = ?, studio_price = ?, starter_gb = ?, pro_gb = ?, studio_gb = ?,
                       pro_face_events = ?, studio_face_events = ?""",
                v[0], v[1], v[2], v[3], v[4], v[5], pro, studio);
        return storagePlans();
    }

    /** Everything a studio stores, all its events whose photos are not deleted (same count as {@link #eventBytes}). */
    public long studioBytes(UUID studioId) {
        return jdbc.queryForObject("""
                SELECT coalesce(sum(p.media_bytes + CASE WHEN p.original_stored THEN p.file_size ELSE 0 END), 0)
                FROM photos p JOIN events e ON e.id = p.event_id
                WHERE e.owner_id = ? AND e.photos_deleted_at IS NULL AND p.status = 'READY'""", Long.class, studioId);
    }

    public PlanStatus planStatus(UUID studioId) {
        Account a = account(studioId, false);
        StoragePlans plans = storagePlans();
        LocalDate until = a.plan().storage() ? a.paidUntil() : null;
        return new PlanStatus(a.plan(), a.plan().storage(), a.storageActive(today()), until, studioBytes(studioId),
                a.plan().storage() ? plans.gb(a.plan()) + a.extraStorageGb() : 0, a.extraStorageGb(),
                until == null ? null : until.plusDays(OFFLINE_DAYS), until == null ? null : until.plusDays(DELETE_DAYS),
                plans, a.free());
    }

    /**
     * Refuses an upload that a storage plan doesn't allow: the plan ended (409 PLAN_ENDED), or the studio's storage is
     * full (409 STORAGE_FULL; a live event may use {@link #LIVE_BUFFER} more, so it is never cut off midway).
     * Returns false when the studio is not on a storage plan (the older per-event rules apply).
     */
    public boolean checkPlanStorage(UUID studioId, boolean liveEvent, long incomingBytes) {
        Account a = account(studioId, false);
        if (a.free() || !a.plan().storage()) {
            return false;
        }
        if (!a.storageActive(today())) {
            throw ApiException.conflict("PLAN_ENDED", "Your " + a.plan().label() + " plan ended on " + a.paidUntil()
                    + ". Renew it in the dashboard to upload again; your galleries are still open.");
        }
        long limit = (storagePlans().gb(a.plan()) + (long) a.extraStorageGb()) * GB;
        long used = studioBytes(studioId);
        if (used + incomingBytes > (liveEvent ? (long) (limit * LIVE_BUFFER) : limit)) {
            throw ApiException.conflict("STORAGE_FULL", String.format(Locale.ENGLISH,
                    "Your storage is full (%.1f of %d GB used). Delete an old event's photos or move to a bigger plan.",
                    used / (double) GB, limit / GB));
        }
        return true;
    }

    public Settings settings() {
        return jdbc.queryForObject("""
                SELECT upi_id, payee_name, per_event_price, extra_event_price, monthly_price, quick_price, main2_price,
                       main4_price, quick2_price, quick4_price, upgrade_price, upgrade_guests, storage_gb_price,
                       free_storage_gb, client_setup_price, active_months, main2_extra_price, main4_extra_price,
                       quick2_extra_price, quick4_extra_price, quick_pack_main_price, face_search_main_price,
                       face_search_quick_price, free_storage_gb_quick, face_pack_main2_price, face_pack_main4_price,
                       face_pack_quick2_price, face_pack_quick4_price FROM billing_settings""",
                (rs, n) -> new Settings(rs.getString(1), rs.getString(2), rs.getInt(3), rs.getInt(4), rs.getInt(5),
                        rs.getInt(6), rs.getInt(7), rs.getInt(8), rs.getInt(9), rs.getInt(10), rs.getInt(11), rs.getInt(12),
                        rs.getInt(13), rs.getInt(14), rs.getInt(15), rs.getInt(16), rs.getInt(17), rs.getInt(18),
                        rs.getInt(19), rs.getInt(20), rs.getInt(21), rs.getInt(22), rs.getInt(23), rs.getInt(24),
                        rs.getInt(25), rs.getInt(26), rs.getInt(27), rs.getInt(28)));
    }

    private static int orKeep(Integer value, int current) {
        return value == null ? current : value;
    }

    public Settings updateSettings(Settings s) {
        Settings now = settings();
        String upi = s.upiId() == null ? null : s.upiId().trim();
        if (upi != null && !upi.isEmpty() && !upi.matches("^[A-Za-z0-9._-]{2,256}@[A-Za-z0-9.-]{2,64}$")) {
            throw ApiException.badRequest("INVALID_UPI", "Enter a UPI ID like mcreatik@okicici");
        }
        int[] prices = {s.perEventPrice(), orKeep(s.extraEventPrice(), now.extraEventPrice()), orKeep(s.monthlyPrice(), now.monthlyPrice()), orKeep(s.quickPrice(), now.quickPrice()),
                orKeep(s.main2Price(), now.main2Price()), orKeep(s.main4Price(), now.main4Price()),
                orKeep(s.quick2Price(), now.quick2Price()), orKeep(s.quick4Price(), now.quick4Price()),
                orKeep(s.upgradePrice(), now.upgradePrice()), orKeep(s.upgradeGuests(), now.upgradeGuests()),
                orKeep(s.storageGbPrice(), now.storageGbPrice()), orKeep(s.freeStorageGb(), now.freeStorageGb()),
                orKeep(s.clientSetupPrice(), now.clientSetupPrice()), orKeep(s.activeMonths(), now.activeMonths()),
                orKeep(s.main2ExtraPrice(), now.main2ExtraPrice()), orKeep(s.main4ExtraPrice(), now.main4ExtraPrice()),
                orKeep(s.quick2ExtraPrice(), now.quick2ExtraPrice()), orKeep(s.quick4ExtraPrice(), now.quick4ExtraPrice()),
                orKeep(s.quickPackMainPrice(), now.quickPackMainPrice()),
                orKeep(s.faceSearchMainPrice(), now.faceSearchMainPrice()),
                orKeep(s.faceSearchQuickPrice(), now.faceSearchQuickPrice()),
                orKeep(s.freeStorageGbQuick(), now.freeStorageGbQuick()),
                orKeep(s.facePackMain2Price(), now.facePackMain2Price()), orKeep(s.facePackMain4Price(), now.facePackMain4Price()),
                orKeep(s.facePackQuick2Price(), now.facePackQuick2Price()), orKeep(s.facePackQuick4Price(), now.facePackQuick4Price())};
        for (int i = 0; i < prices.length; i++) {
            // The included storage (Main, Quick) may be 0 GB; everything else must be at least 1.
            if (prices[i] < (i == 11 || i == 21 ? 0 : 1)) {
                throw ApiException.badRequest("INVALID_PRICE", "Prices must be positive");
            }
        }
        jdbc.update("""
                UPDATE billing_settings SET upi_id = ?, payee_name = ?, per_event_price = ?, extra_event_price = ?,
                       monthly_price = ?, quick_price = ?, main2_price = ?, main4_price = ?, quick2_price = ?, quick4_price = ?,
                       upgrade_price = ?, upgrade_guests = ?, storage_gb_price = ?, free_storage_gb = ?,
                       client_setup_price = ?, active_months = ?, main2_extra_price = ?, main4_extra_price = ?,
                       quick2_extra_price = ?, quick4_extra_price = ?, quick_pack_main_price = ?,
                       face_search_main_price = ?, face_search_quick_price = ?, free_storage_gb_quick = ?,
                       face_pack_main2_price = ?, face_pack_main4_price = ?, face_pack_quick2_price = ?, face_pack_quick4_price = ?""",
                upi == null || upi.isEmpty() ? null : upi, s.payeeName() == null ? null : s.payeeName().trim(),
                prices[0], prices[1], prices[2], prices[3], prices[4], prices[5], prices[6], prices[7], prices[8], prices[9],
                prices[10], prices[11], prices[12], prices[13], prices[14], prices[15], prices[16], prices[17], prices[18], prices[19], prices[20], prices[21],
                prices[22], prices[23], prices[24], prices[25]);
        return settings();
    }

    /**
     * What one event of this type costs this studio as a single purchase. On a paid-up pack an extra event costs the
     * pack's extra price (a Main pack's covers Quick events too); the older MONTHLY plan keeps its Main extra price.
     */
    private static int eventPrice(Account a, EventType type, Settings s, LocalDate today) {
        if (a.plan().pack() && a.packActive(today) && a.plan().covers(type)) {
            return s.extraPrice(a.plan());
        }
        if (type == EventType.QUICK) {
            return s.quickPrice();
        }
        if (a.plan().pack() && a.packActive(today)) {
            return s.quickPackMainPrice(); // a paid-up Quick pack: a Main event at a lower price
        }
        return a.plan() == Plan.MONTHLY ? s.extraEventPrice() : s.perEventPrice();
    }

    private static String rupees(int amount) {
        return "₹" + String.format(Locale.forLanguageTag("en-IN"), "%,d", amount);
    }

    private static String kindName(EventType type) {
        return type == EventType.QUICK ? "Quick" : "Main";
    }

    /**
     * Covers one new event, in this order: last month's carried-over pack events, this month's pack, a bought
     * credit (a Quick event may use a Main credit). Otherwise refuses with 402. Must run inside the transaction that
     * creates the event; {@link #recordCharge} completes it.
     */
    public String reserveEvent(UUID studioId, EventType type) {
        Account a = account(studioId, true);
        if (a.free()) {
            return "FREE";
        }
        if (a.plan().storage()) {
            if (a.storageActive(today())) {
                return "PLAN"; // unlimited events; only storage counts
            }
            throw new ApiException(HttpStatus.PAYMENT_REQUIRED, "PLAN_ENDED", "Your " + a.plan().label()
                    + " plan ended on " + a.paidUntil() + ". Renew it to create events.");
        }

        if (type != EventType.CLIENT && trialEvents(studioId) > 0) {
            jdbc.update("UPDATE admin_users SET trial_events = trial_events - 1 WHERE id = ?", studioId);
            return "TRIAL"; // a new studio's free trial event: small and short (TRIAL_GB, TRIAL_DAYS)
        }
        if (type == EventType.CLIENT) {
            if (a.clientCredits() > 0) {
                jdbc.update("UPDATE admin_users SET client_credits = client_credits - 1 WHERE id = ?", studioId);
                return "CLIENT";
            }
            Settings s = settings();
            throw new ApiException(HttpStatus.PAYMENT_REQUIRED, "CLIENT_PAYMENT_REQUIRED",
                    "A client gallery is " + rupees(s.clientSetupPrice()) + " to set up, plus storage at "
                            + rupees(s.storageGbPrice()) + " per GB a month. Buy one to create it.");
        }
        LocalDate today = today();
        boolean packOk = a.packActive(today) && a.plan().covers(type);
        if (packOk && carryOver(studioId, a) > 0) {
            return "CARRY";
        }
        if (packOk && usedThisMonth(studioId, a) < a.monthlyEvents()) {
            return "QUOTA";
        }
        if (type == EventType.QUICK && a.quickCredits() > 0) {
            jdbc.update("UPDATE admin_users SET quick_credits = quick_credits - 1 WHERE id = ?", studioId);
            return "CREDIT";
        }
        if (a.mainCredits() > 0) {
            jdbc.update("UPDATE admin_users SET main_credits = main_credits - 1 WHERE id = ?", studioId);
            return "CREDIT";
        }
        Settings s = settings();
        String price = "A " + kindName(type) + " event is " + rupees(eventPrice(a, type, s, today)) + ".";
        String why;
        if (a.plan() == Plan.MONTHLY && type == EventType.MAIN) {
            why = "You have used your " + a.monthlyEvents() + (a.monthlyEvents() == 1 ? " event" : " events")
                    + " for this month. Extra events are " + rupees(s.extraEventPrice()) + " each.";
        } else if (a.plan().pack() && !a.packActive(today)) {
            why = "Your " + a.plan().label() + " pack ended on " + a.paidUntil() + ". Renew it, or buy this event. " + price;
        } else if (a.plan().pack() && !a.plan().covers(type)) {
            why = "Your Quick pack covers Quick events only. " + price;
        } else if (a.plan().pack()) {
            why = "You have used your " + a.monthlyEvents() + " events for this month. Extra events on your "
                    + a.plan().label() + " pack are " + rupees(eventPrice(a, type, s, today)) + " each.";
        } else if (a.plan() == Plan.MONTHLY) {
            why = "You have used your " + a.monthlyEvents() + " events for this month. " + price;
        } else {
            why = "Choose a monthly plan to create events: unlimited events, and galleries stay open while you keep it.";
        }
        throw new ApiException(HttpStatus.PAYMENT_REQUIRED, "EVENT_PAYMENT_REQUIRED", why);
    }

    /** Open months bought with a client gallery's setup (at least 1), handed to the gallery being created (and reset). */
    public int takeClientMonths(UUID studioId) {
        Integer months = jdbc.queryForObject("SELECT client_months FROM admin_users WHERE id = ? FOR UPDATE", Integer.class, studioId);
        jdbc.update("UPDATE admin_users SET client_months = 1 WHERE id = ?", studioId);
        return months == null || months < 1 ? 1 : months;
    }

    /** Storage bought with a client gallery's setup, handed to the gallery being created (and cleared). */
    public int takeClientStorage(UUID studioId) {
        Integer gb = jdbc.queryForObject("SELECT client_storage_gb FROM admin_users WHERE id = ? FOR UPDATE", Integer.class, studioId);
        if (gb == null || gb <= 0) {
            return 0;
        }
        jdbc.update("UPDATE admin_users SET client_storage_gb = 0 WHERE id = ?", studioId);
        return gb;
    }

    public int trialEvents(UUID studioId) {
        Integer n = jdbc.queryForObject("SELECT trial_events FROM admin_users WHERE id = ?", Integer.class, studioId);
        return n == null ? 0 : n;
    }

    /** Created as a free trial event, and its studio has not taken a storage plan since (a plan lifts the limits). */
    public boolean trialLimits(UUID eventId) {
        return Boolean.TRUE.equals(jdbc.queryForObject("""
                SELECT EXISTS (SELECT 1 FROM event_charges c JOIN events e ON e.id = c.event_id
                               JOIN admin_users u ON u.id = e.owner_id
                               WHERE c.event_id = ? AND c.kind = 'TRIAL'
                                 AND NOT (u.plan IN ('STARTER', 'PRO', 'STUDIO') AND u.plan_paid_until >= ?))""",
                Boolean.class, eventId, java.sql.Date.valueOf(today())));
    }

    public void recordCharge(UUID studioId, UUID eventId, String kind) {
        jdbc.update("INSERT INTO event_charges (id, owner_id, event_id, kind) VALUES (?, ?, ?, ?)",
                UUID.randomUUID(), studioId, eventId, kind);
    }

    private static Prices prices(Settings s) {
        return new Prices(s.perEventPrice(), s.quickPrice(), s.main2Price(), s.main4Price(), s.quick2Price(),
                s.quick4Price(), s.upgradePrice(), s.upgradeGuests(), s.storageGbPrice(), s.freeStorageGb(),
                s.clientSetupPrice(), s.activeMonths(), s.main2ExtraPrice(), s.main4ExtraPrice(), s.quick2ExtraPrice(),
                s.quick4ExtraPrice(), s.quickPackMainPrice(), s.faceSearchMainPrice(), s.faceSearchQuickPrice(),
                s.freeStorageGbQuick(), s.facePackMain2Price(), s.facePackMain4Price(), s.facePackQuick2Price(),
                s.facePackQuick4Price());
    }

    /** The current prices for the public /pricing page. */
    public Prices publicPrices() {
        return prices(settings());
    }

    public Summary summary(UUID studioId) {
        Account a = account(studioId, false);
        Settings s = settings();
        LocalDate today = today();
        return new Summary(a.plan(), a.free(), a.monthlyEvents(), usedThisMonth(studioId, a), a.mainCredits() + a.quickCredits(),
                eventPrice(a, EventType.MAIN, s, today), a.plan() == Plan.MONTHLY ? s.monthlyPrice() : s.packPrice(a.plan()),
                s.upiId(), s.payeeName(), payments("p.studio_id = ?", studioId, 20),
                a.mainCredits(), a.quickCredits(), carryOver(studioId, a), a.plan().storage() ? a.storageActive(today) : a.packActive(today), a.paidUntil(), prices(s),
                a.clientCredits(), eventPrice(a, EventType.QUICK, s, today), facePackPaidUntil(studioId),
                facePackActive(studioId, a, today), trialEvents(studioId));
    }

    // ---- Find my photos with a pack ----

    LocalDate facePackPaidUntil(UUID studioId) {
        Date d = jdbc.queryForObject("SELECT face_pack_paid_until FROM admin_users WHERE id = ?", Date.class, studioId);
        return d == null ? null : d.toLocalDate();
    }

    /** The face search add-on is paid up (or within the grace days) and so is the pack it belongs to. */
    private boolean facePackActive(UUID studioId, Account a, LocalDate today) {
        LocalDate until = facePackPaidUntil(studioId);
        return a.plan().pack() && a.packActive(today) && until != null && !today.isAfter(until.plusDays(GRACE_DAYS));
    }

    /** Events switched on under the pack's face search this month (one charge each). */
    private int facePackUsed(UUID studioId) {
        return charges(studioId, "FACE", monthStart(), Instant.now().plusSeconds(60));
    }

    /**
     * Whether the studio's pack face search covers one more event of this type now: the add-on is paid up, the pack
     * covers the type (a Main pack covers Quick events too) and fewer events than the pack's monthly allowance have
     * used it this month.
     */
    public boolean facePackCovers(UUID studioId, EventType type) {
        if (type == EventType.CLIENT) {
            return false;
        }
        Account a = account(studioId, false);
        return !a.free() && facePackActive(studioId, a, today()) && a.plan().covers(type) && facePackUsed(studioId) < a.monthlyEvents();
    }

    /** Uses one of this month's pack face searches for an event; the caller checked {@link #facePackCovers}. */
    @Transactional
    /** Find my photos under a Pro or Studio plan: whether the studio has it, and this month's use of its allowance. */
    public record FacePlan(boolean included, boolean planActive, int usedThisMonth, int limit) {
        /** May switch it on for one more event now. */
        public boolean canAdd() {
            return included && planActive && (limit == 0 || usedThisMonth < limit);
        }
    }

    public FacePlan facePlan(UUID studioId) {
        Account a = account(studioId, false);
        if (!a.plan().storage()) {
            return new FacePlan(false, false, 0, 0);
        }
        int limit = storagePlans().faceEvents(a.plan());
        int used = charges(studioId, "PLAN_FACE", monthStart(), Instant.now().plusSeconds(60));
        return new FacePlan(limit >= 0, a.storageActive(today()), used, Math.max(0, limit));
    }

    /** Switching Find my photos on under the plan uses one of this month's; the event then keeps it. */
    public void useFacePlan(UUID studioId, UUID eventId) {
        recordCharge(studioId, eventId, "PLAN_FACE");
        faces.setPaid(eventId, true);
    }

    public void useFacePack(UUID studioId, UUID eventId) {
        recordCharge(studioId, eventId, "FACE");
        faces.setPaid(eventId, true);
    }

    /** Fills the defaults: a missing item is Main events (the older API sent only a count). */
    public static Purchase normalize(Item item, Integer quantity, UUID eventId, Plan plan) {
        return normalize(item, quantity, eventId, plan, null, null);
    }

    /**
     * {@code storageGb}: storage bought with one client gallery's setup (CLIENT_SETUP only). {@code months}: open months
     * for CLIENT_SETUP or EXTEND; 0 when not given (the item's default).
     */
    public static Purchase normalize(Item item, Integer quantity, UUID eventId, Plan plan, Integer storageGb, Integer months) {
        Item i = item == null ? Item.MAIN_EVENT : item;
        int q = quantity == null ? 1 : quantity;
        int m = months != null ? months : 0;
        return new Purchase(i, i == Item.UPGRADE || i == Item.EXTEND || i == Item.STORAGE_EXTEND || i == Item.FACE_SEARCH ? 1 : q, eventId, plan,
                (i == Item.CLIENT_SETUP || i == Item.STORAGE_EXTEND) && storageGb != null ? storageGb : 0,
                i == Item.CLIENT_SETUP || i == Item.EXTEND || i == Item.STORAGE_EXTEND ? m : 0);
    }

    /** The price is always the server's: the studio's plan, the current settings and what is bought. */
    public Quote quote(UUID studioId, Purchase p) {
        return quote(studioId, account(studioId, false), p);
    }

    private Quote quote(UUID studioId, Account a, Purchase p) {
        Settings s = settings();
        // The storage plans are what the dashboard sells. The older items still price for events bought before them
        // (and keep their tests), but the dashboard no longer offers them.
        if (p.item() == Item.PLAN) {
            Plan wanted = p.plan() == null ? a.plan() : p.plan();
            if (wanted.storage()) {
                return storagePlanQuote(studioId, a, wanted, p.quantity());
            }
        }
        return switch (p.item()) {
            case MAIN_EVENT, QUICK_EVENT -> {
                if (a.free()) {
                    throw ApiException.badRequest("NOT_NEEDED", "Your plan has no event limit");
                }
                if (p.quantity() < 1 || p.quantity() > MAX_EVENTS_PER_PAYMENT) {
                    throw ApiException.badRequest("INVALID_EVENTS", "Buy between 1 and " + MAX_EVENTS_PER_PAYMENT + " events at a time");
                }
                int price = eventPrice(a, p.item() == Item.QUICK_EVENT ? EventType.QUICK : EventType.MAIN, s, today());
                yield new Quote(p.item(), p.quantity(), price, p.quantity() * price, null, null);
            }
            case UPGRADE -> {
                if (p.eventId() == null) {
                    throw ApiException.badRequest("INVALID_EVENT", "Choose the event to upgrade");
                }
                List<String> type = jdbc.queryForList("SELECT event_type FROM events WHERE id = ? AND owner_id = ?",
                        String.class, p.eventId(), studioId);
                if (type.isEmpty()) {
                    throw ApiException.notFound("Event");
                }
                if (!EventType.QUICK.name().equals(type.getFirst())) {
                    throw ApiException.conflict("NOT_QUICK", "Only a Quick event can be upgraded to Main");
                }
                yield new Quote(Item.UPGRADE, 1, s.upgradePrice(), s.upgradePrice(), p.eventId(), null);
            }
            case FACE_SEARCH -> {
                ownedEvent(studioId, p.eventId());
                if (account(studioId, false).plan().storage()) {
                    throw ApiException.conflict("PLAN_INCLUDES", "Find my photos comes with the Pro and Studio plans: switch it on in the event's Settings.");
                }
                var row = jdbc.queryForMap("SELECT event_type, face_search_enabled, face_search_paid FROM events WHERE id = ?", p.eventId());
                if (EventType.CLIENT.name().equals(row.get("event_type"))) {
                    throw ApiException.badRequest("NOT_AVAILABLE", "Face search is for guest galleries (Main and Quick events)");
                }
                if (Boolean.TRUE.equals(row.get("face_search_enabled"))) {
                    throw ApiException.conflict("ALREADY_ENABLED", "Face search is already on for this event");
                }
                if (Boolean.TRUE.equals(row.get("face_search_paid"))) {
                    throw ApiException.conflict("ALREADY_PAID", "Face search is already paid for this event: turn it on in Settings");
                }
                if (trialLimits(p.eventId())) {
                    throw ApiException.conflict("NOT_IN_TRIAL", "Find my photos is not part of the free event. Choose a monthly plan to add it.");
                }
                if (facePackCovers(studioId, EventType.valueOf((String) row.get("event_type")))) {
                    throw ApiException.conflict("INCLUDED_IN_PACK", "Included in your pack's face search: turn it on in Settings");
                }
                int price = EventType.QUICK.name().equals(row.get("event_type")) ? s.faceSearchQuickPrice() : s.faceSearchMainPrice();
                yield new Quote(Item.FACE_SEARCH, 1, price, price, p.eventId(), null);
            }
            case FACE_PACK -> {
                if (a.free()) {
                    throw ApiException.badRequest("NOT_NEEDED", "Face search is free on your plan");
                }
                if (!a.plan().pack() || !a.packActive(today())) {
                    throw ApiException.badRequest("PACK_NEEDED", "Face search for a pack needs a paid-up monthly pack");
                }
                if (p.quantity() < 1 || p.quantity() > MAX_MONTHS_PER_PAYMENT) {
                    throw ApiException.badRequest("INVALID_MONTHS", "Pay for 1 to " + MAX_MONTHS_PER_PAYMENT + " months at a time");
                }
                int price = s.facePackPrice(a.plan());
                yield new Quote(Item.FACE_PACK, p.quantity(), price, p.quantity() * price, null, a.plan());
            }
            case PLAN -> {
                if (a.free()) {
                    throw ApiException.badRequest("NOT_NEEDED", "Your plan has no event limit");
                }
                Plan plan = p.plan() == null ? a.plan() : p.plan();
                if (!plan.pack()) {
                    throw ApiException.badRequest("INVALID_PLAN", "Choose a monthly pack: Main or Quick, 2 or 4 events");
                }
                if (p.quantity() < 1 || p.quantity() > MAX_MONTHS_PER_PAYMENT) {
                    throw ApiException.badRequest("INVALID_MONTHS", "Pay for 1 to " + MAX_MONTHS_PER_PAYMENT + " months at a time");
                }
                int price = s.packPrice(plan);
                yield new Quote(Item.PLAN, p.quantity(), price, p.quantity() * price, null, plan);
            }
            case CLIENT_SETUP -> {
                if (a.free()) {
                    throw ApiException.badRequest("NOT_NEEDED", "Your plan has no event limit");
                }
                if (p.quantity() < 1 || p.quantity() > MAX_EVENTS_PER_PAYMENT) {
                    throw ApiException.badRequest("INVALID_EVENTS", "Buy between 1 and " + MAX_EVENTS_PER_PAYMENT + " client galleries at a time");
                }
                int gb = p.storageGb();
                if (gb < 0 || gb > MAX_GB_PER_PAYMENT || (gb > 0 && gb < MIN_GB_PER_PAYMENT)) {
                    throw ApiException.badRequest("INVALID_GB", "Storage is " + MIN_GB_PER_PAYMENT + " to " + MAX_GB_PER_PAYMENT + " GB");
                }
                if (gb > 0 && p.quantity() != 1) {
                    throw ApiException.badRequest("INVALID_EVENTS", "Buy one client gallery at a time when adding its storage");
                }
                int months = p.months() == 0 ? 1 : p.months();
                if (months < 1 || months > MAX_MONTHS_PER_PAYMENT) {
                    throw ApiException.badRequest("INVALID_MONTHS", "Choose 1 to " + MAX_MONTHS_PER_PAYMENT + " months");
                }
                // Storage for the months chosen, from the day the gallery is created. A client gallery has no free storage.
                int storage = gb * s.storageGbPrice() * months;
                yield new Quote(Item.CLIENT_SETUP, p.quantity(), s.clientSetupPrice(),
                        p.quantity() * s.clientSetupPrice() + storage, null, null, gb, months, 0, 0);
            }
            case STORAGE -> {
                if (a.free()) {
                    throw ApiException.badRequest("NOT_NEEDED", "Your plan has no storage limit");
                }
                ownedEvent(studioId, p.eventId());
                if (p.quantity() < MIN_GB_PER_PAYMENT || p.quantity() > MAX_GB_PER_PAYMENT) {
                    throw ApiException.badRequest("INVALID_GB", "Add between " + MIN_GB_PER_PAYMENT + " and " + MAX_GB_PER_PAYMENT + " GB at a time");
                }
                int months = monthsLeft(p.eventId(), s.activeMonths());
                int perGb = s.storageGbPrice() * months;
                yield new Quote(Item.STORAGE, p.quantity(), perGb, p.quantity() * perGb, p.eventId(), null, 0, months, 0, 0);
            }
            case STORAGE_EXTEND -> quoteStorageExtend(studioId, a, s, p);
            case EXTEND -> {
                if (a.free()) {
                    throw ApiException.badRequest("NOT_NEEDED", "Your plan has no time limit: change the date in the event settings");
                }
                ownedEvent(studioId, p.eventId());
                Boolean deleted = jdbc.queryForObject("SELECT photos_deleted_at IS NOT NULL FROM events WHERE id = ?",
                        Boolean.class, p.eventId());
                if (Boolean.TRUE.equals(deleted)) {
                    throw ApiException.conflict("EVENT_DELETED", "This gallery's files have been deleted");
                }
                int months = p.months() == 0 ? s.activeMonths() : p.months();
                if (months < 1 || months > MAX_MONTHS_PER_PAYMENT) {
                    throw ApiException.badRequest("INVALID_MONTHS", "Choose 1 to " + MAX_MONTHS_PER_PAYMENT + " months");
                }
                // All the storage the gallery holds is charged for the extra months; the free 5 GB covers only the
                // months every Main or Quick event already includes.
                int gb = Math.max(storageQuotaGb(p.eventId()), gbFor(eventBytes(p.eventId())));
                int perMonth = gb * s.storageGbPrice();
                yield new Quote(Item.EXTEND, gb, perMonth, months * perMonth, p.eventId(), null, 0, months,
                        s.freeStorageGb(), s.activeMonths());
            }
        };
    }

    /**
     * STORAGE_EXTEND: the GB added are charged for the months the gallery has left; the storage it will then hold
     * (the quota plus the GB added, or what it already stores if that is more) is charged for the months added. The
     * 5 GB x 3 months included with every Main or Quick event is never charged.
     */
    private Quote quoteStorageExtend(UUID studioId, Account a, Settings s, Purchase p) {
        if (a.free()) {
            throw ApiException.badRequest("NOT_NEEDED", "Your plan has no storage or time limit");
        }
        ownedEvent(studioId, p.eventId());
        int gb = p.storageGb();
        int addMonths = p.months();
        if (gb < 0 || gb > MAX_GB_PER_PAYMENT || (gb > 0 && gb < MIN_GB_PER_PAYMENT)) {
            throw ApiException.badRequest("INVALID_GB", "Add between " + MIN_GB_PER_PAYMENT + " and " + MAX_GB_PER_PAYMENT + " GB at a time");
        }
        if (addMonths < 0 || addMonths > MAX_MONTHS_PER_PAYMENT) {
            throw ApiException.badRequest("INVALID_MONTHS", "Choose 0 to " + MAX_MONTHS_PER_PAYMENT + " months");
        }
        if (gb == 0 && addMonths == 0) {
            throw ApiException.badRequest("NOTHING_TO_BUY", "Choose storage, months, or both");
        }
        if (addMonths > 0) {
            Boolean deleted = jdbc.queryForObject("SELECT photos_deleted_at IS NOT NULL FROM events WHERE id = ?",
                    Boolean.class, p.eventId());
            if (Boolean.TRUE.equals(deleted)) {
                throw ApiException.conflict("EVENT_DELETED", "This gallery's files have been deleted");
            }
        }
        int price = s.storageGbPrice();
        int left = monthsLeft(p.eventId(), s.activeMonths());
        int after = Math.max(storageQuotaGb(p.eventId()) + gb, gbFor(eventBytes(p.eventId())));
        int amount = gb * price * left + after * price * addMonths;
        return new Quote(Item.STORAGE_EXTEND, gb, price, amount, p.eventId(), null, gb, addMonths,
                s.freeStorageGb(), s.activeMonths());
    }

    private int storageQuotaGb(UUID eventId) {
        return jdbc.queryForObject("SELECT storage_quota_gb FROM events WHERE id = ?", Integer.class, eventId);
    }

    private void ownedEvent(UUID studioId, UUID eventId) {
        if (eventId == null) {
            throw ApiException.badRequest("INVALID_EVENT", "Choose the event");
        }
        if (jdbc.queryForObject("SELECT count(*) FROM events WHERE id = ? AND owner_id = ?", Integer.class, eventId, studioId) == 0) {
            throw ApiException.notFound("Event");
        }
    }

    /**
     * Months storage is charged for when bought now: what is left of the gallery's open period, whole months rounded
     * up (a new gallery: its full period), at least 1. A gallery with no end date is charged the full period.
     */
    int monthsLeft(UUID eventId, int activeMonths) {
        Date until = jdbc.queryForObject("SELECT active_until FROM events WHERE id = ?", Date.class, eventId);
        return monthsLeft(until == null ? null : until.toLocalDate(), today(), activeMonths);
    }

    /**
     * A storage plan for {@code months} months (12 = a year, charged as 10). Changing from another storage plan that is
     * still running credits its unused days; moving to a smaller plan needs the photos to fit it.
     */
    private Quote storagePlanQuote(UUID studioId, Account a, Plan plan, int months) {
        if (a.free()) {
            throw ApiException.badRequest("NOT_NEEDED", "Your account has no storage limit");
        }
        if (months != 1 && months != 12) {
            throw ApiException.badRequest("INVALID_MONTHS", "Plans are paid monthly or yearly");
        }
        StoragePlans plans = storagePlans();
        long used = studioBytes(studioId);
        if (used > (plans.gb(plan) + (long) a.extraStorageGb()) * GB) {
            throw ApiException.conflict("TOO_SMALL", String.format(Locale.ENGLISH,
                    "You store %.1f GB: %s holds %d GB. Delete old events' photos first, or choose a bigger plan.",
                    used / (double) GB, plan.label(), plans.gb(plan)));
        }
        int amount = plans.amount(plan, months);
        if (a.plan().storage() && a.plan() != plan && a.storageActive(today())) {
            long daysLeft = java.time.temporal.ChronoUnit.DAYS.between(today(), a.paidUntil());
            int credit = (int) Math.round(plans.price(a.plan()) * daysLeft / 30.0);
            amount = Math.max(0, amount - credit);
        }
        return new Quote(Item.PLAN, months, plans.price(plan), amount, null, plan, plans.gb(plan), months, 0, 0);
    }

    public static int monthsLeft(LocalDate activeUntil, LocalDate today, int activeMonths) {
        if (activeUntil == null) {
            return Math.max(1, activeMonths);
        }
        if (!activeUntil.isAfter(today)) {
            return 1;
        }
        int months = (int) java.time.temporal.ChronoUnit.MONTHS.between(today, activeUntil);
        return today.plusMonths(months).isBefore(activeUntil) ? months + 1 : Math.max(1, months);
    }

    /** Whole GB to charge for this many bytes (at least 1). */
    public static int gbFor(long bytes) {
        return (int) Math.max(1, (bytes + GB - 1) / GB);
    }

    /** Everything an event stores (READY photos only; abandoned uploads store nothing): web versions, thumbnails, kept originals. */
    public long eventBytes(UUID eventId) {
        return jdbc.queryForObject("""
                SELECT coalesce(sum(media_bytes + CASE WHEN original_stored THEN file_size ELSE 0 END), 0)
                FROM photos WHERE event_id = ? AND status = 'READY'""", Long.class, eventId);
    }

    /** McreatiK itself or an unlimited studio: no prices, no storage limit, dates set by hand. */
    public boolean freeAccount(UUID studioId) {
        return account(studioId, false).free();
    }

    /** The couple's gallery of a live event, locked for unpaid storage, comes back once its storage is covered. */
    void unlockIfCovered(UUID eventId) {
        jdbc.update("""
                UPDATE events SET client_gallery_enabled = true, client_gallery_locked = false, storage_locked = false
                WHERE id = ? AND storage_locked AND storage_quota_gb::bigint * ? >= ?""", eventId, GB, eventBytes(eventId));
    }

    /**
     * Gives (sign 1) or takes back (sign -1, a rejected payment) what a payment bought. Runs in the caller's
     * transaction, right after the payment row changed state, so it happens exactly once.
     */
    void apply(UUID studioId, Item item, int quantity, UUID eventId, Plan plan, int sign) {
        apply(studioId, item, quantity, eventId, plan, sign, 0, 0);
    }

    void apply(UUID studioId, Item item, int quantity, UUID eventId, Plan plan, int sign, int storageGb, int boughtMonths) {
        switch (item) {
            case MAIN_EVENT -> jdbc.update("UPDATE admin_users SET main_credits = main_credits + ? WHERE id = ?", sign * quantity, studioId);
            case QUICK_EVENT -> jdbc.update("UPDATE admin_users SET quick_credits = quick_credits + ? WHERE id = ?", sign * quantity, studioId);
            case UPGRADE -> {
                // A Main event includes more storage than a Quick one: the upgrade adds the difference (a rejected
                // payment takes it back).
                Settings s = settings();
                int more = Math.max(0, s.includedStorageGb(EventType.MAIN) - s.includedStorageGb(EventType.QUICK));
                jdbc.update("""
                        UPDATE events SET event_type = ?, storage_quota_gb = GREATEST(0, storage_quota_gb + ?), updated_at = now()
                        WHERE id = ? AND owner_id = ?""",
                        sign > 0 ? EventType.MAIN.name() : EventType.QUICK.name(), sign * more, eventId, studioId);
                if (sign > 0) {
                    unlockIfCovered(eventId);
                }
            }
            case FACE_SEARCH -> {
                // On at once (indexing starts by itself); a rejected payment switches it off and deletes the face data.
                faces.setPaid(eventId, sign > 0);
                if (sign > 0) {
                    faces.enable(eventId);
                } else {
                    faces.disable(eventId);
                }
            }
            case FACE_PACK -> {
                if (sign > 0) {
                    // From its paid-until date while it is still running, otherwise from today.
                    jdbc.update("""
                            UPDATE admin_users SET face_pack_paid_until =
                                (GREATEST(coalesce(face_pack_paid_until, ?), ?) + make_interval(months => ?))::date
                            WHERE id = ?""", Date.valueOf(today()), Date.valueOf(today()), quantity, studioId);
                } else {
                    jdbc.update("""
                            UPDATE admin_users SET face_pack_paid_until = (face_pack_paid_until - make_interval(months => ?))::date
                            WHERE id = ? AND face_pack_paid_until IS NOT NULL""", quantity, studioId);
                }
            }
            case CLIENT_SETUP -> jdbc.update("""
                    UPDATE admin_users SET client_credits = client_credits + ?,
                           client_storage_gb = GREATEST(0, client_storage_gb + ?),
                           client_months = CASE WHEN ? > 0 THEN ? ELSE 1 END WHERE id = ?""",
                    sign * quantity, sign * storageGb, sign * storageGb, Math.max(1, boughtMonths), studioId);
            case STORAGE -> {
                jdbc.update("UPDATE events SET storage_quota_gb = GREATEST(0, storage_quota_gb + ?) WHERE id = ? AND owner_id = ?",
                        sign * quantity, eventId, studioId);
                if (sign > 0) {
                    unlockIfCovered(eventId);
                }
            }
            case EXTEND -> // Older payments did not record the months: they were one open period.
                    extendMonths(studioId, eventId, boughtMonths > 0 ? boughtMonths : settings().activeMonths(), sign);
            case STORAGE_EXTEND -> {
                if (quantity > 0) {
                    jdbc.update("UPDATE events SET storage_quota_gb = GREATEST(0, storage_quota_gb + ?) WHERE id = ? AND owner_id = ?",
                            sign * quantity, eventId, studioId);
                }
                if (boughtMonths > 0) {
                    extendMonths(studioId, eventId, boughtMonths, sign);
                }
                if (sign > 0) {
                    unlockIfCovered(eventId);
                }
            }
            case PLAN -> {
                if (sign > 0) {
                    // A different pack starts today; the same pack extends from its paid-until date.
                    jdbc.update("""
                            UPDATE admin_users SET
                                plan_since = CASE WHEN plan = ? THEN plan_since ELSE ? END,
                                plan_paid_until = ((CASE WHEN plan = ? AND plan_paid_until >= ? THEN plan_paid_until ELSE ? END)
                                                  + make_interval(months => ?))::date,
                                plan = ?
                            WHERE id = ?""", plan.name(), Date.valueOf(today()), plan.name(), Date.valueOf(today()),
                            Date.valueOf(today()), quantity, plan.name(), studioId);
                    if (plan.storage()) {
                        reopenGalleries(studioId);
                    }
                } else {
                    jdbc.update("UPDATE admin_users SET plan_paid_until = (plan_paid_until - make_interval(months => ?))::date WHERE id = ?",
                            quantity, studioId);
                }
            }
        }
    }

    /**
     * On a paid storage plan a gallery has no end date: every gallery of the studio that still has its photos is open
     * again (also after a lapse) and nothing is scheduled for deletion. Locks from unpaid per-event storage lift too.
     */
    void reopenGalleries(UUID studioId) {
        jdbc.update("""
                UPDATE events SET active_until = NULL, retention_until = NULL, expiry_warned_for = NULL,
                       expiry_notified_for = NULL, storage_locked = false,
                       client_gallery_enabled = CASE WHEN client_gallery_locked THEN true ELSE client_gallery_enabled END,
                       client_gallery_locked = false
                WHERE owner_id = ? AND photos_deleted_at IS NULL""", studioId);
        jdbc.update("UPDATE admin_users SET plan_notice_stage = 0, plan_notice_for = NULL WHERE id = ?", studioId);
    }

    /** More open months from the current end (or from today, if it already ended); photos deleted 30 days after. */
    private void extendMonths(UUID studioId, UUID eventId, int months, int sign) {
        if (sign > 0) {
            jdbc.update("""
                    UPDATE events SET active_until = (GREATEST(coalesce(active_until, ?), ?) + make_interval(months => ?))::date
                    WHERE id = ? AND owner_id = ?""", Date.valueOf(today()), Date.valueOf(today()), months, eventId, studioId);
        } else {
            jdbc.update("""
                    UPDATE events SET active_until = (active_until - make_interval(months => ?))::date
                    WHERE id = ? AND owner_id = ? AND active_until IS NOT NULL""", months, eventId, studioId);
        }
        jdbc.update("UPDATE events SET retention_until = (active_until + interval '30 days')::date, expiry_warned_for = NULL,"
                + " expiry_notified_for = NULL WHERE id = ? AND active_until IS NOT NULL", eventId);
    }

    /**
     * A studio McreatiK has confirmed a payment from before (or a free account): purchases are usable at once and
     * checked later. A new studio's payments are held until McreatiK finds them in the bank statement, so a made-up
     * transaction ID buys nothing.
     */
    public boolean trusted(UUID studioId) {
        return freeAccount(studioId) || Boolean.TRUE.equals(jdbc.queryForObject(
                "SELECT EXISTS (SELECT 1 FROM event_payments WHERE studio_id = ? AND status = 'APPROVED')", Boolean.class, studioId));
    }

    /** The studio paid by UPI and reports the transaction: added at once for a trusted studio, otherwise on approval. */
    @Transactional
    public Payment submitPayment(UUID studioId, Purchase purchase, String rawUtr) {
        Account a = account(studioId, true);
        Quote q = quote(studioId, a, purchase);
        String utr = rawUtr == null ? "" : rawUtr.replaceAll("\\s+", "").toUpperCase(Locale.ROOT);
        if (!utr.matches("^[A-Z0-9]{8,30}$")) {
            throw ApiException.badRequest("INVALID_UTR", "Enter the UPI transaction ID (UTR / reference number) from your payment app");
        }
        Settings s = settings();
        if (s.upiId() == null) {
            throw ApiException.conflict("UPI_NOT_SET", "Payments are not set up yet. Please contact McreatiK.");
        }
        UUID id = UUID.randomUUID();
        boolean now = trusted(studioId);
        try {
            jdbc.update("""
                    INSERT INTO event_payments (id, studio_id, events, unit_price, amount, utr, item, event_id, plan, storage_gb, months, applied)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""", id, studioId, q.events(), q.unitPrice(), q.amount(), utr,
                    q.item().name(), q.eventId(), q.plan() == null ? null : q.plan().name(), q.storageGb(), q.months(), now);
        } catch (DuplicateKeyException e) {
            throw ApiException.conflict("UTR_USED", "This transaction ID was already submitted");
        }
        if (now) {
            apply(studioId, q.item(), q.events(), q.eventId(), q.plan(), 1, q.storageGb(), q.months());
        }
        return payments("p.id = ?", id, 1).getFirst();
    }

    private record Bought(UUID studioId, Item item, int quantity, UUID eventId, Plan plan, int storageGb, int months) {
    }

    private static Bought bought(java.sql.ResultSet rs) throws java.sql.SQLException {
        String plan = rs.getString(5);
        return new Bought(rs.getObject(1, UUID.class), Item.valueOf(rs.getString(2)), rs.getInt(3),
                rs.getObject(4, UUID.class), plan == null ? null : Plan.valueOf(plan), rs.getInt(6), rs.getInt(7));
    }

    /** Main and Quick events the studio has bought (or been given) and not used yet. */
    public int credits(UUID studioId) {
        return jdbc.queryForObject("SELECT main_credits + quick_credits FROM admin_users WHERE id = ?", Integer.class, studioId);
    }

    public List<Payment> payments(String status) {
        return status == null || status.isBlank()
                ? payments("TRUE", null, 200)
                : payments("p.status = ?", status.toUpperCase(Locale.ROOT), 200);
    }

    private List<Payment> payments(String where, Object arg, int limit) {
        String sql = """
                SELECT p.id, p.studio_id, u.display_name, p.events, p.unit_price, p.amount, p.utr, p.status, p.note,
                       p.created_at, p.reviewed_at, p.method, p.item, p.event_id, e.name, p.plan, p.months, p.applied
                FROM event_payments p JOIN admin_users u ON u.id = p.studio_id LEFT JOIN events e ON e.id = p.event_id
                WHERE p.status <> 'CREATED' AND %s ORDER BY p.created_at DESC LIMIT %d""".formatted(where, limit);
        Object[] args = arg == null ? new Object[0] : new Object[] {arg};
        return jdbc.query(sql, (rs, n) -> new Payment(rs.getObject(1, UUID.class), rs.getObject(2, UUID.class),
                rs.getString(3), rs.getInt(4), rs.getInt(5), rs.getInt(6), rs.getString(7), rs.getString(8),
                rs.getString(9), rs.getTimestamp(10).toInstant(),
                rs.getTimestamp(11) == null ? null : rs.getTimestamp(11).toInstant(), rs.getString(12),
                Item.valueOf(rs.getString(13)), rs.getObject(14, UUID.class), rs.getString(15),
                rs.getString(16) == null ? null : Plan.valueOf(rs.getString(16)), rs.getInt(17), rs.getBoolean(18)), args);
    }

    /** Found in the bank statement: confirmed. A held payment's purchase is added now, exactly once. */
    @Transactional
    public void approve(UUID paymentId) {
        List<Bought> rows = jdbc.query("SELECT studio_id, item, events, event_id, plan, storage_gb, months, applied FROM event_payments WHERE id = ? AND status = 'PENDING' FOR UPDATE",
                (rs, n) -> rs.getBoolean(8) ? null : bought(rs), paymentId);
        if (rows.isEmpty()) {
            throw ApiException.conflict("NOT_PENDING", "This payment was already reviewed");
        }
        jdbc.update("UPDATE event_payments SET status = 'APPROVED', reviewed_at = now(), applied = true WHERE id = ?", paymentId);
        Bought b = rows.getFirst();
        if (b != null) {
            apply(b.studioId(), b.item(), b.quantity(), b.eventId(), b.plan(), 1, b.storageGb(), b.months());
        }
    }

    /** Not received: what it bought is taken back (an event balance may go below zero until it is sorted out). */
    @Transactional
    public void reject(UUID paymentId, String note) {
        List<Bought> rows = jdbc.query("SELECT studio_id, item, events, event_id, plan, storage_gb, months, applied FROM event_payments WHERE id = ? AND status = 'PENDING' FOR UPDATE",
                (rs, n) -> rs.getBoolean(8) ? bought(rs) : null, paymentId);
        if (rows.isEmpty()) {
            throw ApiException.conflict("NOT_PENDING", "This payment was already reviewed");
        }
        jdbc.update("UPDATE event_payments SET status = 'REJECTED', reviewed_at = now(), note = ? WHERE id = ?",
                note == null || note.isBlank() ? null : note.trim(), paymentId);
        Bought b = rows.getFirst();
        if (b != null) { // A held payment added nothing, so there is nothing to take back.
            apply(b.studioId(), b.item(), b.quantity(), b.eventId(), b.plan(), -1, b.storageGb(), b.months());
        }
    }

    public List<StudioBilling> studios() {
        LocalDate today = today();
        return jdbc.query("""
                SELECT u.id, u.plan, u.monthly_quota, u.main_credits, u.quick_credits, u.plan_paid_until, u.role, u.plan_since,
                       (SELECT count(*) FROM event_charges c WHERE c.owner_id = u.id AND c.kind = 'QUOTA'
                          AND c.created_at >= GREATEST(?, u.plan_since::timestamp AT TIME ZONE 'Asia/Kolkata')),
                       u.client_credits, u.extra_storage_gb
                FROM admin_users u ORDER BY u.created_at""", (rs, n) -> {
            Account a = new Account(rs.getString(7), Plan.valueOf(rs.getString(2)), rs.getInt(3), rs.getInt(4), rs.getInt(5),
                    rs.getDate(6) == null ? null : rs.getDate(6).toLocalDate(), rs.getDate(8).toLocalDate(), rs.getInt(10),
                    rs.getInt(11));
            return new StudioBilling(rs.getObject(1, UUID.class), a.plan(), a.monthlyEvents(), rs.getInt(9),
                    a.mainCredits() + a.quickCredits(), a.mainCredits(), a.quickCredits(), a.paidUntil(),
                    a.packActive(today) || a.storageActive(today), a.clientCredits(), a.extraStorageGb());
        }, Timestamp.from(monthStart()));
    }

    public StudioBilling updateStudio(UUID studioId, Plan plan, Integer monthlyQuota, Integer addCredits) {
        return updateStudio(studioId, plan, monthlyQuota, addCredits, null, null, null);
    }

    /**
     * McreatiK sets a studio's plan, the older MONTHLY allowance or a pack's paid-until date, and can give (or take
     * back) Main or Quick events. Moving a studio onto a pack counts as its first month paid unless a date is given.
     */
    @Transactional
    public StudioBilling updateStudio(UUID studioId, Plan plan, Integer monthlyQuota, Integer addCredits,
                                      Integer addQuickCredits, LocalDate planPaidUntil, Integer addClientCredits) {
        Account before = account(studioId, true);
        if (plan != null && plan != before.plan()) {
            jdbc.update("UPDATE admin_users SET plan = ?, plan_since = ? WHERE id = ?", plan.name(), Date.valueOf(today()), studioId);
            if ((plan.pack() || plan.storage()) && planPaidUntil == null) {
                jdbc.update("UPDATE admin_users SET plan_paid_until = ? WHERE id = ?", Date.valueOf(today().plusMonths(1)), studioId);
            }
        }
        if (planPaidUntil != null) {
            jdbc.update("UPDATE admin_users SET plan_paid_until = ? WHERE id = ?", Date.valueOf(planPaidUntil), studioId);
        }
        Account after = account(studioId, false);
        if (after.plan().storage() && after.storageActive(today())) {
            reopenGalleries(studioId);
        }
        if (monthlyQuota != null) {
            if (monthlyQuota < 0 || monthlyQuota > 1000) {
                throw ApiException.badRequest("INVALID_QUOTA", "The monthly allowance must be between 0 and 1000");
            }
            jdbc.update("UPDATE admin_users SET monthly_quota = ? WHERE id = ?", monthlyQuota, studioId);
        }
        if (addCredits != null && addCredits != 0) {
            jdbc.update("UPDATE admin_users SET main_credits = main_credits + ? WHERE id = ?", addCredits, studioId);
        }
        if (addQuickCredits != null && addQuickCredits != 0) {
            jdbc.update("UPDATE admin_users SET quick_credits = quick_credits + ? WHERE id = ?", addQuickCredits, studioId);
        }
        if (addClientCredits != null && addClientCredits != 0) {
            jdbc.update("UPDATE admin_users SET client_credits = client_credits + ? WHERE id = ?", addClientCredits, studioId);
        }
        return studios().stream().filter(s -> s.studioId().equals(studioId)).findFirst().orElseThrow();
    }

    /** McreatiK gives a studio storage on top of its plan (a custom deal, or more than the biggest plan). */
    public void setExtraStorage(UUID studioId, int gb) {
        if (gb < 0 || gb > 100_000) {
            throw ApiException.badRequest("INVALID_STORAGE", "Extra storage must be between 0 and 100,000 GB");
        }
        account(studioId, false);
        jdbc.update("UPDATE admin_users SET extra_storage_gb = ? WHERE id = ?", gb, studioId);
    }

    /** A pack due for renewal within {@code days} days, not yet reminded for this period. */
    public record RenewalDue(UUID studioId, String email, String name, Plan plan, LocalDate paidUntil, int price) {
    }

    public List<RenewalDue> renewalsDue(int days) {
        Settings s = settings();
        LocalDate today = today();
        return jdbc.query("""
                SELECT id, email, display_name, plan, plan_paid_until FROM admin_users
                WHERE plan IN ('MAIN_2', 'MAIN_4', 'QUICK_2', 'QUICK_4', 'STARTER', 'PRO', 'STUDIO') AND NOT disabled
                  AND plan_paid_until BETWEEN ? AND ? AND plan_reminded_for IS DISTINCT FROM plan_paid_until""",
                (rs, n) -> {
                    Plan plan = Plan.valueOf(rs.getString(4));
                    return new RenewalDue(rs.getObject(1, UUID.class), rs.getString(2), rs.getString(3), plan,
                            rs.getDate(5).toLocalDate(), plan.storage() ? storagePlans().price(plan) : s.packPrice(plan));
                }, Date.valueOf(today), Date.valueOf(today.plusDays(days)));
    }

    public void markReminded(UUID studioId, LocalDate paidUntil) {
        jdbc.update("UPDATE admin_users SET plan_reminded_for = ? WHERE id = ?", Date.valueOf(paidUntil), studioId);
    }
}
