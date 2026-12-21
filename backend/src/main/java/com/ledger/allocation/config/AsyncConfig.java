package com.ledger.allocation.config;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.scheduling.concurrent.ThreadPoolTaskExecutor;

/** Thread pool used by the stress-test harness to fire parallel holds. */
@Configuration
public class AsyncConfig {

    @Bean(name = "stressExecutor")
    public ThreadPoolTaskExecutor stressExecutor() {
        ThreadPoolTaskExecutor executor = new ThreadPoolTaskExecutor();
        executor.setCorePoolSize(32);
        executor.setMaxPoolSize(128);
        executor.setQueueCapacity(5000);
        executor.setThreadNamePrefix("stress-");
        executor.initialize();
        return executor;
    }
}
