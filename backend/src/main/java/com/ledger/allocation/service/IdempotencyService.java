package com.ledger.allocation.service;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.ledger.allocation.domain.entity.IdempotencyRecord;
import com.ledger.allocation.domain.exception.BadRequestException;
import com.ledger.allocation.domain.exception.ConflictException;
import com.ledger.allocation.infrastructure.time.ClockProvider;
import com.ledger.allocation.repository.IdempotencyRecordRepository;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.ResponseEntity;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionTemplate;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HexFormat;
import java.util.function.Supplier;

/**
 * Idempotency-Key handling for hold, confirm and payment endpoints.
 * <ul>
 *   <li>First request with a key: claims the key, runs the action, stores the response.</li>
 *   <li>Same key + same body: returns the stored response (no second hold / no double charge).</li>
 *   <li>Same key + different body: 409 IDEMPOTENCY_KEY_REUSED.</li>
 *   <li>Same key while the first is still running: 409 IDEMPOTENCY_IN_PROGRESS.</li>
 * </ul>
 */
@Service
public class IdempotencyService {

    private final IdempotencyRecordRepository records;
    private final ObjectMapper objectMapper;
    private final ClockProvider clock;
    private final TransactionTemplate newTx;

    public IdempotencyService(IdempotencyRecordRepository records, ObjectMapper objectMapper, ClockProvider clock,
                              PlatformTransactionManager txManager) {
        this.records = records;
        this.objectMapper = objectMapper;
        this.clock = clock;
        this.newTx = new TransactionTemplate(txManager);
        this.newTx.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
    }

    public <T> ResponseEntity<T> execute(String key, String endpoint, Object request, Class<T> type,
                                         Supplier<ResponseEntity<T>> action) {
        if (key == null || key.isBlank()) {
            throw new BadRequestException("IDEMPOTENCY_KEY_REQUIRED", "Header Idempotency-Key is required");
        }
        String trimmedKey = key.trim();
        String hash = sha256(endpoint + "|" + toJson(request));

        if (!claim(trimmedKey, endpoint, hash)) {
            return replay(trimmedKey, endpoint, hash, type);
        }
        try {
            ResponseEntity<T> response = action.get();
            String payload = toJson(response.getBody());
            int status = response.getStatusCode().value();
            newTx.executeWithoutResult(tx -> records.findById(trimmedKey).ifPresent(r -> {
                r.setResponsePayload(payload);
                r.setHttpStatus(status);
                r.setCompleted(true);
                records.save(r);
            }));
            return response;
        } catch (RuntimeException e) {
            // Failed requests are not stored, so the client may retry with the same key.
            newTx.executeWithoutResult(tx -> records.deleteById(trimmedKey));
            throw e;
        }
    }

    private boolean claim(String key, String endpoint, String hash) {
        try {
            Boolean claimed = newTx.execute(tx -> {
                if (records.existsById(key)) {
                    return false;
                }
                IdempotencyRecord r = new IdempotencyRecord();
                r.setIdemKey(key);
                r.setEndpoint(endpoint);
                r.setRequestHash(hash);
                r.setCompleted(false);
                r.setCreatedAt(clock.now());
                records.saveAndFlush(r);
                return true;
            });
            return Boolean.TRUE.equals(claimed);
        } catch (DataIntegrityViolationException e) {
            return false; // another request claimed the key at the same moment
        }
    }

    private <T> ResponseEntity<T> replay(String key, String endpoint, String hash, Class<T> type) {
        IdempotencyRecord r = records.findById(key).orElseThrow(() ->
                new ConflictException("IDEMPOTENCY_IN_PROGRESS", "A request with this key is still being processed"));
        if (!r.getRequestHash().equals(hash) || !r.getEndpoint().equals(endpoint)) {
            throw new ConflictException("IDEMPOTENCY_KEY_REUSED",
                    "This Idempotency-Key was already used with a different request");
        }
        if (!r.isCompleted()) {
            throw new ConflictException("IDEMPOTENCY_IN_PROGRESS", "A request with this key is still being processed");
        }
        try {
            T body = objectMapper.readValue(r.getResponsePayload(), type);
            return ResponseEntity.status(r.getHttpStatus()).header("Idempotent-Replay", "true").body(body);
        } catch (JsonProcessingException e) {
            throw new IllegalStateException("Stored idempotent response could not be read", e);
        }
    }

    private String toJson(Object value) {
        try {
            return objectMapper.writeValueAsString(value);
        } catch (JsonProcessingException e) {
            throw new IllegalStateException("Could not serialise request", e);
        }
    }

    private static String sha256(String value) {
        try {
            byte[] digest = MessageDigest.getInstance("SHA-256").digest(value.getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(digest);
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }
}
