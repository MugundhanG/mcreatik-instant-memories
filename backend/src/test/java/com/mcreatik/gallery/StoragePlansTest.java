package com.mcreatik.gallery;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.contains;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.clearInvocations;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.sql.Date;
import java.time.LocalDate;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicInteger;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.ResultActions;

import com.jayway.jsonpath.JsonPath;
import com.mcreatik.gallery.billing.BillingService;
import com.mcreatik.gallery.billing.StoragePlanJob;
import com.mcreatik.gallery.mail.Mailer;
import com.mcreatik.gallery.support.IntegrationTest;

/** Monthly storage plans: unlimited events, one storage pool, and what happens when a plan ends. */
class StoragePlansTest extends IntegrationTest {

    private static final AtomicInteger IPS = new AtomicInteger();

    @MockitoBean
    Mailer mailer;
    @Autowired
    StoragePlanJob job;

    private String studioId;
    private String studio;
    private String email;

    @BeforeEach
    void storagePlanStudio() throws Exception {
        jdbc.update("DELETE FROM event_payments");
        jdbc.update("UPDATE billing_settings SET upi_id = 'mcreatik@okicici', payee_name = 'McreatiK'");
        plans("{\"starterPrice\":999,\"proPrice\":1999,\"studioPrice\":3499,\"starterGb\":200,\"proGb\":500,\"studioGb\":1000}")
                .andExpect(status().isOk());
        email = "plan-" + UUID.randomUUID().toString().substring(0, 8) + "@client.test";
        studioId = JsonPath.read(mvc.perform(post("/api/admin/studios").header("Authorization", bearer(adminToken()))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"name\":\"Lens\",\"email\":\"" + email + "\",\"password\":\"temporary-123\",\"plan\":\"PER_EVENT\"}"))
                .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString(), "$.id");
        trustStudio(studioId);
        int n = IPS.incrementAndGet();
        studio = JsonPath.read(mvc.perform(post("/api/auth/login").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"email\":\"" + email + "\",\"password\":\"temporary-123\"}")
                        .with(r -> {
                            r.setRemoteAddr("10.78.0." + n);
                            return r;
                        }))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString(), "$.token");
    }

    @AfterEach
    void stopStudio() {
        // Other tests' jobs only look at their own studios, but keep this one's plan from lapsing into them.
        jdbc.update("UPDATE admin_users SET disabled = true WHERE id = ?::uuid", studioId);
    }

    private ResultActions plans(String body) throws Exception {
        return mvc.perform(put("/api/admin/billing/storage-plans").header("Authorization", bearer(adminToken()))
                .contentType(MediaType.APPLICATION_JSON).content(body));
    }

    private ResultActions buy(String body) throws Exception {
        return mvc.perform(post("/api/admin/billing/payments").header("Authorization", bearer(studio))
                .contentType(MediaType.APPLICATION_JSON).content(body));
    }

    private ResultActions event(String name) throws Exception {
        return mvc.perform(post("/api/admin/events").header("Authorization", bearer(studio)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"name\":\"" + name + "\",\"eventDate\":\"2026-12-01\",\"eventType\":\"MAIN\"}"));
    }

    private String planStatus() throws Exception {
        return mvc.perform(get("/api/admin/billing/plan").header("Authorization", bearer(studio)))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
    }

    private static LocalDate today() {
        return LocalDate.now(java.time.ZoneId.of("Asia/Kolkata"));
    }

    private static String utr() {
        return "UTR" + UUID.randomUUID().toString().replace("-", "").substring(0, 12).toUpperCase();
    }

    private LocalDate paidUntil() {
        return jdbc.queryForObject("SELECT plan_paid_until FROM admin_users WHERE id = ?::uuid", Date.class, studioId).toLocalDate();
    }

    private void paidUntil(LocalDate day) {
        jdbc.update("UPDATE admin_users SET plan_paid_until = ? WHERE id = ?::uuid", Date.valueOf(day), studioId);
    }

    /** Makes the studio's photos count as this many bytes in total. */
    private void used(String eventId, long bytes) {
        jdbc.update("UPDATE photos SET media_bytes = ?, original_stored = false WHERE event_id = ?::uuid", bytes, eventId);
    }

    private ResultActions upload(String uploaderToken) throws Exception {
        byte[] bytes = jpeg(400, 300);
        return mvc.perform(post("/api/uploader/uploads").header("Authorization", bearer(uploaderToken))
                .contentType(MediaType.APPLICATION_JSON).content(uploadRequestJson("IMG_" + UUID.randomUUID() + ".JPG", bytes)));
    }

    @Test
    void aPlanCostsItsMonthlyPriceAndAYearCostsTenMonths() throws Exception {
        LocalDate today = today();
        buy("{\"item\":\"PLAN\",\"plan\":\"STARTER\",\"utr\":\"" + utr() + "\"}")
                .andExpect(status().isCreated()).andExpect(jsonPath("$.amount").value(999));
        assertThat(paidUntil()).isEqualTo(today.plusMonths(1));
        buy("{\"item\":\"PLAN\",\"plan\":\"STARTER\",\"quantity\":12,\"utr\":\"" + utr() + "\"}")
                .andExpect(status().isCreated()).andExpect(jsonPath("$.amount").value(9990));
        assertThat(paidUntil()).isEqualTo(today.plusMonths(13));
        buy("{\"item\":\"PLAN\",\"plan\":\"STARTER\",\"quantity\":13,\"utr\":\"" + utr() + "\"}")
                .andExpect(status().isBadRequest());

        String s = planStatus();
        assertThat((String) JsonPath.read(s, "$.plan")).isEqualTo("STARTER");
        assertThat((Boolean) JsonPath.read(s, "$.active")).isTrue();
        assertThat((Integer) JsonPath.read(s, "$.limitGb")).isEqualTo(200);
        assertThat(LocalDate.parse(JsonPath.read(s, "$.offlineOn"))).isEqualTo(today.plusMonths(13).plusDays(15));
        assertThat(LocalDate.parse(JsonPath.read(s, "$.deleteOn"))).isEqualTo(today.plusMonths(13).plusDays(30));

        // McreatiK can give one studio more room.
        mvc.perform(patch("/api/admin/billing/studios/" + studioId).header("Authorization", bearer(adminToken()))
                .contentType(MediaType.APPLICATION_JSON).content("{\"extraStorageGb\":50}")).andExpect(status().isOk());
        assertThat((Integer) JsonPath.read(planStatus(), "$.limitGb")).isEqualTo(250);
    }

    @Test
    void movingToAnotherPlanCreditsTheUnusedDaysAndASmallerPlanMustFit() throws Exception {
        buy("{\"item\":\"PLAN\",\"plan\":\"PRO\",\"utr\":\"" + utr() + "\"}").andExpect(status().isCreated());
        paidUntil(today().plusDays(15)); // half a month of Pro left: about ₹1,000 credit
        String q = mvc.perform(post("/api/admin/billing/quote").header("Authorization", bearer(studio))
                        .contentType(MediaType.APPLICATION_JSON).content("{\"item\":\"PLAN\",\"plan\":\"STUDIO\"}"))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        assertThat((Integer) JsonPath.read(q, "$.amount")).isEqualTo(3499 - 1000);

        String id = eventId(event("Big wedding").andExpect(status().isCreated()).andReturn().getResponse().getContentAsString());
        uploadPhoto(createUploader(id, "Camera 1"), "IMG_1.JPG", jpeg(400, 300));
        processAll();
        used(id, 300 * BillingService.GB);
        mvc.perform(post("/api/admin/billing/quote").header("Authorization", bearer(studio))
                        .contentType(MediaType.APPLICATION_JSON).content("{\"item\":\"PLAN\",\"plan\":\"STARTER\"}"))
                .andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("TOO_SMALL"));
    }

    @Test
    void aPlanCreatesAnyNumberOfEventsWithNoClosingDate() throws Exception {
        event("Before paying").andExpect(status().isPaymentRequired())
                .andExpect(jsonPath("$.message").value(org.hamcrest.Matchers.containsString("monthly plan")));
        buy("{\"item\":\"PLAN\",\"plan\":\"STARTER\",\"utr\":\"" + utr() + "\"}").andExpect(status().isCreated());
        for (int i = 0; i < 6; i++) {
            String id = eventId(event("Event " + i).andExpect(status().isCreated()).andReturn().getResponse().getContentAsString());
            assertThat(jdbc.queryForObject("SELECT active_until FROM events WHERE id = ?::uuid", Date.class, id)).isNull();
            assertThat(jdbc.queryForObject("SELECT retention_until FROM events WHERE id = ?::uuid", Date.class, id)).isNull();
        }
        paidUntil(today().minusDays(1));
        event("After it ended").andExpect(status().isPaymentRequired()).andExpect(jsonPath("$.code").value("PLAN_ENDED"));
    }

    @Test
    void uploadsStopWhenThePlanEndsOrStorageIsFullButALiveEventHasRoomToFinish() throws Exception {
        buy("{\"item\":\"PLAN\",\"plan\":\"STARTER\",\"utr\":\"" + utr() + "\"}").andExpect(status().isCreated());
        String id = eventId(event("Reception").andExpect(status().isCreated()).andReturn().getResponse().getContentAsString());
        String uploader = createUploader(id, "Camera 1");
        uploadPhoto(uploader, "IMG_1.JPG", jpeg(400, 300));
        processAll();

        used(id, 205 * BillingService.GB); // past 200 GB but inside the 10 % a live event may use
        upload(uploader).andExpect(status().isOk());
        used(id, 221 * BillingService.GB);
        upload(uploader).andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("STORAGE_FULL"));

        used(id, 1000);
        paidUntil(today().minusDays(1));
        upload(uploader).andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("PLAN_ENDED"));
    }

    @Test
    void anEndedPlanKeepsGalleriesOpen15DaysDeletesAfter30AndRenewingBringsThemBack() throws Exception {
        buy("{\"item\":\"PLAN\",\"plan\":\"STARTER\",\"utr\":\"" + utr() + "\"}").andExpect(status().isCreated());
        String id = eventId(event("Sangeet").andExpect(status().isCreated()).andReturn().getResponse().getContentAsString());
        LocalDate ended = today().minusDays(1);
        paidUntil(ended);
        clearInvocations(mailer);

        job.lapsed(today());
        assertThat(jdbc.queryForObject("SELECT active_until FROM events WHERE id = ?::uuid", Date.class, id).toLocalDate())
                .isEqualTo(ended.plusDays(15));
        assertThat(jdbc.queryForObject("SELECT retention_until FROM events WHERE id = ?::uuid", Date.class, id).toLocalDate())
                .isEqualTo(ended.plusDays(30));
        verify(mailer).send(eq(email), contains("plan has ended"), anyString());
        clearInvocations(mailer);
        job.lapsed(today());
        verify(mailer, never()).send(eq(email), anyString(), anyString()); // once per stage

        job.lapsed(ended.plusDays(16));
        verify(mailer).send(eq(email), contains("offline"), anyString());
        job.lapsed(ended.plusDays(26));
        verify(mailer).send(eq(email), contains("Last reminder"), anyString());

        // Renewing clears the dates: the gallery is open again with nothing lost.
        buy("{\"item\":\"PLAN\",\"plan\":\"STARTER\",\"utr\":\"" + utr() + "\"}").andExpect(status().isCreated());
        assertThat(jdbc.queryForObject("SELECT active_until FROM events WHERE id = ?::uuid", Date.class, id)).isNull();
        assertThat(jdbc.queryForObject("SELECT retention_until FROM events WHERE id = ?::uuid", Date.class, id)).isNull();
        assertThat(jdbc.queryForObject("SELECT plan_notice_stage FROM admin_users WHERE id = ?::uuid", Integer.class, studioId)).isZero();
    }

    @Test
    void storageWarningsAt80And100PercentOnce() throws Exception {
        buy("{\"item\":\"PLAN\",\"plan\":\"STARTER\",\"utr\":\"" + utr() + "\"}").andExpect(status().isCreated());
        String id = eventId(event("Engagement").andExpect(status().isCreated()).andReturn().getResponse().getContentAsString());
        uploadPhoto(createUploader(id, "Camera 1"), "IMG_1.JPG", jpeg(400, 300));
        processAll();
        clearInvocations(mailer);

        used(id, 170 * BillingService.GB);
        job.storageWarnings();
        verify(mailer).send(eq(email), eq("Your storage is 80% full"), anyString());
        clearInvocations(mailer);
        job.storageWarnings();
        verify(mailer, never()).send(eq(email), anyString(), anyString());

        used(id, 200 * BillingService.GB);
        job.storageWarnings();
        verify(mailer).send(eq(email), eq("Your storage is full"), anyString());
    }

    @Test
    void aStudioDeletesAnOldEventsPhotosToFreeStorage() throws Exception {
        buy("{\"item\":\"PLAN\",\"plan\":\"STARTER\",\"utr\":\"" + utr() + "\"}").andExpect(status().isCreated());
        String id = eventId(event("Old wedding").andExpect(status().isCreated()).andReturn().getResponse().getContentAsString());
        uploadPhoto(createUploader(id, "Camera 1"), "IMG_1.JPG", jpeg(400, 300));
        processAll();
        assertThat((Integer) JsonPath.read(planStatus(), "$.usedBytes")).isPositive();

        String path = "/api/admin/events/" + id + "/delete-photos";
        jdbc.update("UPDATE events SET status = 'LIVE' WHERE id = ?::uuid", id);
        mvc.perform(post(path).header("Authorization", bearer(studio)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"confirmName\":\"Old wedding\"}")).andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("EVENT_LIVE"));
        jdbc.update("UPDATE events SET status = 'COMPLETED' WHERE id = ?::uuid", id);
        mvc.perform(post(path).header("Authorization", bearer(studio)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"confirmName\":\"Old weding\"}")).andExpect(status().isBadRequest());
        mvc.perform(post(path).header("Authorization", bearer(studio)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"confirmName\":\"Old wedding\"}")).andExpect(status().isNoContent());

        assertThat((Integer) JsonPath.read(planStatus(), "$.usedBytes")).isZero();
        assertThat(jdbc.queryForObject("SELECT status FROM events WHERE id = ?::uuid", String.class, id)).isEqualTo("ARCHIVED");
        mvc.perform(post(path).header("Authorization", bearer(studio)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"confirmName\":\"Old wedding\"}")).andExpect(status().isNoContent()); // nothing left to do
    }

    @Test
    void thePublicPricingShowsThePlansAndOnlyMcreatikSetsThem() throws Exception {
        mvc.perform(get("/api/public/pricing"))
                .andExpect(jsonPath("$.plans.starterPrice").value(999))
                .andExpect(jsonPath("$.plans.proGb").value(500))
                .andExpect(jsonPath("$.plans.studioGb").value(1000));
        mvc.perform(put("/api/admin/billing/storage-plans").header("Authorization", bearer(studio))
                .contentType(MediaType.APPLICATION_JSON).content("{\"starterPrice\":1,\"proPrice\":1,\"studioPrice\":1,\"starterGb\":1,\"proGb\":1,\"studioGb\":1}")).andExpect(status().isForbidden());
    }
}
