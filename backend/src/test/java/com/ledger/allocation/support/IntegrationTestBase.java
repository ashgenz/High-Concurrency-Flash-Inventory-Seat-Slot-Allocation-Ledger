package com.ledger.allocation.support;

import org.junit.jupiter.api.AfterEach;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.context.annotation.Primary;
import org.springframework.test.context.ActiveProfiles;

/** Full application on H2 with a controllable clock. */
@SpringBootTest
@ActiveProfiles("test")
@Import({IntegrationTestBase.TestClockConfig.class, TestDataFactory.class})
public abstract class IntegrationTestBase {

    @Autowired
    protected MutableTestClock clock;

    @Autowired
    protected TestDataFactory data;

    @AfterEach
    void resetClock() {
        clock.reset();
    }

    @TestConfiguration
    public static class TestClockConfig {
        /** Replaces the system clock everywhere (MutableTestClock implements ClockProvider). */
        @Bean
        @Primary
        public MutableTestClock mutableTestClock() {
            return new MutableTestClock();
        }
    }
}
