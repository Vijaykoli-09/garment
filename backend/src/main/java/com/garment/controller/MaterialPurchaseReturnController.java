package com.garment.controller;

import java.util.List;

import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.CrossOrigin;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.garment.DTO.MaterialPurchaseReturnItemDTO;
import com.garment.DTO.MaterialPurchaseReturnRequestDTO;
import com.garment.DTO.MaterialPurchaseReturnResponseDTO;
import com.garment.service.MaterialPurchaseReturnService;
import com.garment.serviceImpl.PurchaseEntryReturnLookupService;
import com.garment.serviceImpl.PurchaseEntryReturnLookupService.PurchaseEntryReturnItemDTO;

import lombok.RequiredArgsConstructor;

@RestController
@RequestMapping("/api/material-purchase/return-item")
@RequiredArgsConstructor
@CrossOrigin(originPatterns = "*")
public class MaterialPurchaseReturnController {

    private final MaterialPurchaseReturnService service;
    private final PurchaseEntryReturnLookupService entryLookupService;

    @PostMapping
    public ResponseEntity<MaterialPurchaseReturnResponseDTO> create(
            @RequestBody MaterialPurchaseReturnRequestDTO dto) {
        return ResponseEntity.ok(service.toResponseDTO(service.create(dto)));
    }

    @GetMapping
    public ResponseEntity<List<MaterialPurchaseReturnResponseDTO>> getAll() {
        return ResponseEntity.ok(service.getAll());
    }

    @GetMapping("/{id}")
    public ResponseEntity<MaterialPurchaseReturnResponseDTO> getById(@PathVariable Long id) {
        return ResponseEntity.ok(service.toResponseDTO(service.get(id)));
    }

    @PutMapping("/{id}")
    public ResponseEntity<MaterialPurchaseReturnResponseDTO> update(
            @PathVariable Long id,
            @RequestBody MaterialPurchaseReturnRequestDTO dto) {
        return ResponseEntity.ok(service.toResponseDTO(service.update(id, dto)));
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<Void> delete(@PathVariable Long id) {
        service.delete(id);
        return ResponseEntity.noContent().build();
    }

    // Existing Purchase Order item template.
    @GetMapping("/template/{partyId}")
    public ResponseEntity<List<MaterialPurchaseReturnItemDTO>> getTemplateByParty(
            @PathVariable Long partyId) {
        return ResponseEntity.ok(service.getTemplateByParty(partyId));
    }

    // Saved Purchase Entry received items for the selected party.
    @GetMapping("/entry-template/{partyId}")
    public ResponseEntity<List<PurchaseEntryReturnItemDTO>> getEntryTemplateByParty(
            @PathVariable Long partyId) {
        return ResponseEntity.ok(entryLookupService.findReceivedItemsByParty(partyId));
    }
}
