package com.garment.serviceImpl;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.garment.DTO.MaterialStockRequestDTO;
import com.garment.DTO.MaterialStockResponseDTO;
import com.garment.model.MaterialStock;
import com.garment.model.PurchaseEntryItem;
import com.garment.model.KnittingOutwardChallanRow;
import com.garment.repository.MaterialStockRepository;
import com.garment.repository.MaterialStockArtConsumptionRepository;
import com.garment.service.MaterialStockService;

import lombok.RequiredArgsConstructor;

@Service
@RequiredArgsConstructor
public class MaterialStockServiceImpl implements MaterialStockService {

    private final MaterialStockRepository stockRepo;
    private final MaterialStockArtConsumptionRepository artConsumptionRepo;

    @Override
    public void creditStock(PurchaseEntryItem entryItem) {
        if (entryItem == null || entryItem.getMaterial() == null) return;

        Long materialId = entryItem.getMaterial().getId();
        String shadeCode = entryItem.getShade() != null
                ? entryItem.getShade().getShadeCode() : null;
        Double qty = entryItem.getWtPerBox() != null ? entryItem.getWtPerBox() : 0.0;

        MaterialStock stock = stockRepo.findByMaterial_IdAndShade_ShadeCode(materialId, shadeCode)
                .orElseGet(() -> {
                    MaterialStock created = new MaterialStock();
                    created.setMaterial(entryItem.getMaterial());
                    created.setShade(entryItem.getShade());
                    double opening = entryItem.getMaterial().getOpeningStock() != null
                            ? entryItem.getMaterial().getOpeningStock().doubleValue() : 0.0;
                    created.setOpeningStock(opening);
                    created.setPurchase(0.0);
                    created.setConsumed(0.0);
                    created.setBalance(opening);
                    created.setTransactionDate(LocalDate.now());
                    return created;
                });

        stock.setPurchase(nvl(stock.getPurchase()) + qty);
        stock.setBalance(nvl(stock.getOpeningStock()) + nvl(stock.getPurchase()) - nvl(stock.getConsumed()));
        stockRepo.save(stock);
    }

    @Override
    public void debitStockFromKnittingOutward(KnittingOutwardChallanRow row) {
        if (row == null || row.getMaterial() == null) return;

        Long materialId = row.getMaterial().getId();
        String shadeCode = row.getShade() != null ? row.getShade().getShadeCode() : null;

        double qty = row.getWtPerBox() != null
                ? row.getWtPerBox().doubleValue()
                : (row.getWeight() != null ? row.getWeight() : 0.0);

        MaterialStock stock = stockRepo.findByMaterial_IdAndShade_ShadeCode(materialId, shadeCode)
                .orElseGet(() -> {
                    MaterialStock created = new MaterialStock();
                    created.setMaterial(row.getMaterial());
                    created.setShade(row.getShade());
                    double opening = row.getMaterial().getOpeningStock() != null
                            ? row.getMaterial().getOpeningStock().doubleValue() : 0.0;
                    created.setOpeningStock(opening);
                    created.setPurchase(0.0);
                    created.setConsumed(0.0);
                    created.setBalance(opening);
                    created.setTransactionDate(LocalDate.now());
                    return created;
                });

        stock.setConsumed(nvl(stock.getConsumed()) + qty);
        stock.setBalance(nvl(stock.getOpeningStock()) + nvl(stock.getPurchase()) - nvl(stock.getConsumed()));
        stockRepo.save(stock);
    }

