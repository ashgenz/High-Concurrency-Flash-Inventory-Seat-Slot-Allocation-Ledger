package com.ledger.allocation.service;

import com.ledger.allocation.api.dto.request.PaymentRequest;
import com.ledger.allocation.api.dto.response.ConfirmResponse;
import com.ledger.allocation.api.dto.response.PaymentResponse;
import com.ledger.allocation.domain.entity.BookingConfirmation;
import com.ledger.allocation.domain.entity.Payment;
import com.ledger.allocation.domain.entity.Refund;
import com.ledger.allocation.domain.entity.ReservationHold;
import com.ledger.allocation.domain.enums.HoldStatus;
import com.ledger.allocation.domain.enums.LedgerEventType;
import com.ledger.allocation.domain.enums.PaymentStatus;
import com.ledger.allocation.domain.exception.BadRequestException;
import com.ledger.allocation.domain.exception.GoneException;
import com.ledger.allocation.domain.exception.NotFoundException;
import com.ledger.allocation.infrastructure.time.ClockProvider;
import com.ledger.allocation.repository.BookingConfirmationRepository;
import com.ledger.allocation.repository.PaymentRepository;
import com.ledger.allocation.repository.RefundRepository;
import com.ledger.allocation.repository.ReservationHoldRepository;
import org.springframework.stereotype.Service;

import java.util.concurrent.ThreadLocalRandom;

/**
 * Demo payment gateway + booking. No real money moves.
 * Test values: OTP 123456 passes; card 4000000000000002 is declined; UPI IDs starting with "fail" fail.
 * A payment that succeeds after the hold expired becomes LATE_CONFLICT with a refund.
 */
@Service
public class PaymentService {

    public static final String DEMO_OTP = "123456";
    public static final String DECLINE_CARD = "4000000000000002";

    private final PaymentRepository payments;
    private final RefundRepository refunds;
    private final BookingConfirmationRepository bookings;
    private final ReservationHoldRepository holds;
    private final AllocationService allocation;
    private final InventoryService inventory;
    private final LedgerService ledger;
    private final ClockProvider clock;

    public PaymentService(PaymentRepository payments, RefundRepository refunds, BookingConfirmationRepository bookings,
                          ReservationHoldRepository holds, AllocationService allocation, InventoryService inventory,
                          LedgerService ledger, ClockProvider clock) {
        this.payments = payments;
        this.refunds = refunds;
        this.bookings = bookings;
        this.holds = holds;
        this.allocation = allocation;
        this.inventory = inventory;
        this.ledger = ledger;
        this.clock = clock;
    }

    public PaymentResponse pay(PaymentRequest request, String userId) {
        ReservationHold hold = holds.findById(request.holdId())
                .orElseThrow(() -> new NotFoundException("HOLD_NOT_FOUND", "No hold with id " + request.holdId()));
        if (userId != null && !userId.equals(hold.getUserId())) {
            throw new NotFoundException("HOLD_NOT_FOUND", "No hold with id " + request.holdId());
        }
        if (hold.getStatus() == HoldStatus.CONFIRMED) {
            BookingConfirmation b = bookings.findByHoldId(hold.getId()).orElseThrow();
            return new PaymentResponse(b.getPaymentId(), null, PaymentStatus.SUCCESS.name(), b.getBookingRef(), null, b.getAmount());
        }

        GatewayResult result = charge(request);
        Payment payment = new Payment();
        payment.setHoldId(hold.getId());
        payment.setUserId(hold.getUserId());
        payment.setAmount(inventory.amountFor(hold));
        payment.setMethod(request.method());
        payment.setLast4(result.last4());
        payment.setGatewayRef(newGatewayRef());
        payment.setStatus(PaymentStatus.PROCESSING);
        payment.setCreatedAt(clock.now());
        payment = payments.save(payment);

        if (!result.success()) {
            payment.setStatus(PaymentStatus.FAILED);
            payment.setFailureReason(result.reason());
            payment.setCompletedAt(clock.now());
            payments.save(payment);
            ledger.recordIndependently(LedgerEventType.PAYMENT_FAILED, hold.getId(), hold.getSlotId(),
                    hold.getQuantity(), result.reason());
            return toResponse(payment, null);
        }
        return settle(payment);
    }

