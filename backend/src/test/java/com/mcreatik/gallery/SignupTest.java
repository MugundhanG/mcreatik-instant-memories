package com.mcreatik.gallery;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.contains;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.timeout;
import static org.mockito.Mockito.verify;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.util.UUID;
import java.util.concurrent.atomic.AtomicInteger;

import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.http.MediaType;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.ResultActions;

import com.jayway.jsonpath.JsonPath;
import com.mcreatik.gallery.mail.Mailer;
import com.mcreatik.gallery.support.IntegrationTest;

/** Studios sign up themselves with a one-time code, and get one free event. */
class SignupTest extends IntegrationTest {

    private static final AtomicInteger IPS = new AtomicInteger();

    @MockitoBean
    Mailer mailer;

    private static String email() {
        return "new-" + UUID.randomUUID().toString().substring(0, 8) + "@studio.test";
    }

    /** Each call from its own address, so the shared brute-force limit never trips in tests. */
    private ResultActions postJson(String path, String body) throws Exception {
        int n = IPS.incrementAndGet();
        return mvc.perform(post(path).contentType(MediaType.APPLICATION_JSON).content(body).with(r -> {
            r.setRemoteAddr("10.79." + (n / 250) + "." + (n % 250));
            return r;
        }));
    }

    private String sendCode(String email) throws Exception {
        postJson("/api/auth/signup/code", "{\"to\":\"" + email + "\"}").andExpect(status().isOk())
                .andExpect(jsonPath("$.channel").value("EMAIL"))
                .andExpect(jsonPath("$.sentTo").value(org.hamcrest.Matchers.endsWith("@studio.test")));
        ArgumentCaptor<String> subject = ArgumentCaptor.forClass(String.class);
        verify(mailer, timeout(3000)).send(eq(email), subject.capture(), anyString(), anyString());
        return subject.getValue().substring(0, 6);
    }

    private ResultActions signup(String email, String code, String extra) throws Exception {
        return signup(email, code, "Lens & Light " + UUID.randomUUID().toString().substring(0, 4), "Chennai", extra);
    }

    private ResultActions signup(String email, String code, String name, String city, String extra) throws Exception {
        return postJson("/api/auth/signup", "{\"email\":\"" + email + "\",\"code\":\"" + code
                + "\",\"studioName\":\"" + name + "\",\"password\":\"long-enough-123\",\"city\":\"" + city + "\"" + extra + "}");
    }

