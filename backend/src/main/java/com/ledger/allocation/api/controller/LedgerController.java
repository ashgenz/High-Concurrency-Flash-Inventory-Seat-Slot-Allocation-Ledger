package com.ledger.allocation.api.controller;

import com.ledger.allocation.api.dto.response.BalanceResponse;
import com.ledger.allocation.api.dto.response.LedgerEntryResponse;
import com.ledger.allocation.domain.exception.BadRequestException;
import com.ledger.allocation.service.InventoryService;
import com.ledger.allocation.service.LedgerService;
import org.springframework.web.bind.annotation.*;

import java.util.List;

/** Audit trail and the invariant total == available + held + sold. */
@RestController
@RequestMapping("/api/v1/ledger")
public class LedgerController {

    private final LedgerService ledger;
    private final InventoryService inventory;

    public LedgerController(LedgerService ledger, InventoryService inventory) {
        this.ledger = ledger;
        this.inventory = inventory;
    }

    @GetMapping
    public List<LedgerEntryResponse> entries(@RequestParam(required = false) Long slotId,
                                             @RequestParam(required = false) Long holdId) {
        if (holdId != null) {
            return ledger.entriesForHold(holdId);
        }
        if (slotId != null) {
            return ledger.entriesForSlot(slotId);
        }
        throw new BadRequestException("SLOT_OR_HOLD_REQUIRED", "Pass slotId or holdId");
    }

    @GetMapping("/balance")
    public BalanceResponse balance(@RequestParam Long slotId) {
        return inventory.balance(slotId);
    }
}
