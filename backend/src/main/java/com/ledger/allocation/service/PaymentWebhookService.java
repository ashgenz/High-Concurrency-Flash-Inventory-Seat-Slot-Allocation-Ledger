package com.ledger.allocation.service;

import com.ledger.allocation.api.dto.request.WebhookRequest;
import com.ledger.allocation.api.dto.response.PaymentResponse;
import com.ledger.allocation.api.dto.response.WebhookResponse;
import com.ledger.allocation.domain.entity.BookingConfirmation;
import com.ledger.allocation.domain.entity.Payment;
import com.ledger.allocation.domain.entity.ReservationHold;
import com.ledger.allocation.domain.enums.LedgerEventType;
import com.ledger.allocation.domain.enums.PaymentStatus;
import com.ledger.allocation.domain.exception.GoneException;
import com.ledger.allocation.domain.exception.NotFoundException;
import com.ledger.allocation.infrastructure.time.ClockProvider;
import com.ledger.allocation.repository.BookingConfirmationRepository;
import com.ledger.allocation.repository.PaymentRepository;
import com.ledger.allocation.repository.ReservationHoldRepository;
import org.springframework.stereotype.Service;

/**
 * Handles asynchronous gateway callbacks (split-brain case from PS-02): the bank may report
 * SUCCESS after the hold has already expired. Then the hold is NOT revived; the payment is
 * reconciled as LATE_CONFLICT and refunded. Repeated callbacks are idempotent by gatewayRef.
 */
@Service
public class PaymentWebhookService {

    private final PaymentRepository payments;
    private final ReservationHoldRepository holds;
    private final BookingConfirmationRepository bookings;
    private final InventoryService inventory;
    private final PaymentService paymentService;
    private final LedgerService ledger;
    private final ClockProvider clock;

    public PaymentWebhookService(PaymentRepository payments, ReservationHoldRepository holds,
                                 BookingConfirmationRepository bookings, InventoryService inventory,
                                 PaymentService paymentService, LedgerService ledger, ClockProvider clock) {
        this.payments = payments;
        this.holds = holds;
        this.bookings = bookings;
        this.inventory = inventory;
        this.paymentService = paymentService;
        this.ledger = ledger;
        this.clock = clock;
    }

    public WebhookResponse handle(WebhookRequest request) {
        ReservationHold hold = holds.findById(request.holdId())
                .orElseThrow(() -> new NotFoundException("HOLD_NOT_FOUND", "No hold with id " + request.holdId()));

        Payment payment = payments.findByGatewayRef(request.gatewayRef()).orElseGet(() -> {
            Payment p = new Payment();
            p.setHoldId(hold.getId());
            p.setUserId(hold.getUserId());
            p.setAmount(request.amount() > 0 ? request.amount() : inventory.amountFor(hold));
            p.setMethod("WEBHOOK");
            p.setGatewayRef(request.gatewayRef());
            p.setStatus(PaymentStatus.PROCESSING);
            p.setCreatedAt(clock.now());
            return payments.save(p);
        });

        switch (payment.getStatus()) {
            case SUCCESS -> {
                String bookingId = bookings.findByHoldId(hold.getId()).map(BookingConfirmation::getBookingRef).orElse(null);
                return new WebhookResponse(hold.getId(), payment.getGatewayRef(), "ALREADY_CONFIRMED", bookingId);
            }
            case LATE_CONFLICT -> {
                return new WebhookResponse(hold.getId(), payment.getGatewayRef(), "REFUND_INITIATED", null);
            }
            default -> {
                // PROCESSING or FAILED: handle below
            }
        }

        if ("FAILED".equals(request.status())) {
            payment.setStatus(PaymentStatus.FAILED);
            payment.setFailureReason("Gateway reported failure");
            payment.setCompletedAt(clock.now());
            payments.save(payment);
            ledger.recordIndependently(LedgerEventType.PAYMENT_FAILED, hold.getId(), hold.getSlotId(),
                    hold.getQuantity(), "webhook " + payment.getGatewayRef());
            return new WebhookResponse(hold.getId(), payment.getGatewayRef(), "PAYMENT_FAILED", null);
        }

        try {
            PaymentResponse settled = paymentService.settle(payment);
            return new WebhookResponse(hold.getId(), payment.getGatewayRef(), "CONFIRMED", settled.bookingId());
        } catch (GoneException e) {
            return new WebhookResponse(hold.getId(), payment.getGatewayRef(), "REFUND_INITIATED", null);
        }
    }
}