    /**
     * Gateway said SUCCESS: confirm the hold. If the hold already expired, mark the payment
     * LATE_CONFLICT, raise a refund and answer 410.
     */
    public PaymentResponse settle(Payment payment) {
        try {
            ConfirmResponse confirmed = allocation.confirm(payment.getHoldId(), null, payment.getId());
            payment.setStatus(PaymentStatus.SUCCESS);
            payment.setCompletedAt(clock.now());
            payments.save(payment);
            return toResponse(payment, confirmed.bookingId());
        } catch (GoneException e) {
            payment.setStatus(PaymentStatus.LATE_CONFLICT);
            payment.setFailureReason("Payment arrived after the hold expired");
            payment.setCompletedAt(clock.now());
            payments.save(payment);

            Refund refund = new Refund();
            refund.setPaymentId(payment.getId());
            refund.setAmount(payment.getAmount());
            refund.setReason(LedgerEventType.LATE_PAYMENT_CONFLICT.name());
            refund.setStatus("PENDING");
            refund.setCreatedAt(clock.now());
            refunds.save(refund);

            ReservationHold hold = holds.findById(payment.getHoldId()).orElseThrow();
            ledger.recordIndependently(LedgerEventType.REFUND_REQUESTED, hold.getId(), hold.getSlotId(),
                    hold.getQuantity(), "payment=" + payment.getGatewayRef() + ", amount=" + payment.getAmount());
            throw new GoneException("HOLD_EXPIRED_REFUND_INITIATED",
                    "Payment succeeded after your hold expired. A full refund has been initiated.");
        }
    }

    public ConfirmResponse getBooking(String bookingRef) {
        BookingConfirmation b = bookings.findByBookingRef(bookingRef)
                .orElseThrow(() -> new NotFoundException("BOOKING_NOT_FOUND", "No booking " + bookingRef));
        return new ConfirmResponse(b.getBookingRef(), b.getStatus(), b.getHoldId(), b.getAmount());
    }

    // ------------------------------------------------------------------ demo gateway

    private GatewayResult charge(PaymentRequest r) {
        if ("CARD".equals(r.method())) {
            String digits = r.cardNumber() == null ? "" : r.cardNumber().replaceAll("\\s", "");
            if (!digits.matches("\\d{16}")) {
                throw new BadRequestException("INVALID_CARD", "Enter a 16-digit card number");
            }
            String last4 = digits.substring(12);
            if (!DEMO_OTP.equals(r.otp())) {
                return new GatewayResult(false, "Wrong OTP", last4);
            }
            if (DECLINE_CARD.equals(digits)) {
                return new GatewayResult(false, "Card declined by the bank", last4);
            }
            return new GatewayResult(true, null, last4);
        }
        String upi = r.upiId() == null ? "" : r.upiId().trim();
        if (!upi.matches("[\\w.-]+@[\\w]+")) {
            throw new BadRequestException("INVALID_UPI", "Enter a valid UPI ID, e.g. name@upi");
        }
        if (!DEMO_OTP.equals(r.otp())) {
            return new GatewayResult(false, "Wrong OTP", null);
        }
        if (upi.toLowerCase().startsWith("fail")) {
            return new GatewayResult(false, "UPI payment failed", null);
        }
        return new GatewayResult(true, null, null);
    }

    private static PaymentResponse toResponse(Payment p, String bookingId) {
        return new PaymentResponse(p.getId(), p.getGatewayRef(), p.getStatus().name(), bookingId,
                p.getFailureReason(), p.getAmount());
    }

    private static String newGatewayRef() {
        return "PAY-" + Long.toString(System.currentTimeMillis(), 36).toUpperCase()
                + Integer.toString(ThreadLocalRandom.current().nextInt(1_679_616), 36).toUpperCase();
    }

    private record GatewayResult(boolean success, String reason, String last4) {
    }
}
