package com.ledger.allocation.config;

import com.ledger.allocation.security.JwtAuthFilter;
import com.ledger.allocation.security.JwtService;
import com.ledger.allocation.security.RateLimitFilter;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpMethod;
import org.springframework.security.config.Customizer;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.authentication.UsernamePasswordAuthenticationFilter;

import java.time.Instant;

/**
 * Stateless JWT security. Public: auth, reading events/ledger, health, Swagger, H2 console,
 * webhooks and stress test. Booking endpoints need a token unless anonymous booking is allowed.
 */
@Configuration
public class SecurityConfig {

    @Bean
    public PasswordEncoder passwordEncoder() {
        return new BCryptPasswordEncoder();
    }

    @Bean
    public SecurityFilterChain securityFilterChain(HttpSecurity http,
                                                   JwtService jwtService,
                                                   @Value("${security.allow-anonymous-booking:true}") boolean allowAnonymous,
                                                   @Value("${ratelimit.holds-per-second:20}") int holdsPerSecond)
            throws Exception {
        http
                .csrf(csrf -> csrf.disable())
                .cors(Customizer.withDefaults())
                .headers(h -> h.frameOptions(f -> f.sameOrigin()))
                .sessionManagement(s -> s.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
                .authorizeHttpRequests(auth -> {
                    auth.requestMatchers(
                                    "/api/v1/auth/register",
                                    "/api/v1/auth/login",
                                    "/api/v1/auth/forgot-password",
                                    "/api/v1/auth/reset-password",
                                    "/api/v1/otp/**"
                            ).permitAll()
                            .requestMatchers(HttpMethod.GET, "/api/v1/slots/**", "/api/v1/ledger/**").permitAll()
                            .requestMatchers("/actuator/health/**", "/swagger-ui/**", "/swagger-ui.html",
                                    "/v3/api-docs/**", "/h2-console/**").permitAll()
                            .requestMatchers("/api/v1/webhooks/**", "/api/v1/stress/**").permitAll()
                            .requestMatchers(HttpMethod.OPTIONS, "/**").permitAll();
                    if (allowAnonymous) {
                        auth.anyRequest().permitAll();
                    } else {
                        auth.anyRequest().authenticated();
                    }
                })
                .exceptionHandling(e -> e.authenticationEntryPoint((request, response, ex) -> {
                    response.setStatus(401);
                    response.setContentType("application/problem+json");
                    response.getWriter().write("{\"status\":401,\"code\":\"AUTH_REQUIRED\","
                            + "\"message\":\"Login required\",\"timestamp\":\"" + Instant.now() + "\"}");
                }))
                .addFilterBefore(new JwtAuthFilter(jwtService), UsernamePasswordAuthenticationFilter.class)
                .addFilterAfter(new RateLimitFilter(holdsPerSecond), JwtAuthFilter.class);
        return http.build();
    }
}