    /**
     * Report uses the current cumulative MaterialStock snapshot.
     * Knitting Outward consumption is already persisted in MaterialStock.consumed
     * by debitStockFromKnittingOutward(), so it is NOT added again from outwardRepo.
     * Art consumption is independently calculated from Art Creation details ×
     * actual Production Receipt pcs for the selected process and date range.
     */
    @Override
    @Transactional(readOnly = true)
    public List<MaterialStockResponseDTO> getStockReport(MaterialStockRequestDTO req) {
        if (req == null || req.getItemIds() == null || req.getItemIds().isEmpty()) {
            return List.of();
        }

        LocalDate fromDate = parseDate(req.getFromDate());
        LocalDate toDate = parseDate(req.getToDate());
        if (toDate == null) toDate = LocalDate.now();
        if (fromDate != null && fromDate.isAfter(toDate)) {
            throw new IllegalArgumentException("From Date cannot be after To Date.");
        }

        List<Long> itemIds = req.getItemIds().stream().filter(id -> id != null && id > 0)
                .distinct().collect(Collectors.toList());
        if (itemIds.isEmpty()) return List.of();

        List<MaterialStock> stocks = stockRepo.findByMaterial_IdIn(itemIds);

        // One grouped query; no N+1 Art/Production API calls.
        Map<Long, Double> artConsumedByMaterial = artConsumptionRepo
                .getArtConsumption(itemIds, fromDate, toDate)
                .stream()
                .collect(Collectors.toMap(
                        MaterialStockArtConsumptionRepository.ArtConsumptionRow::getMaterialId,
                        row -> nvl(row.getConsumedQty()),
                        Double::sum,
                        LinkedHashMap::new));

        Map<Long, List<MaterialStock>> stockByMaterial = stocks.stream()
                .collect(Collectors.groupingBy(
                        stock -> stock.getMaterial().getId(),
                        LinkedHashMap::new,
                        Collectors.toList()));

        List<MaterialStockResponseDTO> result = new ArrayList<>();

        for (Long materialId : itemIds) {
            List<MaterialStock> materialStocks = stockByMaterial.getOrDefault(materialId, List.of());
            double artConsumed = artConsumedByMaterial.getOrDefault(materialId, 0.0);

            if (materialStocks.isEmpty()) {
                // Art may be configured for a material before the first purchase.
                continue;
            }

            double materialPurchase = materialStocks.stream()
                    .mapToDouble(s -> nvl(s.getPurchase())).sum();
            double knittingConsumed = materialStocks.stream()
                    .mapToDouble(s -> nvl(s.getConsumed())).sum();

            // Keep shade-level stock rows. Art Creation has no shade field in its
            // accessory-detail mapping, so Art consumption is shown once in a
            // separate "-" shade row instead of being duplicated across shades.
            for (MaterialStock stock : materialStocks) {
                MaterialStockResponseDTO dto = new MaterialStockResponseDTO();
                dto.setId(stock.getId());
                dto.setMaterialId(materialId);
                dto.setGroupName(stock.getMaterial().getMaterialGroup() != null
                        ? stock.getMaterial().getMaterialGroup().getMaterialGroup() : "-");
                dto.setItemName(stock.getMaterial().getMaterialName());
                dto.setShadeName(stock.getShade() != null ? stock.getShade().getShadeName() : "-");
                dto.setOpeningStock(nvl(stock.getOpeningStock()));
                dto.setPurchase(nvl(stock.getPurchase()));
                dto.setConsumed(nvl(stock.getConsumed()));
                dto.setBalance(nvl(stock.getOpeningStock()) + nvl(stock.getPurchase())
                        - nvl(stock.getConsumed()));
                result.add(dto);
            }

            if (artConsumed > 0) {
                MaterialStock sample = materialStocks.get(0);
                MaterialStockResponseDTO artRow = new MaterialStockResponseDTO();
                artRow.setId(-Math.abs(materialId));
                artRow.setMaterialId(materialId);
                artRow.setGroupName(sample.getMaterial().getMaterialGroup() != null
                        ? sample.getMaterial().getMaterialGroup().getMaterialGroup() : "-");
                artRow.setItemName(sample.getMaterial().getMaterialName());
                artRow.setShadeName("Art Consumption");
                artRow.setOpeningStock(0.0);
                artRow.setPurchase(0.0);
                artRow.setConsumed(artConsumed);
                artRow.setBalance(-artConsumed);
                result.add(artRow);
            }
        }

        return result;
    }

    private static LocalDate parseDate(String value) {
        return value == null || value.isBlank() ? null : LocalDate.parse(value.trim());
    }

    private static double nvl(Double value) {
        return value == null ? 0.0 : value;
    }
}
