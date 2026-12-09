package com.mcreatik.gallery;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.util.UUID;
import java.util.concurrent.atomic.AtomicInteger;

import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.ResultActions;

import com.jayway.jsonpath.JsonPath;
import com.mcreatik.gallery.support.IntegrationTest;

/** Find my photos comes with Pro and Studio (a monthly allowance of events), not with Starter or the free event. */
@TestPropertySource(properties = {"gallery.face-search.enabled=true", "gallery.face-search.worker-enabled=false",
        "gallery.face-search.collection-prefix=mck-test", "gallery.face-search.presence-check=false"})
class PlanFaceSearchTest extends IntegrationTest {

    private static final AtomicInteger IPS = new AtomicInteger();

    private String studio(String plan) throws Exception {
        String email = "face-" + UUID.randomUUID().toString().substring(0, 8) + "@client.test";
        String id = JsonPath.read(mvc.perform(post("/api/admin/studios").header("Authorization", bearer(adminToken()))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"name\":\"Face\",\"email\":\"" + email + "\",\"password\":\"temporary-123\",\"plan\":\"" + plan + "\"}"))
                .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString(), "$.id");
        int n = IPS.incrementAndGet();
        return JsonPath.read(mvc.perform(post("/api/auth/login").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"email\":\"" + email + "\",\"password\":\"temporary-123\"}")
                        .with(r -> {
                            r.setRemoteAddr("10.81.0." + n);
                            return r;
                        }))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString(), "$.token");
    }

    private String event(String token) throws Exception {
        return JsonPath.read(mvc.perform(post("/api/admin/events").header("Authorization", bearer(token)).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"name\":\"Wedding\",\"eventDate\":\"2099-01-10\",\"eventType\":\"MAIN\"}"))
                .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString(), "$.id");
    }

    private ResultActions toggle(String token, String eventId, boolean on) throws Exception {
        return mvc.perform(put("/api/admin/events/" + eventId + "/face-search").header("Authorization", bearer(token))
                .contentType(MediaType.APPLICATION_JSON).content("{\"enabled\":" + on + "}"));
    }

    @Test
    void proIncludesFindMyPhotosUpToItsMonthlyEventsAndTheStudioSwitchesItOnAndOff() throws Exception {
        jdbc.update("UPDATE billing_settings SET pro_face_events = 2");
        String pro = studio("PRO");
        String a = event(pro);
        mvc.perform(get("/api/admin/events/" + a + "/face-search").header("Authorization", bearer(pro)))
                .andExpect(jsonPath("$.plan.included").value(true)).andExpect(jsonPath("$.plan.limit").value(2));
        toggle(pro, a, true).andExpect(status().isOk()).andExpect(jsonPath("$.enabled").value(true))
                .andExpect(jsonPath("$.plan.usedThisMonth").value(1));
        // Off and on again is free: the event keeps it.
        toggle(pro, a, false).andExpect(status().isOk());
        toggle(pro, a, true).andExpect(status().isOk()).andExpect(jsonPath("$.plan.usedThisMonth").value(1));
        toggle(pro, event(pro), true).andExpect(status().isOk());
        toggle(pro, event(pro), true).andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("FACE_LIMIT"));
        // Nothing to buy per event on a plan.
        mvc.perform(post("/api/admin/billing/quote").header("Authorization", bearer(pro)).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"item\":\"FACE_SEARCH\",\"eventId\":\"" + a + "\"}"))
                .andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("PLAN_INCLUDES"));
        jdbc.update("UPDATE billing_settings SET pro_face_events = 3");
    }

    @Test
    void starterHasNoFindMyPhotos() throws Exception {
        String starter = studio("STARTER");
        String id = event(starter);
        mvc.perform(get("/api/admin/events/" + id + "/face-search").header("Authorization", bearer(starter)))
                .andExpect(jsonPath("$.plan.included").value(false));
        toggle(starter, id, true).andExpect(status().isPaymentRequired()).andExpect(jsonPath("$.code").value("PLAN_UPGRADE"));
    }

    @Test
    void mcreatikSetsTheMonthlyAllowance() throws Exception {
        mvc.perform(put("/api/admin/billing/storage-plans").header("Authorization", bearer(adminToken())).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"starterPrice\":999,\"proPrice\":1999,\"studioPrice\":3499,\"starterGb\":200,\"proGb\":500,\"studioGb\":1000,\"proFaceEvents\":4,\"studioFaceEvents\":0}"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.proFaceEvents").value(4)).andExpect(jsonPath("$.studioFaceEvents").value(0));
        mvc.perform(put("/api/admin/billing/storage-plans").header("Authorization", bearer(adminToken())).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"starterPrice\":999,\"proPrice\":1999,\"studioPrice\":3499,\"starterGb\":200,\"proGb\":500,\"studioGb\":1000,\"proFaceEvents\":3,\"studioFaceEvents\":8}"))
                .andExpect(status().isOk());
    }
}
