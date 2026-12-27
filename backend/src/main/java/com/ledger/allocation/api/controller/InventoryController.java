package com.ledger.allocation.api.controller;

import com.ledger.allocation.api.dto.request.CreateSlotRequest;
import com.ledger.allocation.api.dto.response.SeatResponse;
import com.ledger.allocation.api.dto.response.ShardResponse;
import com.ledger.allocation.api.dto.response.SlotResponse;
import com.ledger.allocation.api.dto.response.TierResponse;
import com.ledger.allocation.service.InventoryService;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;

import java.util.List;

/** Event / inventory catalogue: create and view events, seat maps and shard balances. */
@RestController
@RequestMapping("/api/v1/slots")
public class InventoryController {

    private final InventoryService inventory;

    public InventoryController(InventoryService inventory) {
        this.inventory = inventory;
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public SlotResponse create(@Valid @RequestBody CreateSlotRequest request) {
        return inventory.createSlot(request);
    }

    @GetMapping
    public List<SlotResponse> list() {
        return inventory.listSlots();
    }

    @GetMapping("/{slotId}")
    public SlotResponse get(@PathVariable Long slotId) {
        return inventory.getSlot(slotId);
    }

    @GetMapping("/{slotId}/seats")
    public List<SeatResponse> seats(@PathVariable Long slotId) {
        return inventory.seats(slotId);
    }

    @GetMapping("/{slotId}/shards")
    public List<ShardResponse> shards(@PathVariable Long slotId) {
        return inventory.shards(slotId);
    }

    @GetMapping("/{slotId}/tiers")
    public List<TierResponse> tiers(@PathVariable Long slotId) {
        return inventory.tiers(slotId);
    }
}
