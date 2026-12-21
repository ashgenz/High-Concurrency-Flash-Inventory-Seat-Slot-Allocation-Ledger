package com.ledger.allocation.api.controller;

import com.ledger.allocation.api.dto.request.WebhookRequest;
import com.ledger.allocation.api.dto.response.WebhookResponse;
import com.ledger.allocation.service.PaymentWebhookService;
import jakarta.validation.Valid;
import org.springframework.web.bind.annotation.*;

/** Simulated gateway callback, including payments that arrive after the hold expired. */
@RestController
@RequestMapping("/api/v1/webhooks")
public class WebhookController {

    private final PaymentWebhookService webhooks;

    public WebhookController(PaymentWebhookService webhooks) {
        this.webhooks = webhooks;
    }

    @PostMapping("/payment")
    public WebhookResponse payment(@Valid @RequestBody WebhookRequest request) {
        return webhooks.handle(request);
    }
}
