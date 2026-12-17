package com.mcreatik.gallery;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;

import com.mcreatik.gallery.support.IntegrationTest;

/** A request the caller got wrong is answered with a 4xx that says so, never a 500 (which also logs an error). */
class BadRequestTest extends IntegrationTest {

    @Test
    void aBodyThatIsNotJsonIsUnsupportedMediaType() throws Exception {
        mvc.perform(post("/api/admin/events").header("Authorization", bearer(adminToken()))
                        .contentType(MediaType.TEXT_PLAIN).content("just a string"))
                .andExpect(status().isUnsupportedMediaType())
                .andExpect(jsonPath("$.code").value("UNSUPPORTED_MEDIA_TYPE"));
    }

    @Test
    void aWrongMethodIsMethodNotAllowed() throws Exception {
        mvc.perform(delete("/api/admin/billing").header("Authorization", bearer(adminToken())))
                .andExpect(status().isMethodNotAllowed())
                .andExpect(jsonPath("$.code").value("METHOD_NOT_ALLOWED"));
        mvc.perform(put("/api/public/events/any/photos")).andExpect(status().isMethodNotAllowed());
    }

    @Test
    void anUploadWithoutItsFilesIsABadRequest() throws Exception {
        String eventId = eventId(createEvent("Missing parts", "LIVE"));
        mvc.perform(multipart("/api/admin/events/" + eventId + "/photos").param("fileName", "x.jpg")
                        .header("Authorization", bearer(adminToken())))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("BAD_REQUEST"));
    }
}
