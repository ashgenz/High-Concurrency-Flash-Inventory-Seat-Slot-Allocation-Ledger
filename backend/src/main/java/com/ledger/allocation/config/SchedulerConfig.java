package com.ledger.allocation.config;

import org.springframework.context.annotation.Configuration;
import org.springframework.scheduling.annotation.EnableScheduling;

/** Enables the @Scheduled backup expiry sweep (interval: allocation.sweep-interval-ms). */
@Configuration
@EnableScheduling
public class SchedulerConfig {
}
