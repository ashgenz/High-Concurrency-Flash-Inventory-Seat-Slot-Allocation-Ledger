package com.ledger.allocation.api.dto.response;

public record ShardResponse(int shardIndex, int available, int held, int sold, long version) {
}
