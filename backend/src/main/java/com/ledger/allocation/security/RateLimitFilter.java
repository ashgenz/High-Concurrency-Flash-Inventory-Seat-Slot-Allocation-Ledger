package com.ledger.allocation.security;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.time.Instant;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicInteger;

/**
 * Fixed-window limit on POST /api/v1/allocations/** per user (or IP when anonymous).
 * Excess requests get 429 before they reach the database.
 */
public class RateLimitFilter extends OncePerRequestFilter {

    private final int limitPerSecond;
    private final ConcurrentHashMap<String, Window> windows = new ConcurrentHashMap<>();

    public RateLimitFilter(int limitPerSecond) {
        this.limitPerSecond = limitPerSecond;
    }

    @Override
    protected boolean shouldNotFilter(HttpServletRequest request) {
        return !("POST".equals(request.getMethod()) && request.getRequestURI().startsWith("/api/v1/allocations"));
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
            throws ServletException, IOException {
        long second = Instant.now().getEpochSecond();
        Window w = windows.compute(clientKey(request),
                (k, old) -> (old == null || old.second != second) ? new Window(second) : old);
        if (w.count.incrementAndGet() > limitPerSecond) {
            response.setStatus(429);
            response.setContentType("application/problem+json");
            response.getWriter().write("{\"status\":429,\"code\":\"RATE_LIMITED\","
                    + "\"message\":\"Too many requests, slow down\",\"timestamp\":\"" + Instant.now() + "\"}");
            return;
        }
        if (windows.size() > 10_000) {
            windows.entrySet().removeIf(e -> e.getValue().second < second - 5);
        }
        chain.doFilter(request, response);
    }

    private String clientKey(HttpServletRequest request) {
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth != null && auth.isAuthenticated() && auth.getPrincipal() instanceof String s && !"anonymousUser".equals(s)) {
            return "u:" + s;
        }
        return "ip:" + request.getRemoteAddr();
    }

    private static final class Window {
        final long second;
        final AtomicInteger count = new AtomicInteger();

        Window(long second) {
            this.second = second;
        }
    }
}
