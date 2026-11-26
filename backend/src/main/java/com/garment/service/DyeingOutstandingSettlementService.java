package com.garment.service;

import com.garment.DTO.DyeingOutstandingSettlementDTO;
import com.garment.model.DyeingOutstandingSettlement;
import com.garment.model.DyeingInward;
import com.garment.model.DyeingInwardRow;
import com.garment.repository.DyeingOutstandingSettlementRepository;
import com.garment.repository.DyeingInwardRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.List;
import java.util.stream.Collectors;

@Service
@RequiredArgsConstructor
public class DyeingOutstandingSettlementService {

    private final DyeingOutstandingSettlementRepository repository;
    private final DyeingInwardRepository dyeingInwardRepository;

    @Transactional
    public DyeingOutstandingSettlementDTO create(DyeingOutstandingSettlementDTO dto) {
        if (dto == null || isBlank(dto.getPartyName()) ||
                isBlank(dto.getLotNo()) || isBlank(dto.getItemName())) {
            throw new IllegalArgumentException("Party, lot number and item are required.");
        }

        BigDecimal settledWeight = dto.getSettledWeight();
        if (settledWeight == null || settledWeight.compareTo(BigDecimal.ZERO) <= 0) {
            throw new IllegalArgumentException("Settled weight must be greater than zero.");
        }

        DyeingOutstandingSettlement entity = new DyeingOutstandingSettlement();
        entity.setPartyName(dto.getPartyName().trim());
        entity.setLotNo(dto.getLotNo().trim());
        entity.setItemName(dto.getItemName().trim());
        entity.setOutwardWeight(zeroIfNull(dto.getOutwardWeight()));
        // Always derive received weight from saved Dyeing Inward entries.
        // Do not trust the value sent by the browser; it may be stale or zero.
        entity.setReceivedWeight(findReceivedWeightFromInward(
                dto.getPartyName(), dto.getLotNo(), dto.getItemName()
        ));
        entity.setSettledWeight(settledWeight);
        entity.setSettledAt(LocalDateTime.now());

        return toDTO(repository.save(entity));
    }

    @Transactional(readOnly = true)
    public List<DyeingOutstandingSettlementDTO> findAll() {
        return repository.findAllByOrderBySettledAtDesc()
                .stream()
                .map(entity -> {
                    // Recalculate this field for older settlement records too.
                    BigDecimal actualReceived = findReceivedWeightFromInward(
                            entity.getPartyName(), entity.getLotNo(), entity.getItemName()
                    );
                    return toDTO(entity, actualReceived);
                })
                .collect(Collectors.toList());
    }

    @Transactional
    public boolean deleteById(Long id) {
        if (!repository.existsById(id)) {
            return false;
        }
        repository.deleteById(id);
        return true;
    }


    private BigDecimal findReceivedWeightFromInward(
            String partyName, String lotNo, String itemName) {
        String partyKey = normalize(partyName);
        String lotKey = normalize(lotNo);
        String itemKey = normalize(itemName);

        BigDecimal exactPartyTotal = BigDecimal.ZERO;
        BigDecimal partyLotFallbackTotal = BigDecimal.ZERO;
        BigDecimal lotItemFallbackTotal = BigDecimal.ZERO;
        List<DyeingInward> inwardEntries = dyeingInwardRepository.findAllByOrderByIdDesc();

        for (DyeingInward inward : inwardEntries) {
            if (inward.getRows() == null) {
                continue;
            }

            boolean exactParty = partyKey.equals(normalize(inward.getPartyName()));

            for (DyeingInwardRow row : inward.getRows()) {
                if (!lotKey.equals(normalize(row.getFabricLotNo()))) {
                    continue;
                }

                String inwardItemKey = normalize(row.getFabric());
                boolean sameItem = itemKey.isEmpty() || inwardItemKey.isEmpty()
                        || itemKey.equals(inwardItemKey);

                String receivedText = row.getReceivedWeight();
                BigDecimal received = parseWeight(receivedText);

                // Legacy rows may have receivedWeight as null, blank or zero
                // while the received quantity was stored in weight.
                if (received.compareTo(BigDecimal.ZERO) <= 0) {
                    received = parseWeight(row.getWeight());
                }

                if (exactParty) {
                    partyLotFallbackTotal = partyLotFallbackTotal.add(received);
                    if (sameItem) {
                        exactPartyTotal = exactPartyTotal.add(received);
                    }
                }
                if (sameItem) {
                    lotItemFallbackTotal = lotItemFallbackTotal.add(received);
                }
            }
        }

        if (exactPartyTotal.compareTo(BigDecimal.ZERO) > 0) {
            return exactPartyTotal;
        }
        if (partyLotFallbackTotal.compareTo(BigDecimal.ZERO) > 0) {
            return partyLotFallbackTotal;
        }
        return lotItemFallbackTotal;
    }

    private BigDecimal parseWeight(String value) {
        if (value == null || value.trim().isEmpty()) {
            return BigDecimal.ZERO;
        }
        try {
            return new BigDecimal(value.trim());
        } catch (NumberFormatException ignored) {
            return BigDecimal.ZERO;
        }
    }

    private String normalize(String value) {
        return value == null
                ? ""
                : value.trim().replaceAll("\\s+", " ").toUpperCase(java.util.Locale.ROOT);
    }

    private DyeingOutstandingSettlementDTO toDTO(DyeingOutstandingSettlement entity) {
        return toDTO(entity, entity.getReceivedWeight());
    }

    private DyeingOutstandingSettlementDTO toDTO(
            DyeingOutstandingSettlement entity, BigDecimal receivedWeight) {
        return new DyeingOutstandingSettlementDTO(
                entity.getId(),
                entity.getPartyName(),
                entity.getLotNo(),
                entity.getItemName(),
                entity.getOutwardWeight(),
                receivedWeight,
                entity.getSettledWeight(),
                entity.getSettledAt()
        );
    }

    private BigDecimal zeroIfNull(BigDecimal value) {
        return value == null ? BigDecimal.ZERO : value;
    }

    private boolean isBlank(String value) {
        return value == null || value.trim().isEmpty();
    }
}
