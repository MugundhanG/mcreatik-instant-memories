package com.mcreatik.gallery.signup;

/**
 * Sends a one-time signup code on one channel. Email is built in; a WhatsApp sender (for example Meta's WhatsApp
 * Cloud API with an approved authentication template) only needs to implement this and be a Spring bean.
 */
public interface OtpSender {

    OtpChannel channel();

    /** {@code destination}: a lower-case email, or a phone number in E.164 (+919876543210). */
    void send(String destination, String code);
}
