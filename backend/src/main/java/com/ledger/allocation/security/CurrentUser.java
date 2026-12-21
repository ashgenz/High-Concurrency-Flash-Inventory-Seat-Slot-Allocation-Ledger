package com.ledger.allocation.security;

import com.ledger.allocation.domain.exception.ApiException;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.security.authentication.AnonymousAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Component;

import java.util.Optional;

/**
 * Who is making the request. A logged-in user (JWT) always wins, so nobody can act as someone else.
 * When security.allow-anonymous-booking=true, the userId from the request body is accepted (demo mode).
 */
@Component
public class CurrentUser {

    private final boolean allowAnonymous;

    public CurrentUser(@Value("${security.allow-anonymous-booking:true}") boolean allowAnonymous) {
        this.allowAnonymous = allowAnonymous;
    }

    /** userId from the token, if logged in. */
    public Optional<String> fromToken() {
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth == null || !auth.isAuthenticated() || auth instanceof AnonymousAuthenticationToken) {
            return Optional.empty();
        }
        return Optional.of(String.valueOf(auth.getPrincipal()));
    }

    /** Required user: token first, then the body value (if allowed). */
    public String resolve(String requestUserId) {
        Optional<String> token = fromToken();
        if (token.isPresent()) {
            return token.get();
        }
        if (allowAnonymous && requestUserId != null && !requestUserId.isBlank()) {
            return requestUserId.trim();
        }
        throw new ApiException(HttpStatus.UNAUTHORIZED, "AUTH_REQUIRED", "Log in or provide a userId");
    }

    /** Optional user, used for ownership checks (null = no check in demo mode). */
    public String resolveOrNull(String requestUserId) {
        Optional<String> token = fromToken();
        if (token.isPresent()) {
            return token.get();
        }
        return (requestUserId == null || requestUserId.isBlank()) ? null : requestUserId.trim();
    }

    public boolean isAnonymousAllowed() {
        return allowAnonymous;
    }
}
