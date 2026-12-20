package com.flashledger.allocation;

import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.Map;

@RestController
@RequestMapping("/api")
public class AllocationController {

    private final AllocationService allocationService;

    public AllocationController(AllocationService allocationService) {
        this.allocationService = allocationService;
    }

    @GetMapping("/pools/{poolId}")
    public ResponseEntity<Map<String, Object>> getPool(@PathVariable String poolId) {
        return ResponseEntity.ok(allocationService.getPoolSnapshot(poolId));
    }

    @PostMapping("/holds")
    public ResponseEntity<Map<String, Object>> createHold(
            @RequestHeader(value = "Idempotency-Key", required = false) String idempotencyKey,
            @RequestBody Map<String, Object> body
    ) {
        Map<String, Object> res = allocationService.createHold(idempotencyKey, body);
        boolean replayed = Boolean.TRUE.equals(res.get("replayed"));
        return ResponseEntity.status(replayed ? HttpStatus.OK : HttpStatus.CREATED).body(res);
    }

    @PostMapping("/holds/confirm")
    public ResponseEntity<Map<String, Object>> confirmHold(@RequestBody Map<String, Object> body) {
        String poolId = String.valueOf(body.getOrDefault("poolId", "coldplay-vip"));
        String holdId = String.valueOf(body.getOrDefault("holdId", ""));
        return ResponseEntity.ok(allocationService.confirmHold(poolId, holdId));
    }

    @PostMapping("/holds/expire")
    public ResponseEntity<Map<String, Object>> expireHold(@RequestBody Map<String, Object> body) {
        String poolId = String.valueOf(body.getOrDefault("poolId", "coldplay-vip"));
        String holdId = String.valueOf(body.getOrDefault("holdId", ""));
        return ResponseEntity.ok(allocationService.expireHold(poolId, holdId));
    }
}