    @Test
    void aStudioSignsUpWithAnEmailCodeIsSignedInAndHasOneFreeEvent() throws Exception {
        mvc.perform(get("/api/auth/signup")).andExpect(jsonPath("$.channels[0]").value("EMAIL"))
                .andExpect(jsonPath("$.freeEvents").value(1));
        String email = email();
        String code = sendCode(email);
        assertThat(code).matches("\\d{6}");

        String token = JsonPath.read(signup(email, code, "Lens & Light", "Chennai", ",\"whatsapp\":\"98765 43210\"")
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.mustChangePassword").value(false))
                .andReturn().getResponse().getContentAsString(), "$.token");
        verify(mailer, timeout(3000)).send(eq("admin@mcreatik.test"), contains("[New studio] Lens & Light"), contains("+919876543210"));
        assertThat(jdbc.queryForObject("SELECT whatsapp FROM admin_users WHERE email = ?", String.class, email)).isEqualTo("+919876543210");

        // One small free event (5 GB, open 14 days from the event date, no face search), then the monthly plans.
        mvc.perform(get("/api/admin/billing").header("Authorization", bearer(token))).andExpect(jsonPath("$.trialEvents").value(1));
        String event = "{\"name\":\"Trial wedding\",\"eventDate\":\"2099-12-20\",\"eventType\":\"MAIN\"}";
        String id = JsonPath.read(mvc.perform(post("/api/admin/events").header("Authorization", bearer(token))
                        .contentType(MediaType.APPLICATION_JSON).content(event))
                .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString(), "$.id");
        assertThat(jdbc.queryForObject("SELECT storage_quota_gb FROM events WHERE id = ?::uuid", Integer.class, id)).isEqualTo(5);
        assertThat(jdbc.queryForObject("SELECT active_until FROM events WHERE id = ?::uuid", java.sql.Date.class, id).toLocalDate())
                .isEqualTo(java.time.LocalDate.of(2100, 1, 3));
        mvc.perform(post("/api/admin/billing/quote").header("Authorization", bearer(token)).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"item\":\"FACE_SEARCH\",\"eventId\":\"" + id + "\"}"))
                .andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("NOT_IN_TRIAL"));
        mvc.perform(post("/api/admin/events").header("Authorization", bearer(token)).contentType(MediaType.APPLICATION_JSON).content(event))
                .andExpect(status().isPaymentRequired());

        // The code is used up, and the email now has an account.
        signup(email, code, "").andExpect(status().isBadRequest());
        postJson("/api/auth/signup/code", "{\"to\":\"" + email + "\"}").andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("EMAIL_TAKEN"));
        login(email, "long-enough-123");

        // The same studio name in the same city can't sign up again; another city can.
        String again = email();
        String code2 = sendCode(again);
        signup(again, code2, " lens & light ", "chennai", "").andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("STUDIO_EXISTS"));
        signup(again, code2, "Lens & Light", "Madurai", "").andExpect(status().isCreated());
    }

    @Test
    void theFreeEventStopsTakingPhotosAtItsLimit() throws Exception {
        String email = email();
        String token = JsonPath.read(signup(email, sendCode(email), "").andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString(), "$.token");
        String id = JsonPath.read(mvc.perform(post("/api/admin/events").header("Authorization", bearer(token)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"name\":\"Trial\",\"eventDate\":\"2099-12-20\",\"eventType\":\"QUICK\"}"))
                .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString(), "$.id");
        String uploader = createUploader(id, "Camera 1");
        uploadPhoto(uploader, "IMG_1.JPG", jpeg(400, 300));
        processAll();
        jdbc.update("UPDATE photos SET media_bytes = ?, original_stored = false WHERE event_id = ?::uuid", 6L * 1024 * 1024 * 1024, id);
        byte[] bytes = jpeg(400, 300);
        mvc.perform(post("/api/uploader/uploads").header("Authorization", bearer(uploader)).contentType(MediaType.APPLICATION_JSON)
                        .content(uploadRequestJson("IMG_2.JPG", bytes)))
                .andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("STORAGE_FULL"))
                .andExpect(jsonPath("$.message").value(org.hamcrest.Matchers.containsString("free event")));
    }

    @Test
    void aWrongCodeIsRefusedAndFiveTriesUseItUp() throws Exception {
        String email = email();
        String code = sendCode(email);
        String wrong = code.equals("000000") ? "111111" : "000000";
        for (int i = 0; i < 5; i++) {
            signup(email, wrong, "").andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("WRONG_CODE"));
        }
        signup(email, code, "").andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("CODE_EXPIRED"));
    }

    @Test
    void codesCannotBeAskedForAgainWithinAMinute() throws Exception {
        String email = email();
        sendCode(email);
        postJson("/api/auth/signup/code", "{\"to\":\"" + email + "\"}").andExpect(status().isTooManyRequests())
                .andExpect(jsonPath("$.code").value("WAIT"));
    }

    @Test
    void checksTheDetails() throws Exception {
        postJson("/api/auth/signup/code", "{\"to\":\"not-an-email\"}").andExpect(status().isBadRequest());
        postJson("/api/auth/signup/code", "{\"channel\":\"WHATSAPP\",\"to\":\"9876543210\"}").andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("CHANNEL_UNAVAILABLE"));
        String email = email();
        String code = sendCode(email);
        postJson("/api/auth/signup", "{\"email\":\"" + email + "\",\"code\":\"" + code
                + "\",\"studioName\":\"Lens\",\"password\":\"short\",\"city\":\"Chennai\"}").andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("WEAK_PASSWORD"));
        signup(email, code, ",\"whatsapp\":\"12345\"").andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("INVALID_PHONE"));
        signup(email, code, "Lens", "", "").andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("INVALID_CITY"));
    }
}
