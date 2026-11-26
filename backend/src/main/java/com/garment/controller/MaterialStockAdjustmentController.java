package com.garment.controller;

import com.garment.DTO.MaterialStockAdjustmentRequest;
import com.garment.model.MaterialStockAdjustment;
import com.garment.repository.MaterialStockAdjustmentRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.http.*;
import org.springframework.web.bind.annotation.*;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.Optional;

@RestController
@RequestMapping("/api/material-stock-adjustments")
@RequiredArgsConstructor
@CrossOrigin(originPatterns = "*")
public class MaterialStockAdjustmentController {

    private final MaterialStockAdjustmentRepository repo;

    @PostMapping
    public ResponseEntity<?> create(@RequestBody MaterialStockAdjustmentRequest req) {
        try {
            ResponseEntity<?> validation = validate(req);
            if (validation != null) return validation;

            MaterialStockAdjustment m = MaterialStockAdjustment.builder()
                    .adjDate(LocalDate.parse(req.getAdjDate().trim()))
                    .materialGroupId(req.getMaterialGroupId())
                    .materialId(req.getMaterialId())
                    .shadeName(trimToNull(req.getShadeName()))
                    .qtyDelta(req.getQtyDelta() == null ? BigDecimal.ZERO : req.getQtyDelta())
                    .remarks(trimToNull(req.getRemarks()))
                    .build();

            return ResponseEntity.status(HttpStatus.CREATED).body(repo.save(m));
        } catch (Exception e) {
            return ResponseEntity.status(500).body("Save failed: " + e.getMessage());
        }
    }

    @GetMapping
    public List<MaterialStockAdjustment> list(
            @RequestParam(required = false) String toDate,
            @RequestParam(defaultValue = "5000") int limit
    ) {
        LocalDate t = (toDate == null || toDate.isBlank()) ? LocalDate.now() : LocalDate.parse(toDate.trim());
        int safeLimit = Math.max(1, Math.min(limit, 10000));
        return repo.findByAdjDateLessThanEqual(
                t, PageRequest.of(0, safeLimit, Sort.by(Sort.Direction.DESC, "id"))
        ).getContent();
    }

    @PutMapping("/{id}")
    public ResponseEntity<?> update(@PathVariable Long id, @RequestBody MaterialStockAdjustmentRequest req) {
        try {
            Optional<MaterialStockAdjustment> optional = repo.findById(id);
            if (optional.isEmpty()) return ResponseEntity.notFound().build();

            ResponseEntity<?> validation = validate(req);
            if (validation != null) return validation;

            MaterialStockAdjustment m = optional.get();
            m.setAdjDate(LocalDate.parse(req.getAdjDate().trim()));
            m.setMaterialGroupId(req.getMaterialGroupId());
            m.setMaterialId(req.getMaterialId());
            m.setShadeName(trimToNull(req.getShadeName()));
            m.setQtyDelta(req.getQtyDelta() == null ? BigDecimal.ZERO : req.getQtyDelta());
            m.setRemarks(trimToNull(req.getRemarks()));

            return ResponseEntity.ok(repo.save(m));
        } catch (Exception e) {
            return ResponseEntity.status(500).body("Update failed: " + e.getMessage());
        }
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<?> delete(@PathVariable Long id) {
        if (!repo.existsById(id)) return ResponseEntity.notFound().build();
        repo.deleteById(id);
        return ResponseEntity.noContent().build();
    }

    private ResponseEntity<?> validate(MaterialStockAdjustmentRequest req) {
        String adjDate = req.getAdjDate() == null ? "" : req.getAdjDate().trim();
        Long groupId = req.getMaterialGroupId();
        Long materialId = req.getMaterialId();

        if (adjDate.isEmpty() || groupId == null || groupId <= 0 || materialId == null || materialId <= 0) {
            return ResponseEntity.badRequest().body("Missing required fields (adjDate, materialGroupId, materialId)");
        }
        try {
            LocalDate.parse(adjDate);
        } catch (Exception e) {
            return ResponseEntity.badRequest().body("Invalid adjDate format. Use YYYY-MM-DD");
        }
        return null;
    }

    private String trimToNull(String s) {
        if (s == null) return null;
        String t = s.trim();
        return t.isEmpty() ? null : t;
    }
}
