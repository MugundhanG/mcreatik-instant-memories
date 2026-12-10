package com.mcreatik.gallery.auth.google;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

import org.springframework.http.HttpStatus;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.mcreatik.gallery.auth.AdminUser;
import com.mcreatik.gallery.auth.AdminUserRepository;
import com.mcreatik.gallery.auth.AuthController;
import com.mcreatik.gallery.auth.JwtService;
import com.mcreatik.gallery.common.ApiException;

/** "Continue with Google" for studio and McreatiK logins: the Google email must match an existing account. */
@RestController
@RequestMapping("/api/auth")
public class GoogleAuthController {

    private final GoogleTokens google;
    private final AdminUserRepository users;
    private final JwtService jwt;

    public GoogleAuthController(GoogleTokens google, AdminUserRepository users, JwtService jwt) {
        this.google = google;
        this.users = users;
        this.jwt = jwt;
    }

    /** Which sign-in buttons to show: the Google client ID (public), or null while Google sign-in is off. */
    public record Providers(String googleClientId) {
    }

    @GetMapping("/providers")
    public Providers providers() {
        return new Providers(google.clientId().isEmpty() ? null : google.clientId());
    }

    public record GoogleRequest(@NotBlank @Size(max = 4096) String credential) {
    }

    @PostMapping("/google")
    @Transactional
    public AuthController.LoginResponse signIn(@Valid @RequestBody GoogleRequest request) {
        if (google.clientId().isEmpty()) {
            throw ApiException.badRequest("GOOGLE_OFF", "Google sign-in is not available. Sign in with your email.");
        }
        String email = google.verifiedEmail(request.credential())
                .orElseThrow(() -> new ApiException(HttpStatus.UNAUTHORIZED, "GOOGLE_INVALID", "Google sign-in didn't work. Please try again."));
        AdminUser user = users.findByEmail(email)
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "NO_ACCOUNT",
                        "There is no studio account for " + email + " yet. Create one to get started."));
        if (user.isDisabled()) {
            throw new ApiException(HttpStatus.FORBIDDEN, "ACCOUNT_DISABLED", "This account is disabled. Please contact McreatiK.");
        }
        if (user.hasPendingReset()) {
            user.clearReset();
        }
        JwtService.IssuedToken token = jwt.issue(user);
        return new AuthController.LoginResponse(token.token(), token.expiresAt(), user.getEmail(), user.getDisplayName(),
                user.getRole(), user.isMustChangePassword());
    }
}
