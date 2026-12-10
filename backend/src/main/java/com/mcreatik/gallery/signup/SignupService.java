package com.mcreatik.gallery.signup;

import java.security.SecureRandom;
import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import java.util.function.Function;
import java.util.regex.Pattern;
import java.util.stream.Collectors;

import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.mcreatik.gallery.auth.AdminRole;
import com.mcreatik.gallery.auth.AdminUser;
import com.mcreatik.gallery.auth.AdminUserRepository;
import com.mcreatik.gallery.auth.google.GoogleTokens;
import com.mcreatik.gallery.common.ApiException;
import com.mcreatik.gallery.common.Tokens;
import com.mcreatik.gallery.config.GalleryProperties;
import com.mcreatik.gallery.mail.Mailer;

/**
 * Studios create their own account: a 6-digit one-time code proves they own the email (WhatsApp once a sender is
 * connected), then the account is created, signed in, with one small free trial event. A studio name signs up
 * once per city.
 * <ul>
 * <li>A code works for 10 minutes and for 5 tries; only its hash is stored.</li>
 * <li>One new code per address a minute and 5 an hour, so the form can't be used to flood someone's inbox.</li>
 * </ul>
 */
@Service
public class SignupService {

    static final Duration VALID_FOR = Duration.ofMinutes(10);
    static final Duration RESEND_AFTER = Duration.ofSeconds(60);
    static final int MAX_PER_HOUR = 5;
    static final int MAX_ATTEMPTS = 5;
    /** Events a new studio may create before choosing a plan. */
    static final int FREE_EVENTS = 1;

    private static final SecureRandom RANDOM = new SecureRandom();
    private static final Pattern EMAIL = Pattern.compile("^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$");

    private final JdbcTemplate jdbc;
    private final AdminUserRepository users;
    private final PasswordEncoder passwordEncoder;
    private final Map<OtpChannel, OtpSender> senders;
    private final Mailer mailer;
    private final GalleryProperties properties;
    private final GoogleTokens google;

    public SignupService(JdbcTemplate jdbc, AdminUserRepository users, PasswordEncoder passwordEncoder,
                         List<OtpSender> senders, Mailer mailer, GalleryProperties properties, GoogleTokens google) {
        this.google = google;
        this.jdbc = jdbc;
        this.users = users;
        this.passwordEncoder = passwordEncoder;
        this.senders = senders.stream().collect(Collectors.toMap(OtpSender::channel, Function.identity()));
        this.mailer = mailer;
        this.properties = properties;
    }

    /** The channels a code can be sent on now. */
    public List<OtpChannel> channels() {
        return List.of(OtpChannel.values()).stream().filter(senders::containsKey).toList();
    }

    public record CodeSent(OtpChannel channel, String sentTo, int expiresInSeconds, int resendInSeconds) {
    }

    /** Sends a new code to an email (or WhatsApp number) that has no account yet. */
    @Transactional
    public CodeSent sendCode(OtpChannel channel, String rawDestination) {
        OtpChannel ch = channel == null ? OtpChannel.EMAIL : channel;
        OtpSender sender = senders.get(ch);
        if (sender == null) {
            throw ApiException.badRequest("CHANNEL_UNAVAILABLE", "Codes by " + label(ch) + " are not available yet. Use your email.");
        }
        String to = destination(ch, rawDestination);
        if (ch == OtpChannel.EMAIL && users.findByEmail(to).isPresent()) {
            throw ApiException.conflict("EMAIL_TAKEN", "This email already has an account. Sign in, or use \"Forgot password\".");
        }
        if (ch == OtpChannel.WHATSAPP && whatsappTaken(to)) {
            throw ApiException.conflict("PHONE_TAKEN", "This WhatsApp number already has an account. Sign in with its email.");
        }
        Instant now = Instant.now();
        List<Instant> recent = jdbc.queryForList(
                "SELECT created_at FROM signup_codes WHERE destination = ? AND created_at > ? ORDER BY created_at DESC",
                Timestamp.class, to, Timestamp.from(now.minus(Duration.ofHours(1)))).stream().map(Timestamp::toInstant).toList();
        if (!recent.isEmpty() && recent.getFirst().isAfter(now.minus(RESEND_AFTER))) {
            long wait = RESEND_AFTER.getSeconds() - Duration.between(recent.getFirst(), now).getSeconds();
            throw new ApiException(HttpStatus.TOO_MANY_REQUESTS, "WAIT", "Please wait " + Math.max(1, wait) + " seconds before asking for a new code.");
        }
        if (recent.size() >= MAX_PER_HOUR) {
            throw new ApiException(HttpStatus.TOO_MANY_REQUESTS, "TOO_MANY_CODES", "Too many codes for this address. Try again in an hour.");
        }
        String code = String.format(Locale.ROOT, "%06d", RANDOM.nextInt(1_000_000));
        // Older codes stop working: only the latest one counts.
        jdbc.update("UPDATE signup_codes SET used_at = ? WHERE destination = ? AND used_at IS NULL", Timestamp.from(now), to);
        jdbc.update("INSERT INTO signup_codes (id, channel, destination, code_hash, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?)",
                UUID.randomUUID(), ch.name(), to, hash(to, code), Timestamp.from(now), Timestamp.from(now.plus(VALID_FOR)));
        sender.send(to, code);
        return new CodeSent(ch, mask(ch, to), (int) VALID_FOR.getSeconds(), (int) RESEND_AFTER.getSeconds());
    }

