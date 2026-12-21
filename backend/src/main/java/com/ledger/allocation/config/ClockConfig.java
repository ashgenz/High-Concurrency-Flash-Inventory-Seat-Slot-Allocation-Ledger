package com.ledger.allocation.config;

import com.ledger.allocation.infrastructure.time.ClockProvider;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

import java.time.Instant;

@Configuration
public class ClockConfig {

    @Bean
    public ClockProvider clockProvider() {
        return Instant::now;
    }
}
