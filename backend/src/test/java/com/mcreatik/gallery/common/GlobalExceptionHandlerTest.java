package com.mcreatik.gallery.common;

import static org.assertj.core.api.Assertions.assertThat;

import java.io.IOException;

import org.junit.jupiter.api.Test;
import org.springframework.web.context.request.async.AsyncRequestNotUsableException;
import org.springframework.web.method.annotation.ExceptionHandlerMethodResolver;

class GlobalExceptionHandlerTest {

    private final ExceptionHandlerMethodResolver resolver = new ExceptionHandlerMethodResolver(GlobalExceptionHandler.class);

    @Test
    void aGuestClosingTheLiveGalleryIsNotAnError() {
        // What Spring raises when a live-gallery stream writes to a guest who already left (broken pipe).
        var gone = new AsyncRequestNotUsableException("ServletResponse failed to flushBuffer", new IOException("Broken pipe"));
        assertThat(resolver.resolveMethodByThrowable(gone).getName()).isEqualTo("clientGone");
    }

    @Test
    void realFailuresStillReachTheErrorLog() {
        assertThat(resolver.resolveMethodByThrowable(new IllegalStateException("bug")).getName()).isEqualTo("handleUnexpected");
    }
}
