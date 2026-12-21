package com.ledger.allocation.api.dto.response;

public record SeatResponse(Long id, String label, String section, String row, int number, int price, String status) {
}
