# FlashLedger PS-02 — System Design & Cheapest Scale-to-Billions Blueprint

## 1. Problems Solved
- **Hot-Row Lock Contention & Overselling**: Pools are split into `N` shards (`shard-0..N-1`) with version checks and multi-shard fallback so remaining stock in other shards is not stranded.
- **Duplicate Retries & Payload Mutation**: `Idempotency-Key` replays identical requests (`200`) and rejects reused keys with mutated payloads (`409 IDEMPOTENCY_PAYLOAD_MISMATCH`).
- **Thundering Herds & Late Payments**: Hold expiry includes random jitter (`0..1500ms`), enforces per-user active hold limits, releases holds via lazy expiry + scheduled sweeper, and rejects confirmations arriving after expiry with `409 LATE_PAYMENT_CONFLICT`.
- **Auditability & Invariant**: Every state transition appends to `ledger_entries`, preserving `total_capacity == available + held + sold` (`>= 0`).

## 2. Cheapest Path: Free / Low-Traffic Demo -> Billions
1. **Free / Low-Traffic Demo ($0 / minimal compute)**:
   - Run React + Vite frontend locally or on static hosting (with shared `localStorage` fallback when offline), and Spring Boot with the `h2` profile or a small single-node Postgres instance.
2. **High-Throughput / Billion-Scale Evolution**:
   - **Database Layer**: Partition `ledger_entries` by time (`RANGE (created_at)`) so old partitions can be archived/dropped cheaply; shard pools/tenants horizontally across PostgreSQL instances as write volume grows; serve read-heavy snapshots/metrics from read replicas.
   - **Burst & Expiry Layer**: Add Redis in front for burst rate-limiting, fast token/counter checks, and sorted-set/delay-queue TTL scheduling while keeping PostgreSQL as the authoritative source of truth that reconciles state if Redis restarts or evicts keys.
   - **Event & Async Layer**: Publish ledger mutations through an outbox/stream (Kafka/Redpanda/SQS) for analytics, notifications, and reconciliation workers off the critical hold path.