    /** {@code googleCredential}: a Google sign-in token for this email, used instead of the emailed code. */
    public record NewStudio(OtpChannel channel, String email, String code, String studioName, String password,
                            String whatsapp, String city, String googleCredential) {
        public NewStudio(OtpChannel channel, String email, String code, String studioName, String password, String whatsapp, String city) {
            this(channel, email, code, studioName, password, whatsapp, city, null);
        }
    }

    /**
     * Checks the code and creates the studio: a studio login on the per-event plan with one free event, its own
     * password (no forced change), and the WhatsApp number when given. McreatiK gets an email about the new studio.
     */
    // A refused code still counts its try (and a used code stays used): those errors don't undo the transaction.
    // Every refusal happens before the account is saved.
    @Transactional(noRollbackFor = ApiException.class)
    public AdminUser create(NewStudio s) {
        String email = destination(OtpChannel.EMAIL, s.email());
        OtpChannel ch = s.channel() == null ? OtpChannel.EMAIL : s.channel();
        String whatsapp = s.whatsapp() == null || s.whatsapp().isBlank() ? null : destination(OtpChannel.WHATSAPP, s.whatsapp());
        String verified = ch == OtpChannel.WHATSAPP ? whatsapp : email;
        if (verified == null) {
            throw ApiException.badRequest("INVALID_PHONE", "Enter your WhatsApp number");
        }
        String name = s.studioName() == null ? "" : s.studioName().trim();
        if (name.length() < 2 || name.length() > 120) {
            throw ApiException.badRequest("INVALID_NAME", "Enter your studio's name");
        }
        if (s.password() == null || s.password().length() < com.mcreatik.gallery.auth.AccountController.MIN_PASSWORD
                || s.password().length() > 200) {
            throw ApiException.badRequest("WEAK_PASSWORD", "Choose a password of at least "
                    + com.mcreatik.gallery.auth.AccountController.MIN_PASSWORD + " characters");
        }
        String city = s.city() == null ? "" : s.city().trim();
        if (city.length() < 2 || city.length() > 80) {
            throw ApiException.badRequest("INVALID_CITY", "Enter your city");
        }
        if (Boolean.TRUE.equals(jdbc.queryForObject("""
                SELECT EXISTS (SELECT 1 FROM admin_users WHERE lower(trim(display_name)) = lower(?) AND lower(trim(city)) = lower(?))""",
                Boolean.class, name, city))) {
            throw ApiException.conflict("STUDIO_EXISTS", "\"" + name + "\" in " + city
                    + " already has an account. Sign in with it, or contact McreatiK if yours is a different studio.");
        }
        if (s.googleCredential() != null && !s.googleCredential().isBlank()) {
            // Google has already verified this email: no code needed.
            if (!google.verifiedEmail(s.googleCredential()).map(email::equals).orElse(false)) {
                throw ApiException.badRequest("GOOGLE_INVALID", "Google sign-in didn't match this email. Please try again, or use the email code.");
            }
        } else {
            checkCode(verified, s.code());
        }
        if (users.findByEmail(email).isPresent()) {
            throw ApiException.conflict("EMAIL_TAKEN", "This email already has an account. Sign in, or use \"Forgot password\".");
        }
        if (whatsapp != null && whatsappTaken(whatsapp)) {
            throw ApiException.conflict("PHONE_TAKEN", "This WhatsApp number already has an account.");
        }
        AdminUser studio = new AdminUser(email, passwordEncoder.encode(s.password()), name, AdminRole.STUDIO);
        users.saveAndFlush(studio);
        jdbc.update("""
                UPDATE admin_users SET whatsapp = ?, city = ?, self_signup = true, plan = 'PER_EVENT', trial_events = ?
                WHERE id = ?""", whatsapp, city, FREE_EVENTS, studio.getId());
        notifyMcreatik(studio, whatsapp, city);
        return studio;
    }

