package com.mcreatik.gallery.auth.google;

import java.util.Optional;

/** Checks a Google sign-in token (the "credential" Google gives the page) and returns its verified email. */
public interface GoogleTokens {

    /** The configured Google client ID; blank when Google sign-in is off. */
    String clientId();

    /** The lower-case email, only when the token is genuine, for our client ID, unexpired and its email verified. */
    Optional<String> verifiedEmail(String credential);
}
