package com.ledger.allocation.domain.entity;

import jakarta.persistence.*;
import java.time.Instant;

/** Stored response for an Idempotency-Key, so retries replay instead of repeating work. */
@Entity
@Table(name = "idempotency_records")
public class IdempotencyRecord {

    @Id
    @Column(length = 160)
    private String idemKey;
    @Column(nullable = false, length = 120)
    private String endpoint;
    @Column(nullable = false, length = 64)
    private String requestHash;
    @Column(length = 20000)
    private String responsePayload;
    private Integer httpStatus;
    @Column(nullable = false)
    private boolean completed;
    @Column(nullable = false)
    private Instant createdAt;

    public String getIdemKey() { return idemKey; }
    public void setIdemKey(String idemKey) { this.idemKey = idemKey; }

    public String getEndpoint() { return endpoint; }
    public void setEndpoint(String endpoint) { this.endpoint = endpoint; }

    public String getRequestHash() { return requestHash; }
    public void setRequestHash(String requestHash) { this.requestHash = requestHash; }

    public String getResponsePayload() { return responsePayload; }
    public void setResponsePayload(String responsePayload) { this.responsePayload = responsePayload; }

    public Integer getHttpStatus() { return httpStatus; }
    public void setHttpStatus(Integer httpStatus) { this.httpStatus = httpStatus; }

    public boolean isCompleted() { return completed; }
    public void setCompleted(boolean completed) { this.completed = completed; }

    public Instant getCreatedAt() { return createdAt; }
    public void setCreatedAt(Instant createdAt) { this.createdAt = createdAt; }
}
