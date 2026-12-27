package com.ledger.allocation.service;

import com.ledger.allocation.api.dto.request.PaymentRequest;
import com.ledger.allocation.api.dto.request.RefundRequest;
import com.ledger.allocation.api.dto.response.ConfirmResponse;
import com.ledger.allocation.api.dto.response.PaymentResponse;
import com.ledger.allocation.api.dto.response.RefundResponse;
import com.ledger.allocation.domain.entity.BookingConfirmation;
import com.ledger.allocation.domain.entity.InventorySlot;
import com.ledger.allocation.domain.entity.Payment;
import com.ledger.allocation.domain.entity.Refund;
import com.ledger.allocation.domain.entity.ReservationHold;
import com.ledger.allocation.domain.entity.Seat;
import com.ledger.allocation.domain.enums.HoldStatus;
import com.ledger.allocation.domain.enums.LedgerEventType;
import com.ledger.allocation.domain.enums.PaymentStatus;
import com.ledger.allocation.domain.enums.SeatStatus;
import com.ledger.allocation.domain.exception.BadRequestException;
import com.ledger.allocation.domain.exception.ConflictException;
import com.ledger.allocation.domain.exception.GoneException;
import com.ledger.allocation.domain.exception.NotFoundException;
import com.ledger.allocation.infrastructure.time.ClockProvider;
import com.ledger.allocation.repository.BookingConfirmationRepository;
import com.ledger.allocation.repository.PaymentRepository;
import com.ledger.allocation.repository.RefundRepository;
import com.ledger.allocation.repository.ReservationHoldRepository;
import com.ledger.allocation.repository.SeatRepository;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;

import java.util.Arrays;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ThreadLocalRandom;
import java.util.function.Function;
import java.util.stream.Collectors;

