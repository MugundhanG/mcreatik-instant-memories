package com.mcreatik.gallery.auth.google;

import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.util.Locale;
import java.util.Optional;
import java.util.Set;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.json.JsonMapper;

/**
 * Asks Google's tokeninfo endpoint to check the token (signature, expiry), then checks it was issued for our client
 * ID by Google and that the email is verified. Off while {@code GOOGLE_CLIENT_ID} is not set.
 */
@Component
class TokenInfoGoogleTokens implements GoogleTokens {

    private static final Logger log = LoggerFactory.getLogger(TokenInfoGoogleTokens.class);
    private static final Set<String> ISSUERS = Set.of("accounts.google.com", "https://accounts.google.com");

    private final String clientId;
    private final ObjectMapper json = JsonMapper.builder().build();
    private final HttpClient http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(5)).build();

    TokenInfoGoogleTokens(@Value("${gallery.google.client-id:}") String clientId) {
        this.clientId = clientId == null ? "" : clientId.trim();
    }

    @Override
    public String clientId() {
        return clientId;
    }

    @Override
    public Optional<String> verifiedEmail(String credential) {
        if (clientId.isEmpty() || credential == null || credential.isBlank() || credential.length() > 4096) {
            return Optional.empty();
        }
        try {
            HttpRequest request = HttpRequest.newBuilder(URI.create("https://oauth2.googleapis.com/tokeninfo?id_token="
                    + URLEncoder.encode(credential, StandardCharsets.UTF_8))).timeout(Duration.ofSeconds(8)).GET().build();
            HttpResponse<String> response = http.send(request, HttpResponse.BodyHandlers.ofString());
            if (response.statusCode() != 200) {
                return Optional.empty();
            }
            JsonNode t = json.readTree(response.body());
            boolean ok = clientId.equals(t.path("aud").asText())
                    && ISSUERS.contains(t.path("iss").asText())
                    && "true".equals(t.path("email_verified").asText())
                    && exp(t) > Instant.now().getEpochSecond();
            String email = t.path("email").asText("");
            return ok && !email.isBlank() ? Optional.of(email.toLowerCase(Locale.ROOT)) : Optional.empty();
        } catch (Exception e) {
            log.warn("Google sign-in check failed: {}", e.toString());
            return Optional.empty();
        }
    }

    /** Google sends {@code exp} as text ("1712345678"). */
    private static long exp(JsonNode t) {
        try {
            return Long.parseLong(t.path("exp").asText("0"));
        } catch (NumberFormatException e) {
            return 0;
        }
    }
}
