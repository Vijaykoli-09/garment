package com.garment.controller;

import com.garment.DTO.ArtStockAdjustmentRequest;
import com.garment.model.ArtStockAdjustment;
import com.garment.repository.ArtStockAdjustmentRepository;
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
@RequestMapping("/api/art-stock-adjustments")
@RequiredArgsConstructor
@CrossOrigin(originPatterns = "*")
public class ArtStockAdjustmentController {

    private final ArtStockAdjustmentRepository repo;

    @PostMapping
    public ResponseEntity<?> create(@RequestBody ArtStockAdjustmentRequest req) {
        try {
            ResponseEntity<?> validation = validate(req);
            if (validation != null) return validation;

            ArtStockAdjustment a = ArtStockAdjustment.builder()
                    .adjDate(LocalDate.parse(req.getAdjDate().trim()))
                    .artSerial(trimToNull(req.getArtSerial()))
                    .artGroup(trimToNull(req.getArtGroup()))
                    .artNo(req.getArtNo().trim())
                    .artName(trimToNull(req.getArtName()))
                    .shadeCode(trimToNull(req.getShadeCode()))
                    .shadeName(req.getShadeName().trim())
                    .sizeSerial(trimToNull(req.getSizeSerial()))
                    .sizeName(req.getSizeName().trim())
                    .pcsDelta(req.getPcsDelta() == null ? BigDecimal.ZERO : req.getPcsDelta())
                    .perBox(req.getPerBox())
                    .rate(req.getRate())
                    .remarks(trimToNull(req.getRemarks()))
                    .build();

            return ResponseEntity.status(HttpStatus.CREATED).body(repo.save(a));
        } catch (Exception e) {
            return ResponseEntity.status(500).body("Save failed: " + e.getMessage());
        }
    }

    @GetMapping
    public List<ArtStockAdjustment> list(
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
    public ResponseEntity<?> update(@PathVariable Long id, @RequestBody ArtStockAdjustmentRequest req) {
        try {
            Optional<ArtStockAdjustment> optional = repo.findById(id);
            if (optional.isEmpty()) return ResponseEntity.notFound().build();

            ResponseEntity<?> validation = validate(req);
            if (validation != null) return validation;

            ArtStockAdjustment a = optional.get();
            a.setAdjDate(LocalDate.parse(req.getAdjDate().trim()));
            a.setArtSerial(trimToNull(req.getArtSerial()));
            a.setArtGroup(trimToNull(req.getArtGroup()));
            a.setArtNo(req.getArtNo().trim());
            a.setArtName(trimToNull(req.getArtName()));
            a.setShadeCode(trimToNull(req.getShadeCode()));
            a.setShadeName(req.getShadeName().trim());
            a.setSizeSerial(trimToNull(req.getSizeSerial()));
            a.setSizeName(req.getSizeName().trim());
            a.setPcsDelta(req.getPcsDelta() == null ? BigDecimal.ZERO : req.getPcsDelta());
            a.setPerBox(req.getPerBox());
            a.setRate(req.getRate());
            a.setRemarks(trimToNull(req.getRemarks()));

            return ResponseEntity.ok(repo.save(a));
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

    private ResponseEntity<?> validate(ArtStockAdjustmentRequest req) {
        String adjDate = req.getAdjDate() == null ? "" : req.getAdjDate().trim();
        String artNo = req.getArtNo() == null ? "" : req.getArtNo().trim();
        String shadeName = req.getShadeName() == null ? "" : req.getShadeName().trim();
        String sizeName = req.getSizeName() == null ? "" : req.getSizeName().trim();

        if (adjDate.isEmpty() || artNo.isEmpty() || shadeName.isEmpty() || sizeName.isEmpty()) {
            return ResponseEntity.badRequest().body("Missing required fields (adjDate, artNo, shadeName, sizeName)");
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