/**
 * Demo payment gateway + booking. No real money moves.
 * OTP comes from OtpService (otpChallengeId) or, in legacy demo mode, the fixed code 123456.
 * Card 4000000000000002 is declined; UPI IDs starting with "fail" fail.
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
    private final SeatRepository seats;
    private final AllocationService allocation;
    private final InventoryService inventory;
    private final LedgerService ledger;
    private final OtpService otpService;
    private final ClockProvider clock;
    private final TransactionTemplate tx;
    private final boolean requireOtpChallenge;

    public PaymentService(PaymentRepository payments, RefundRepository refunds, BookingConfirmationRepository bookings,
                          ReservationHoldRepository holds, SeatRepository seats, AllocationService allocation,
                          InventoryService inventory, LedgerService ledger, OtpService otpService, ClockProvider clock,
                          PlatformTransactionManager txManager,
                          @Value("${otp.require-challenge:false}") boolean requireOtpChallenge) {
        this.payments = payments;
        this.refunds = refunds;
        this.bookings = bookings;
        this.holds = holds;
        this.seats = seats;
        this.allocation = allocation;
        this.inventory = inventory;
        this.ledger = ledger;
        this.otpService = otpService;
        this.clock = clock;
        this.tx = new TransactionTemplate(txManager);
        this.requireOtpChallenge = requireOtpChallenge;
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

        validatePaymentDetails(request);
        boolean otpOk = checkOtp(request, hold, userId);
        GatewayResult result = otpOk ? charge(request) : new GatewayResult(false, "Wrong OTP", last4(request));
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

    /**
     * Full or partial refund of a confirmed booking.
     * Returns refunded seats/units to AVAILABLE so they can be booked again, updates booking/payment status,
     * and records REFUNDED in the append-only ledger.
     */
    public RefundResponse refund(String bookingRef, RefundRequest request, String userId) {
        return tx.execute(status -> tryRefund(bookingRef, request, userId));
    }

    @Transactional(readOnly = true)
    public List<RefundResponse> refundsForBooking(String bookingRef, String userId) {
        BookingConfirmation booking = bookings.findByBookingRef(bookingRef)
                .orElseThrow(() -> new NotFoundException("BOOKING_NOT_FOUND", "No booking " + bookingRef));
        if (userId != null && !userId.equals(booking.getUserId())) {
            throw new NotFoundException("BOOKING_NOT_FOUND", "No booking " + bookingRef);
        }
        List<String> remaining = seats.findByHoldId(booking.getHoldId()).stream()
                .filter(s -> s.getStatus() == SeatStatus.SOLD)
                .map(Seat::getSeatLabel)
                .toList();
        return refunds.findByBookingIdOrderByIdAsc(booking.getId()).stream()
                .map(r -> {
                    List<String> seatList = r.getSeatLabels() == null || r.getSeatLabels().isBlank()
                            ? List.of()
                            : Arrays.asList(r.getSeatLabels().split(","));
                    return new RefundResponse(r.getId(), booking.getBookingRef(), booking.getStatus(), r.getAmount(),
                            booking.getRefundedAmount(), booking.getAmount(), seatList, remaining, r.getStatus(), r.getCreatedAt());
                })
                .toList();
    }

    private RefundResponse tryRefund(String bookingRef, RefundRequest request, String userId) {
        BookingConfirmation booking = bookings.findByBookingRef(bookingRef)
                .orElseThrow(() -> new NotFoundException("BOOKING_NOT_FOUND", "No booking " + bookingRef));
        if (userId != null && !userId.equals(booking.getUserId())) {
            throw new NotFoundException("BOOKING_NOT_FOUND", "No booking " + bookingRef);
        }
        if ("REFUNDED".equals(booking.getStatus())) {
            throw new ConflictException("ALREADY_REFUNDED", "Booking " + bookingRef + " was already fully refunded");
        }

        ReservationHold hold = holds.findById(booking.getHoldId())
                .orElseThrow(() -> new NotFoundException("HOLD_NOT_FOUND", "No hold with id " + booking.getHoldId()));
        InventorySlot slot = inventory.getSlotEntity(booking.getSlotId());

        long refundAmount;
        int refundedQty;
        List<String> refundedLabels;
        List<String> remainingLabels;
        boolean fullRefund;

        if (slot.isSeated()) {
            List<Seat> activeSoldSeats = seats.findByHoldId(hold.getId()).stream()
                    .filter(s -> s.getStatus() == SeatStatus.SOLD)
                    .toList();
            if (activeSoldSeats.isEmpty()) {
                throw new ConflictException("ALREADY_REFUNDED", "No refundable tickets remain for booking " + bookingRef);
            }
            Map<String, Seat> byLabel = activeSoldSeats.stream()
                    .collect(Collectors.toMap(Seat::getSeatLabel, Function.identity()));

            List<Seat> toRefund;
            if (request != null && request.seatIds() != null && !request.seatIds().isEmpty()) {
                Set<String> requested = request.seatIds().stream()
                        .map(String::trim)
                        .collect(Collectors.toCollection(LinkedHashSet::new));
                toRefund = new java.util.ArrayList<>(requested.size());
                for (String label : requested) {
                    Seat seat = byLabel.get(label);
                    if (seat == null) {
                        throw new ConflictException("SEAT_NOT_REFUNDABLE",
                                "Ticket " + label + " cannot be refunded or was already refunded");
                    }
                    toRefund.add(seat);
                }
            } else {
                toRefund = activeSoldSeats;
            }

            refundAmount = toRefund.stream().mapToLong(Seat::getPrice).sum();
            refundedQty = toRefund.size();
            refundedLabels = toRefund.stream().map(Seat::getSeatLabel).toList();
            Set<String> refundedSet = Set.copyOf(refundedLabels);
            remainingLabels = activeSoldSeats.stream()
                    .map(Seat::getSeatLabel)
                    .filter(l -> !refundedSet.contains(l))
                    .toList();
            fullRefund = remainingLabels.isEmpty();

            inventory.restoreSoldSeats(toRefund);
        } else {
            int unitPrice = slot.getUnitPrice();
            int alreadyRefundedQty = unitPrice > 0 ? (int) (booking.getRefundedAmount() / unitPrice) : 0;
            int remainingQty = hold.getQuantity() - alreadyRefundedQty;
            if (remainingQty <= 0) {
                throw new ConflictException("ALREADY_REFUNDED", "Booking " + bookingRef + " was already fully refunded");
            }
            int requestedQty = (request != null && request.quantity() != null) ? request.quantity() : remainingQty;
            if (requestedQty <= 0 || requestedQty > remainingQty) {
                throw new BadRequestException("INVALID_REFUND_QUANTITY",
                        "Refund quantity must be between 1 and " + remainingQty);
            }
            refundedQty = requestedQty;
            refundAmount = (long) refundedQty * unitPrice;
            refundedLabels = List.of();
            remainingLabels = List.of();
            fullRefund = (refundedQty == remainingQty);

            inventory.restoreSoldUnits(hold, refundedQty);
        }

        booking.setRefundedAmount(booking.getRefundedAmount() + refundAmount);
        booking.setStatus(fullRefund ? "REFUNDED" : "PARTIALLY_REFUNDED");
        bookings.save(booking);

        if (booking.getPaymentId() != null) {
            payments.findById(booking.getPaymentId()).ifPresent(p -> {
                p.setStatus(fullRefund ? PaymentStatus.REFUNDED : PaymentStatus.PARTIALLY_REFUNDED);
                payments.save(p);
            });
        }

        String reason = (request != null && request.reason() != null && !request.reason().isBlank())
                ? request.reason().trim()
                : "USER_REQUESTED";
        if (reason.length() > 64) {
            reason = reason.substring(0, 64);
        }

        Refund refund = new Refund();
        refund.setPaymentId(booking.getPaymentId());
        refund.setBookingId(booking.getId());
        refund.setAmount(refundAmount);
        refund.setReason(reason);
        refund.setStatus("COMPLETED");
        refund.setSeatLabels(refundedLabels.isEmpty() ? null : String.join(",", refundedLabels));
        refund.setCreatedAt(clock.now());
        refund = refunds.save(refund);

        String details = "booking=" + bookingRef + ", amount=" + refundAmount
                + (refundedLabels.isEmpty() ? "" : ", seats=" + String.join(",", refundedLabels));
        ledger.record(LedgerEventType.REFUNDED, hold.getId(), slot.getId(), refundedQty, details);

        return new RefundResponse(refund.getId(), booking.getBookingRef(), booking.getStatus(), refundAmount,
                booking.getRefundedAmount(), booking.getAmount(), refundedLabels, remainingLabels,
                refund.getStatus(), refund.getCreatedAt());
    }

    // ------------------------------------------------------------------ demo gateway

    /** Rejects malformed card / UPI details before anything is recorded (400). */
    private static void validatePaymentDetails(PaymentRequest r) {
        if ("CARD".equals(r.method())) {
            String digits = r.cardNumber() == null ? "" : r.cardNumber().replaceAll("\\s", "");
            if (!digits.matches("\\d{16}")) {
                throw new BadRequestException("INVALID_CARD", "Enter a 16-digit card number");
            }
        } else {
            String upi = r.upiId() == null ? "" : r.upiId().trim();
            if (!upi.matches("[\\w.-]+@[\\w]+")) {
                throw new BadRequestException("INVALID_UPI", "Enter a valid UPI ID, e.g. name@upi");
            }
        }
    }

    /**
     * OTP step. With otpChallengeId: the OTP service verifies and consumes it (single use);
     * errors such as OTP_INVALID / OTP_EXPIRED / OTP_LOCKED are returned to the client.
     * Without it: legacy demo OTP 123456, unless otp.require-challenge=true.
     */
    private boolean checkOtp(PaymentRequest r, ReservationHold hold, String userId) {
        if (r.otpChallengeId() != null) {
            otpService.verifyAndConsume(r.otpChallengeId(), r.otp(), hold.getId(), userId);
            return true;
        }
        if (requireOtpChallenge) {
            throw new BadRequestException("OTP_CHALLENGE_REQUIRED", "Request an OTP first (POST /api/v1/otp/send)");
        }
        return DEMO_OTP.equals(r.otp());
    }

    /** Demo gateway decision after the OTP passed. */
    private GatewayResult charge(PaymentRequest r) {
        if ("CARD".equals(r.method())) {
            String digits = r.cardNumber().replaceAll("\\s", "");
            if (DECLINE_CARD.equals(digits)) {
                return new GatewayResult(false, "Card declined by the bank", last4(r));
            }
            return new GatewayResult(true, null, last4(r));
        }
        if (r.upiId().trim().toLowerCase().startsWith("fail")) {
            return new GatewayResult(false, "UPI payment failed", null);
        }
        return new GatewayResult(true, null, null);
    }

    private static String last4(PaymentRequest r) {
        if (!"CARD".equals(r.method()) || r.cardNumber() == null) {
            return null;
        }
        String digits = r.cardNumber().replaceAll("\\s", "");
        return digits.length() >= 4 ? digits.substring(digits.length() - 4) : null;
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
