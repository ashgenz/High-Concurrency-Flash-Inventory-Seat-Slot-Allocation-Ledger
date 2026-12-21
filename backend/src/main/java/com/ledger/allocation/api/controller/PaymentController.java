package com.ledger.allocation.api.controller;

import com.ledger.allocation.api.dto.request.PaymentRequest;
import com.ledger.allocation.api.dto.response.ConfirmResponse;
import com.ledger.allocation.api.dto.response.PaymentResponse;
import com.ledger.allocation.security.CurrentUser;
import com.ledger.allocation.service.IdempotencyService;
import com.ledger.allocation.service.PaymentService;
import jakarta.validation.Valid;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

/** Demo payment: charges, then confirms the hold. Same Idempotency-Key = no double charge. */
@RestController
@RequestMapping("/api/v1")
public class PaymentController {

    private final PaymentService payments;
    private final IdempotencyService idempotency;
    private final CurrentUser currentUser;

    public PaymentController(PaymentService payments, IdempotencyService idempotency, CurrentUser currentUser) {
        this.payments = payments;
        this.idempotency = idempotency;
        this.currentUser = currentUser;
    }

    @PostMapping("/payments")
    public ResponseEntity<PaymentResponse> pay(@RequestHeader("Idempotency-Key") String idempotencyKey,
                                               @Valid @RequestBody PaymentRequest request) {
        String owner = currentUser.resolveOrNull(request.userId());
        return idempotency.execute(idempotencyKey, "POST /payments", request, PaymentResponse.class,
                () -> ResponseEntity.ok(payments.pay(request, owner)));
    }

    @GetMapping("/bookings/{bookingId}")
    public ConfirmResponse booking(@PathVariable String bookingId) {
        return payments.getBooking(bookingId);
    }
}
