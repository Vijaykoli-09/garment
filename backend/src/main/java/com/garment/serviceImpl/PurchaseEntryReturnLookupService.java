package com.garment.serviceImpl;

import java.util.List;
import java.util.stream.Collectors;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.garment.model.MaterialPurchaseEntry;
import com.garment.model.MaterialPurchaseEntryItem;
import com.garment.repository.MaterialPurchaseRepository;

import lombok.RequiredArgsConstructor;

@Service
@RequiredArgsConstructor
public class PurchaseEntryReturnLookupService {

    private final MaterialPurchaseRepository entryRepository;

    @Transactional(readOnly = true)
    public List<PurchaseEntryReturnItemDTO> findReceivedItemsByParty(Long partyId) {
        return entryRepository.findEntriesWithItemsByPartyId(partyId).stream()
                .flatMap(entry -> entry.getItems().stream()
                        .map(item -> toDTO(entry, item)))
                .collect(Collectors.toList());
    }

    private PurchaseEntryReturnItemDTO toDTO(
            MaterialPurchaseEntry entry,
            MaterialPurchaseEntryItem item) {

        PurchaseEntryReturnItemDTO dto = new PurchaseEntryReturnItemDTO();
        dto.setOrderNo(item.getOrderNo());
        dto.setMaterialId(item.getMaterial() != null ? item.getMaterial().getId() : null);
        dto.setMaterialName(item.getMaterialName());
        dto.setUnit(item.getUnit());
        dto.setShadeCode(item.getShadeCode());
        dto.setShadeName(item.getShadeName());
        dto.setReceivedRolls(item.getRoll() != null ? item.getRoll().toPlainString() : "0");
        dto.setReceivedWeight(item.getWtPerBox() != null ? item.getWtPerBox().doubleValue() : 0.0);
        dto.setRate(item.getRate() != null ? item.getRate().doubleValue() : 0.0);
        dto.setAmount(item.getAmount() != null ? item.getAmount().doubleValue() : 0.0);
        dto.setChallanNo(entry.getChallanNo());
        dto.setEntryId(entry.getId());
        return dto;
    }

    public static class PurchaseEntryReturnItemDTO {
        private Long entryId;
        private String challanNo;
        private String orderNo;
        private Long materialId;
        private String materialName;
        private String unit;
        private String shadeCode;
        private String shadeName;
        private String receivedRolls;
        private Double receivedWeight;
        private Double rate;
        private Double amount;

        public Long getEntryId() { return entryId; }
        public void setEntryId(Long entryId) { this.entryId = entryId; }
        public String getChallanNo() { return challanNo; }
        public void setChallanNo(String challanNo) { this.challanNo = challanNo; }
        public String getOrderNo() { return orderNo; }
        public void setOrderNo(String orderNo) { this.orderNo = orderNo; }
        public Long getMaterialId() { return materialId; }
        public void setMaterialId(Long materialId) { this.materialId = materialId; }
        public String getMaterialName() { return materialName; }
        public void setMaterialName(String materialName) { this.materialName = materialName; }
        public String getUnit() { return unit; }
        public void setUnit(String unit) { this.unit = unit; }
        public String getShadeCode() { return shadeCode; }
        public void setShadeCode(String shadeCode) { this.shadeCode = shadeCode; }
        public String getShadeName() { return shadeName; }
        public void setShadeName(String shadeName) { this.shadeName = shadeName; }
        public String getReceivedRolls() { return receivedRolls; }
        public void setReceivedRolls(String receivedRolls) { this.receivedRolls = receivedRolls; }
        public Double getReceivedWeight() { return receivedWeight; }
        public void setReceivedWeight(Double receivedWeight) { this.receivedWeight = receivedWeight; }
        public Double getRate() { return rate; }
        public void setRate(Double rate) { this.rate = rate; }
        public Double getAmount() { return amount; }
        public void setAmount(Double amount) { this.amount = amount; }
    }
}
