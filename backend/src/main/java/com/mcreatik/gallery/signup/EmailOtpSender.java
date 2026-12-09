package com.mcreatik.gallery.signup;

import org.springframework.stereotype.Component;

import com.mcreatik.gallery.config.GalleryProperties;
import com.mcreatik.gallery.mail.MailSignature;
import com.mcreatik.gallery.mail.Mailer;

/** Emails the signup code from connect@mcreatik.com, in the background so the reply is quick. */
@Component
class EmailOtpSender implements OtpSender {

    private final Mailer mailer;
    private final GalleryProperties properties;

    EmailOtpSender(Mailer mailer, GalleryProperties properties) {
        this.mailer = mailer;
        this.properties = properties;
    }

    @Override
    public OtpChannel channel() {
        return OtpChannel.EMAIL;
    }

    @Override
    public void send(String destination, String code) {
        String body = """
                Your McreatiK Instant Memories code is:

                %s

                Enter it to create your studio account. It works for 10 minutes.
                If you didn't ask for this, you can ignore this email.
                """.formatted(code);
        Thread.ofVirtual().name("signup-code-mail").start(() -> mailer.send(destination, code + " is your McreatiK code",
                body + "\n" + MailSignature.text(), MailSignature.html(body, MailSignature.logoUrl(properties.publicGalleryBaseUrl()))));
    }
}
