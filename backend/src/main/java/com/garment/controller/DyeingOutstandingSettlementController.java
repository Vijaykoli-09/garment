package com.garment.controller;

import com.garment.DTO.DyeingOutstandingSettlementDTO;
import com.garment.service.DyeingOutstandingSettlementService;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/api/dyeing-outstanding-settlements")
@CrossOrigin(origins = "http://localhost:3000")
@RequiredArgsConstructor
public class DyeingOutstandingSettlementController {

    private final DyeingOutstandingSettlementService service;

    @PostMapping
    public ResponseEntity<DyeingOutstandingSettlementDTO> create(
            @RequestBody DyeingOutstandingSettlementDTO dto) {
        return ResponseEntity.status(HttpStatus.CREATED).body(service.create(dto));
    }

    @GetMapping
    public ResponseEntity<List<DyeingOutstandingSettlementDTO>> getAll() {
        return ResponseEntity.ok(service.findAll());
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<Void> delete(@PathVariable Long id) {
        return service.deleteById(id)
                ? ResponseEntity.noContent().build()
                : ResponseEntity.notFound().build();
    }
}
