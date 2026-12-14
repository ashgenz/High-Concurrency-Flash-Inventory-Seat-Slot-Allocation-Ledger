package com.flashledger.allocation;

import org.springframework.boot.CommandLineRunner;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.context.annotation.Bean;
import org.springframework.scheduling.annotation.EnableScheduling;

@SpringBootApplication
@EnableScheduling
public class FlashLedgerApplication {
    public static void main(String[] args) {
        SpringApplication.run(FlashLedgerApplication.class, args);
    }

    @Bean
    CommandLineRunner seedDefaultPools(AllocationService allocationService) {
        return args -> {
            allocationService.ensurePoolSeeded("coldplay-vip", "Coldplay World Tour - VIP Standing & Gold Tier", 100, 4);
            allocationService.ensurePoolSeeded("flight-del-bom", "Flight FL-409 (DEL -> BOM) - Cabin Seat Pool", 48, 3);
        };
    }
}
