package com.mcreatik.gallery.mail;

import static org.assertj.core.api.Assertions.assertThat;

import java.nio.file.Files;
import java.nio.file.Path;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

/** Local development and end-to-end tests: with no mail server, emails land in the outbox folder. */
class MailOutboxTest {

    @Test
    void withNoMailServerEmailsAreWrittenToTheOutbox(@TempDir Path dir) throws Exception {
        SmtpMailer mailer = new SmtpMailer("", 587, "", "", "McreatiK <connect@mcreatik.com>", "");
        assertThat(mailer.send("studio@test.local", "123456 is your code", "Body")).isFalse(); // no outbox: nothing sent
        mailer.setOutbox(dir.toString());
        assertThat(mailer.send("studio@test.local", "123456 is your code", "Body text", "<p>Body</p>")).isTrue();
        try (var files = Files.list(dir)) {
            String mail = Files.readString(files.findFirst().orElseThrow());
            assertThat(mail).contains("To: studio@test.local").contains("Subject: 123456 is your code").contains("Body text");
        }
    }
}
