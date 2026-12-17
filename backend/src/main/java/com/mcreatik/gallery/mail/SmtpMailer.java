package com.mcreatik.gallery.mail;

import java.util.Properties;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.mail.SimpleMailMessage;
import org.springframework.mail.javamail.JavaMailSenderImpl;
import org.springframework.stereotype.Component;
import org.springframework.util.StringUtils;

/**
 * Gmail / Google Workspace SMTP (smtp.gmail.com:587, STARTTLS) with an app password for connect@mcreatik.com.
 * Configured only through the server's environment (MAIL_HOST, MAIL_USERNAME, MAIL_PASSWORD, MAIL_FROM); without
 * MAIL_HOST nothing is sent and a warning is logged.
 */
@Component
public class SmtpMailer implements Mailer {

    private static final Logger log = LoggerFactory.getLogger(SmtpMailer.class);

    private final JavaMailSenderImpl sender;
    private final String from;
    private final String subjectPrefix;
    /** Local development and end-to-end tests only: with no mail server, emails are written here as text files. */
    private java.nio.file.Path outbox;

    public SmtpMailer(@Value("${gallery.mail.host:}") String host, @Value("${gallery.mail.port:587}") int port,
                      @Value("${gallery.mail.username:}") String username, @Value("${gallery.mail.password:}") String password,
                      @Value("${gallery.mail.from:McreatiK <connect@mcreatik.com>}") String from,
                      @Value("${gallery.mail.subject-prefix:}") String subjectPrefix) {
        this.from = from;
        this.subjectPrefix = subjectPrefix == null ? "" : subjectPrefix;
        if (!StringUtils.hasText(host)) {
            this.sender = null;
            return;
        }
        JavaMailSenderImpl s = new JavaMailSenderImpl();
        s.setHost(host);
        s.setPort(port);
        s.setUsername(username);
        s.setPassword(password);
        s.setDefaultEncoding("UTF-8");
        Properties p = s.getJavaMailProperties();
        p.put("mail.smtp.auth", "true");
        p.put("mail.smtp.starttls.enable", "true");
        p.put("mail.smtp.starttls.required", "true");
        p.put("mail.smtp.connectiontimeout", "10000");
        p.put("mail.smtp.timeout", "15000");
        p.put("mail.smtp.writetimeout", "15000");
        this.sender = s;
    }

    /**
     * Prepends MAIL_SUBJECT_PREFIX (e.g. "[BETA] " on the beta server) so test mail is never mistaken for real mail.
     * Empty by default, which leaves subjects unchanged. A prefix that does not end in a space gets one.
     */
    static String withPrefix(String prefix, String subject) {
        if (prefix == null || prefix.isBlank()) {
            return subject;
        }
        String p = Character.isWhitespace(prefix.charAt(prefix.length() - 1)) ? prefix : prefix + " ";
        return p.stripLeading() + subject;
    }

    /** Set by Spring from {@code gallery.mail.outbox-dir} (env {@code MAIL_OUTBOX_DIR}); empty in production. */
    @org.springframework.beans.factory.annotation.Autowired(required = false)
    void setOutbox(@Value("${gallery.mail.outbox-dir:}") String dir) {
        this.outbox = StringUtils.hasText(dir) ? java.nio.file.Path.of(dir) : null;
    }

    /** No mail server but an outbox folder: write the email there instead (never in production, where MAIL_HOST is set). */
    private boolean toOutbox(String to, String subject, String body) {
        if (outbox == null) {
            return false;
        }
        try {
            java.nio.file.Files.createDirectories(outbox);
            String name = System.currentTimeMillis() + "-" + System.nanoTime() + "-" + to.replaceAll("[^A-Za-z0-9@._-]", "_") + ".txt";
            java.nio.file.Files.writeString(outbox.resolve(name), "To: " + to + "\nSubject: " + subject + "\n\n" + body);
            return true;
        } catch (java.io.IOException e) {
            log.error("Could not write \"{}\" to the outbox: {}", subject, e.toString());
            return false;
        }
    }

    @Override
    public boolean send(String to, String subject, String text, String html) {
        subject = withPrefix(subjectPrefix, subject);
        if (sender == null && toOutbox(to, subject, text)) {
            return true;
        }
        if (sender == null) {
            log.warn("Email is not set up (MAIL_HOST is empty): could not send \"{}\"", subject);
            return false;
        }
        try {
            var m = sender.createMimeMessage();
            var h = new org.springframework.mail.javamail.MimeMessageHelper(m, true, "UTF-8");
            h.setFrom(from);
            h.setTo(to);
            h.setSubject(subject);
            h.setText(text, html);
            sender.send(m);
            return true;
        } catch (Exception e) {
            log.error("Could not send \"{}\": {}", subject, e.toString());
            return false;
        }
    }

    @Override
    public boolean send(String to, String subject, String body) {
        subject = withPrefix(subjectPrefix, subject);
        if (sender == null && toOutbox(to, subject, body)) {
            return true;
        }
        if (sender == null) {
            log.warn("Email is not set up (MAIL_HOST is empty): could not send \"{}\"", subject);
            return false;
        }
        try {
            SimpleMailMessage m = new SimpleMailMessage();
            m.setFrom(from);
            m.setTo(to);
            m.setSubject(subject);
            m.setText(body);
            sender.send(m);
            return true;
        } catch (RuntimeException e) {
            log.error("Could not send \"{}\": {}", subject, e.toString());
            return false;
        }
    }
}
