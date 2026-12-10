package com.mcreatik.gallery;

import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicInteger;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.ResultActions;

import com.mcreatik.gallery.auth.google.GoogleTokens;
import com.mcreatik.gallery.mail.Mailer;
import com.mcreatik.gallery.support.IntegrationTest;

/** "Continue with Google": an existing account's email signs in; an unknown one is sent to signup. */
class GoogleSignInTest extends IntegrationTest {

    private static final AtomicInteger IPS = new AtomicInteger();

    @MockitoBean
    GoogleTokens google;
    @MockitoBean
    Mailer mailer;

    private String email;

    @BeforeEach
    void studio() throws Exception {
        when(google.clientId()).thenReturn("client-123.apps.googleusercontent.com");
        when(google.verifiedEmail(anyString())).thenReturn(Optional.empty());
        email = "g-" + UUID.randomUUID().toString().substring(0, 8) + "@gmail.test";
        mvc.perform(post("/api/admin/studios").header("Authorization", bearer(adminToken())).contentType(MediaType.APPLICATION_JSON)
                .content("{\"name\":\"Google Studio\",\"email\":\"" + email + "\",\"password\":\"temporary-123\"}")).andExpect(status().isCreated());
    }

    private ResultActions google(String credential) throws Exception {
        int n = IPS.incrementAndGet();
        return mvc.perform(post("/api/auth/google").contentType(MediaType.APPLICATION_JSON).content("{\"credential\":\"" + credential + "\"}")
                .with(r -> {
                    r.setRemoteAddr("10.82.0." + n);
                    return r;
                }));
    }

    @Test
    void aStudiosGoogleEmailSignsIn() throws Exception {
        mvc.perform(get("/api/auth/providers")).andExpect(jsonPath("$.googleClientId").value("client-123.apps.googleusercontent.com"));
        when(google.verifiedEmail(eq("good"))).thenReturn(Optional.of(email));
        google("good").andExpect(status().isOk()).andExpect(jsonPath("$.email").value(email)).andExpect(jsonPath("$.token").isNotEmpty());
    }

    @Test
    void aForgedTokenOrUnknownEmailDoesNotSignIn() throws Exception {
        google("forged").andExpect(status().isUnauthorized()).andExpect(jsonPath("$.code").value("GOOGLE_INVALID"));
        when(google.verifiedEmail(eq("stranger"))).thenReturn(Optional.of("nobody@gmail.test"));
        google("stranger").andExpect(status().isNotFound()).andExpect(jsonPath("$.code").value("NO_ACCOUNT"));
    }

    @Test
    void aNewStudioSignsUpWithGoogleWithoutAnEmailCode() throws Exception {
        when(google.verifiedEmail(eq("new"))).thenReturn(Optional.of("fresh@gmail.test"));
        int n = IPS.incrementAndGet();
        mvc.perform(post("/api/auth/signup").contentType(MediaType.APPLICATION_JSON).with(r -> {
                    r.setRemoteAddr("10.82.1." + n);
                    return r;
                })
                .content("{\"email\":\"fresh@gmail.test\",\"googleCredential\":\"new\",\"studioName\":\"Fresh Frames\",\"city\":\"Salem\",\"password\":\"long-enough-123\"}"))
                .andExpect(status().isCreated()).andExpect(jsonPath("$.email").value("fresh@gmail.test"));
        // A Google token for another email doesn't stand in for the code.
        mvc.perform(post("/api/auth/signup").contentType(MediaType.APPLICATION_JSON).with(r -> {
                    r.setRemoteAddr("10.82.2." + n);
                    return r;
                })
                .content("{\"email\":\"other@gmail.test\",\"googleCredential\":\"new\",\"studioName\":\"Other\",\"city\":\"Salem\",\"password\":\"long-enough-123\"}"))
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("GOOGLE_INVALID"));
    }
}
