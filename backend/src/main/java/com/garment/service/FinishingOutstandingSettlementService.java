package com.garment.service;

import com.garment.DTO.FinishingOutstandingSettlementDTO;
import com.garment.model.FinishingInward;
import com.garment.model.FinishingInwardRow;
import com.garment.model.FinishingOutward;
import com.garment.model.FinishingOutwardRow;
import com.garment.model.FinishingOutstandingSettlement;
import com.garment.repository.FinishingInwardRepository;
import com.garment.repository.FinishingOutwardRepository;
import com.garment.repository.FinishingOutstandingSettlementRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Locale;
import java.util.stream.Collectors;

@Service
@RequiredArgsConstructor
public class FinishingOutstandingSettlementService {
    private final FinishingOutstandingSettlementRepository settlementRepository;
    private final FinishingOutwardRepository outwardRepository;
    private final FinishingInwardRepository inwardRepository;

    private String norm(String value) {
        return value == null ? "" : value.trim().replaceAll("\\s+", " ").toUpperCase(Locale.ROOT);
    }

    private BigDecimal number(String value) {
        try {
            return value == null || value.isBlank() ? BigDecimal.ZERO : new BigDecimal(value.trim());
        } catch (NumberFormatException ex) {
            return BigDecimal.ZERO;
        }
    }

    private boolean sameItem(String first, String second) {
        String a = norm(first);
        String b = norm(second);
        return a.equals(b) || a.endsWith("/ " + b) || b.endsWith("/ " + a);
    }

    private BigDecimal sumSettled(String party, String lot, String item) {
        return settlementRepository.findAll().stream()
                .filter(x -> norm(x.getPartyName()).equals(norm(party))
                        && norm(x.getLotNo()).equals(norm(lot))
                        && sameItem(x.getItemName(), item))
                .map(x -> number(x.getSettledWeight()))
                .reduce(BigDecimal.ZERO, BigDecimal::add);
    }

    private BigDecimal sumOutward(String party, String lot, String item) {
        BigDecimal total = BigDecimal.ZERO;
        for (FinishingOutward doc : outwardRepository.findAll()) {
            if (!norm(doc.getPartyName()).equals(norm(party)) || doc.getRows() == null) continue;
            for (FinishingOutwardRow row : doc.getRows()) {
                if (norm(row.getLotNo()).equals(norm(lot)) && sameItem(row.getItemName(), item)) {
                    total = total.add(number(row.getWeight()));
                }
            }
        }
        return total;
    }

    private BigDecimal sumReceived(String party, String lot, String item) {
        BigDecimal total = BigDecimal.ZERO;
        for (FinishingInward doc : inwardRepository.findAll()) {
            if (!norm(doc.getPartyName()).equals(norm(party)) || doc.getRows() == null) continue;
            for (FinishingInwardRow row : doc.getRows()) {
                if (norm(row.getLotNo()).equals(norm(lot)) && sameItem(row.getItemName(), item)) {
                    String receivedValue = row.getReceivedWeight();
                    total = total.add(receivedValue == null || receivedValue.isBlank()
                            ? number(row.getWeight()) : number(receivedValue));
                }
            }
        }
        return total;
    }

    @Transactional
    public FinishingOutstandingSettlementDTO create(FinishingOutstandingSettlementDTO dto) {
        if (dto.getPartyName() == null || dto.getPartyName().isBlank()
                || dto.getLotNo() == null || dto.getLotNo().isBlank()
                || dto.getItemName() == null || dto.getItemName().isBlank()) {
            throw new IllegalArgumentException("Party, lot number and item are required");
        }

        BigDecimal outward = sumOutward(dto.getPartyName(), dto.getLotNo(), dto.getItemName());
        BigDecimal received = sumReceived(dto.getPartyName(), dto.getLotNo(), dto.getItemName());
        BigDecimal settled = sumSettled(dto.getPartyName(), dto.getLotNo(), dto.getItemName());
        BigDecimal pending = outward.subtract(received).subtract(settled);
        BigDecimal requested = number(dto.getSettledWeight());

        if (requested.compareTo(BigDecimal.ZERO) <= 0 || requested.compareTo(pending) > 0) {
            throw new IllegalArgumentException("Settlement weight must be greater than zero and not exceed pending weight: "
                    + pending.max(BigDecimal.ZERO).toPlainString());
        }

        FinishingOutstandingSettlement entity = new FinishingOutstandingSettlement();
        entity.setPartyName(dto.getPartyName().trim());
        entity.setLotNo(dto.getLotNo().trim());
        entity.setItemName(dto.getItemName().trim());
        entity.setOutwardWeight(outward.setScale(3, RoundingMode.HALF_UP).toPlainString());
        entity.setReceivedWeight(received.setScale(3, RoundingMode.HALF_UP).toPlainString());
        entity.setSettledWeight(requested.setScale(3, RoundingMode.HALF_UP).toPlainString());
        entity.setSettledAt(LocalDateTime.now());
        return toDTO(settlementRepository.save(entity));
    }

    @Transactional(readOnly = true)
    public List<FinishingOutstandingSettlementDTO> findAll() {
        return settlementRepository.findAllByOrderBySettledAtDesc().stream()
                .map(entity -> {
                    FinishingOutstandingSettlementDTO dto = toDTO(entity);
                    BigDecimal currentOutward = sumOutward(entity.getPartyName(), entity.getLotNo(), entity.getItemName());
                    BigDecimal currentReceived = sumReceived(entity.getPartyName(), entity.getLotNo(), entity.getItemName());
                    dto.setOutwardWeight(currentOutward.setScale(3, RoundingMode.HALF_UP).toPlainString());
                    dto.setReceivedWeight(currentReceived.setScale(3, RoundingMode.HALF_UP).toPlainString());
                    return dto;
                }).collect(Collectors.toList());
    }

    @Transactional
    public void delete(Long id) {
        if (!settlementRepository.existsById(id)) {
            throw new IllegalArgumentException("Settlement not found: " + id);
        }
        settlementRepository.deleteById(id);
    }

    private FinishingOutstandingSettlementDTO toDTO(FinishingOutstandingSettlement entity) {
        return new FinishingOutstandingSettlementDTO(
                entity.getId(), entity.getPartyName(), entity.getLotNo(), entity.getItemName(),
                entity.getOutwardWeight(), entity.getReceivedWeight(), entity.getSettledWeight(),
                entity.getSettledAt());
    }
}
