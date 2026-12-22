package com.ledger.allocation.payment;

import com.ledger.allocation.api.dto.request.PaymentRequest;
import com.ledger.allocation.api.dto.request.WebhookRequest;
import com.ledger.allocation.api.dto.response.HoldResponse;
import com.ledger.allocation.api.dto.response.PaymentResponse;
import com.ledger.allocation.api.dto.response.SlotResponse;
import com.ledger.allocation.api.dto.response.WebhookResponse;
import com.ledger.allocation.domain.entity.Payment;
import com.ledger.allocation.domain.enums.LedgerEventType;
import com.ledger.allocation.domain.enums.PaymentStatus;
import com.ledger.allocation.repository.LedgerEntryRepository;
import com.ledger.allocation.repository.PaymentRepository;
import com.ledger.allocation.repository.RefundRepository;
import com.ledger.allocation.service.InventoryService;
import com.ledger.allocation.service.PaymentService;
import com.ledger.allocation.service.PaymentWebhookService;
import com.ledger.allocation.support.IntegrationTestBase;
import com.ledger.allocation.support.TestDataFactory;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

import java.time.Duration;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

/** PS-02 split-brain case: the bank reports success after the hold already expired. */
class WebhookAfterExpiryTest extends IntegrationTestBase {

    @Autowired
    private PaymentWebhookService webhooks;

    @Autowired
    private PaymentService payments;

    @Autowired
    private PaymentRepository paymentRepository;

    @Autowired
    private RefundRepository refunds;

    @Autowired
    private LedgerEntryRepository ledger;

    @Autowired
    private InventoryService inventory;

    @Test
    @DisplayName("Webhook SUCCESS after expiry: no seat revived, refund raised, LATE_PAYMENT_CONFLICT logged")
    void lateWebhookRefunds() {
        SlotResponse slot = data.quantitySlot(5, 1);
        HoldResponse hold = data.hold(slot.id(), TestDataFactory.newUser(), 1);
        String gatewayRef = "GW-" + UUID.randomUUID();

        clock.advance(Duration.ofSeconds(200));
        WebhookResponse response = webhooks.handle(new WebhookRequest(hold.holdId(), gatewayRef, "SUCCESS", 0));

        assertThat(response.outcome()).isEqualTo("REFUND_INITIATED");
        Payment payment = paymentRepository.findByGatewayRef(gatewayRef).orElseThrow();
        assertThat(payment.getStatus()).isEqualTo(PaymentStatus.LATE_CONFLICT);
        assertThat(refunds.findByPaymentId(payment.getId())).hasSize(1);
        assertThat(ledger.countByHoldIdAndEventType(hold.holdId(), LedgerEventType.LATE_PAYMENT_CONFLICT)).isEqualTo(1);
        assertThat(inventory.balance(slot.id()).sold()).isZero();

        // The gateway retries the same callback: handled idempotently, still one refund
        WebhookResponse again = webhooks.handle(new WebhookRequest(hold.holdId(), gatewayRef, "SUCCESS", 0));
        assertThat(again.outcome()).isEqualTo("REFUND_INITIATED");
        assertThat(refunds.findByPaymentId(payment.getId())).hasSize(1);
    }

    @Test
    @DisplayName("Webhook SUCCESS in time confirms the booking")
    void webhookInTimeConfirms() {
        SlotResponse slot = data.quantitySlot(5, 1);
        HoldResponse hold = data.hold(slot.id(), TestDataFactory.newUser(), 1);

        WebhookResponse response = webhooks.handle(new WebhookRequest(hold.holdId(), "GW-" + UUID.randomUUID(), "SUCCESS", 0));

        assertThat(response.outcome()).isEqualTo("CONFIRMED");
        assertThat(response.bookingId()).startsWith("BK-");
        assertThat(inventory.balance(slot.id()).sold()).isEqualTo(1);
    }

    @Test
    @DisplayName("Demo gateway: wrong OTP fails, seats stay held; correct OTP confirms")
    void demoGateway() {
        SlotResponse slot = data.quantitySlot(5, 1);
        HoldResponse hold = data.hold(slot.id(), TestDataFactory.newUser(), 1);

        PaymentResponse failed = payments.pay(new PaymentRequest(hold.holdId(), "UPI", "demo@upi", null, "000000", null, null), null);
        assertThat(failed.status()).isEqualTo("FAILED");
        assertThat(inventory.balance(slot.id()).held()).isEqualTo(1);

        PaymentResponse ok = payments.pay(new PaymentRequest(hold.holdId(), "UPI", "demo@upi", null, "123456", null, null), null);
        assertThat(ok.status()).isEqualTo("SUCCESS");
        assertThat(ok.bookingId()).startsWith("BK-");
    }
}
