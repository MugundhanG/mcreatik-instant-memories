package com.mcreatik.gallery.signup;

import java.util.List;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import com.mcreatik.gallery.auth.AdminUser;
import com.mcreatik.gallery.auth.AuthController;
import com.mcreatik.gallery.auth.JwtService;

/** Public studio signup: send a code, then create the account with it (and be signed in). */
@RestController
@RequestMapping("/api/auth/signup")
public class SignupController {

    private final SignupService signup;
    private final JwtService jwt;

    public SignupController(SignupService signup, JwtService jwt) {
        this.signup = signup;
        this.jwt = jwt;
    }

    public record Options(List<OtpChannel> channels, int freeEvents) {
    }

    @GetMapping
    public Options options() {
        return new Options(signup.channels(), SignupService.FREE_EVENTS);
    }

    public record CodeRequest(OtpChannel channel, @NotBlank @Size(max = 320) String to) {
    }

    @PostMapping("/code")
    public SignupService.CodeSent code(@Valid @RequestBody CodeRequest request) {
        return signup.sendCode(request.channel(), request.to());
    }

    public record SignupRequest(OtpChannel channel, @NotBlank @Size(max = 320) String email, @Size(max = 12) String code,
                                @NotBlank @Size(max = 120) String studioName, @NotBlank @Size(max = 200) String password,
                                @Size(max = 30) String whatsapp, @Size(max = 80) String city, @Size(max = 4096) String googleCredential) {
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public AuthController.LoginResponse create(@Valid @RequestBody SignupRequest r) {
        AdminUser studio = signup.create(new SignupService.NewStudio(r.channel(), r.email(), r.code(), r.studioName(),
                r.password(), r.whatsapp(), r.city(), r.googleCredential()));
        JwtService.IssuedToken token = jwt.issue(studio);
        return new AuthController.LoginResponse(token.token(), token.expiresAt(), studio.getEmail(), studio.getDisplayName(),
                studio.getRole(), false);
    }
}