    private void checkCode(String destination, String code) {
        List<Map<String, Object>> rows = jdbc.queryForList("""
                SELECT id, code_hash, attempts, expires_at FROM signup_codes
                WHERE destination = ? AND used_at IS NULL ORDER BY created_at DESC LIMIT 1""", destination);
        if (rows.isEmpty()) {
            throw ApiException.badRequest("CODE_EXPIRED", "This code has expired. Ask for a new one.");
        }
        Map<String, Object> row = rows.getFirst();
        UUID id = (UUID) row.get("id");
        if (((Timestamp) row.get("expires_at")).toInstant().isBefore(Instant.now())
                || ((Number) row.get("attempts")).intValue() >= MAX_ATTEMPTS) {
            throw ApiException.badRequest("CODE_EXPIRED", "This code has expired. Ask for a new one.");
        }
        String clean = code == null ? "" : code.replaceAll("\\s", "");
        if (!Tokens.sha256Hex(destination + ":" + clean).equals(row.get("code_hash"))) {
            jdbc.update("UPDATE signup_codes SET attempts = attempts + 1 WHERE id = ?", id);
            throw ApiException.badRequest("WRONG_CODE", "That code is not right. Check the latest message and try again.");
        }
        jdbc.update("UPDATE signup_codes SET used_at = now() WHERE id = ?", id);
    }

    private boolean whatsappTaken(String phone) {
        return Boolean.TRUE.equals(jdbc.queryForObject("SELECT EXISTS (SELECT 1 FROM admin_users WHERE whatsapp = ?)", Boolean.class, phone));
    }

    private void notifyMcreatik(AdminUser studio, String whatsapp, String city) {
        String admin = properties.security().bootstrapAdminEmail();
        if (admin == null || admin.isBlank()) {
            return;
        }
        String body = """
                A new studio signed up:

                Studio: %s
                Email: %s
                WhatsApp: %s
                City: %s

                They have %d free trial event (5 GB, open 14 days, no face search). Call or message them today.
                """.formatted(studio.getDisplayName(), studio.getEmail(), whatsapp == null ? "not given" : whatsapp,
                city == null || city.isBlank() ? "not given" : city.trim(), FREE_EVENTS);
        Thread.ofVirtual().name("signup-notice").start(() -> mailer.send(admin, "[New studio] " + studio.getDisplayName(), body));
    }

    static String hash(String destination, String code) {
        return Tokens.sha256Hex(destination + ":" + code);
    }

    /** A lower-case email, or an Indian / international WhatsApp number as E.164 (+919876543210). */
    static String destination(OtpChannel channel, String raw) {
        String v = raw == null ? "" : raw.trim();
        if (channel == OtpChannel.EMAIL) {
            v = v.toLowerCase(Locale.ROOT);
            if (v.length() > 254 || !EMAIL.matcher(v).matches()) {
                throw ApiException.badRequest("INVALID_EMAIL", "Enter a valid email address");
            }
            return v;
        }
        String digits = v.replaceAll("[\\s()-]", "");
        if (digits.matches("[6-9]\\d{9}")) {
            return "+91" + digits;
        }
        if (digits.matches("0[6-9]\\d{9}")) {
            return "+91" + digits.substring(1);
        }
        if (digits.matches("\\+[1-9]\\d{7,14}")) {
            return digits;
        }
        throw ApiException.badRequest("INVALID_PHONE", "Enter a valid WhatsApp number, like 98765 43210");
    }

    static String mask(OtpChannel channel, String to) {
        if (channel == OtpChannel.WHATSAPP) {
            return to.substring(0, 3) + " ••••• " + to.substring(to.length() - 4);
        }
        int at = to.indexOf('@');
        String user = to.substring(0, at);
        return (user.length() <= 2 ? user.charAt(0) + "•" : user.substring(0, 2) + "•".repeat(Math.min(6, user.length() - 2))) + to.substring(at);
    }

    private static String label(OtpChannel ch) {
        return ch == OtpChannel.WHATSAPP ? "WhatsApp" : "email";
    }
}
