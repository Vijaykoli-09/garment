package com.garment.serviceImpl;

import java.util.ArrayList;
import java.util.List;
import java.util.stream.Collectors;

import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import com.garment.DTO.MaterialPurchaseReturnItemDTO;
import com.garment.DTO.MaterialPurchaseReturnRequestDTO;
import com.garment.DTO.MaterialPurchaseReturnResponseDTO;
import com.garment.model.Material;
import com.garment.model.MaterialPurchaseReturn;
import com.garment.model.MaterialPurchaseReturnItem;
import com.garment.model.Party;
import com.garment.model.PurchaseOrderItem;
import com.garment.model.Shade;
import com.garment.repository.MaterialPurchaseReturnRepository;
import com.garment.repository.MaterialRepository;
import com.garment.repository.PartyRepository;
import com.garment.repository.PurchaseOrderItemRepository;
import com.garment.repository.ShadeRepository;
import com.garment.service.MaterialPurchaseReturnService;

import jakarta.persistence.EntityNotFoundException;
import lombok.RequiredArgsConstructor;

@Service
@RequiredArgsConstructor
@Transactional
public class MaterialPurchaseReturnServiceImpl implements MaterialPurchaseReturnService {

    private final MaterialPurchaseReturnRepository returnRepo;
    private final PartyRepository partyRepo;
    private final MaterialRepository materialRepo;
    private final ShadeRepository shadeRepo;
    private final PurchaseOrderItemRepository purchaseOrderItemRepository;

    @Override
    public MaterialPurchaseReturn create(MaterialPurchaseReturnRequestDTO dto) {
        validateHeader(dto);

        Party party = partyRepo.findById(dto.getPartyId())
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.BAD_REQUEST, "Party not found"));

        Party receivedParty = partyRepo.findById(dto.getReceivedPartyId())
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.BAD_REQUEST, "Received Party not found"));

        MaterialPurchaseReturn entity = new MaterialPurchaseReturn();
        entity.setDate(dto.getDate());
        entity.setChallanNo(dto.getChallanNo());
        entity.setParty(party);
        entity.setReceivedParty(receivedParty);
        replaceItems(entity, dto.getItems());

        return returnRepo.save(entity);
    }

    @Override
    @Transactional(readOnly = true)
    public MaterialPurchaseReturn get(Long id) {
        return returnRepo.findById(id)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND,
                        "Material Purchase Return not found"));
    }

    @Override
    @Transactional(readOnly = true)
    public List<MaterialPurchaseReturnResponseDTO> getAll() {
        return returnRepo.findAllWithItems().stream()
                .map(this::toResponseDTO)
                .collect(Collectors.toList());
    }

    @Override
    public MaterialPurchaseReturn update(Long id, MaterialPurchaseReturnRequestDTO dto) {
        validateHeader(dto);

        MaterialPurchaseReturn existing = returnRepo.findById(id)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND,
                        "Material Purchase Return not found"));

        Party party = partyRepo.findById(dto.getPartyId())
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.BAD_REQUEST, "Party not found"));

        Party receivedParty = partyRepo.findById(dto.getReceivedPartyId())
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.BAD_REQUEST,
                        "Received Party not found"));

        existing.setDate(dto.getDate());
        existing.setChallanNo(dto.getChallanNo());
        existing.setParty(party);
        existing.setReceivedParty(receivedParty);

        existing.getItems().clear();
        replaceItems(existing, dto.getItems());

        return returnRepo.save(existing);
    }

    @Override
    public void delete(Long id) {
        MaterialPurchaseReturn existing = returnRepo.findById(id)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND,
                        "Material Purchase Return not found"));
        returnRepo.delete(existing);
    }

    @Override
    @Transactional(readOnly = true)
    public MaterialPurchaseReturnResponseDTO toResponseDTO(MaterialPurchaseReturn entity) {
        MaterialPurchaseReturnResponseDTO dto = new MaterialPurchaseReturnResponseDTO();
        dto.setId(entity.getId());
        dto.setDate(entity.getDate());
        dto.setChallanNo(entity.getChallanNo());

        if (entity.getParty() != null) {
            dto.setPartyId(entity.getParty().getId());
            dto.setPartyName(entity.getParty().getPartyName());
        }

        if (entity.getReceivedParty() != null) {
            dto.setReceivedPartyId(entity.getReceivedParty().getId());
            dto.setReceivedPartyName(entity.getReceivedParty().getPartyName());
        }

        dto.setItems(entity.getItems().stream().map(this::toItemDTO).collect(Collectors.toList()));
        return dto;
    }

    @Override
    @Transactional(readOnly = true)
    public List<MaterialPurchaseReturnItemDTO> getTemplateByParty(Long partyId) {
        List<PurchaseOrderItem> orderItems =
                purchaseOrderItemRepository.findItemsByPartyId(partyId);

        List<MaterialPurchaseReturnItemDTO> result = new ArrayList<>();
        for (PurchaseOrderItem orderItem : orderItems) {
            result.add(mapPurchaseOrderItem(orderItem));
        }
        return result;
    }

    private void validateHeader(MaterialPurchaseReturnRequestDTO dto) {
        if (dto == null || dto.getDate() == null) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Date is required");
        }
        if (dto.getPartyId() == null) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Party Name is required");
        }
        if (dto.getReceivedPartyId() == null) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Received Party is required");
        }
        if (dto.getItems() == null || dto.getItems().isEmpty()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "At least one return item is required");
        }
    }

    private void replaceItems(MaterialPurchaseReturn parent, List<MaterialPurchaseReturnItemDTO> itemDTOs) {
        if (itemDTOs == null) return;
        for (MaterialPurchaseReturnItemDTO dto : itemDTOs) {
            parent.getItems().add(toEntityItem(parent, dto));
        }
    }

    private MaterialPurchaseReturnItemDTO mapPurchaseOrderItem(PurchaseOrderItem source) {
        MaterialPurchaseReturnItemDTO dto = new MaterialPurchaseReturnItemDTO();

        Object materialObject = invoke(source, "getItem");
        if (materialObject instanceof Material) {
            Material material = (Material) materialObject;
            dto.setMaterialId(material.getId());
            dto.setMaterialName(material.getMaterialName());
            dto.setItemName(material.getMaterialName());
            dto.setUnit(material.getMaterialUnit());
            Object group = invoke(material, "getMaterialGroup");
            dto.setMaterialGroupId(asLong(invoke(group, "getId")));
            dto.setMaterialGroupName(firstNonBlank(
                    asString(invoke(group, "getGroupName")),
                    asString(invoke(group, "getName"))));
        }

        Object fabrication = invoke(source, "getFabrication");
        dto.setFabricationSerialNo(firstNonBlank(
                asString(invoke(source, "getFabricationSerialNo")),
                asString(invoke(fabrication, "getSerialNo"))));
        dto.setFabricationName(firstNonBlank(
                asString(invoke(source, "getFabricationName")),
                asString(invoke(fabrication, "getFabricName"))));
        dto.setFabricName(dto.getFabricationName());

        Shade shade = source.getShade();
        if (shade != null) {
            dto.setShadeCode(shade.getShadeCode());
            dto.setShadeName(shade.getShadeName());
        }

        dto.setOrderNo(source.getPurchaseOrder() != null
                ? source.getPurchaseOrder().getOrderNo() : "");
        dto.setReceivedRolls(source.getRoll());
        dto.setReceivedWeight(0.0);
        dto.setQuantity(source.getQuantity() != null
                ? source.getQuantity().doubleValue() : 0.0);
        dto.setRate(source.getRate());
        dto.setAmount(source.getAmount());
        return dto;
    }

    private MaterialPurchaseReturnItemDTO toItemDTO(MaterialPurchaseReturnItem item) {
        MaterialPurchaseReturnItemDTO dto = new MaterialPurchaseReturnItemDTO();
        dto.setOrderNo(item.getOrderNo());
        dto.setMaterialGroupName(item.getMaterialGroupName());
        dto.setFabricationSerialNo(item.getFabricationSerialNo());
        dto.setFabricationName(item.getFabricationName());
        dto.setFabricName(item.getFabricationName());
        dto.setReceivedRolls(item.getReceivedRolls());
        dto.setReceivedWeight(item.getReceivedWeight());
        dto.setReturnRolls(item.getReturnRolls());
        dto.setQuantity(item.getQuantity() == null ? 0.0 : item.getQuantity().doubleValue());
        dto.setReturnWeight(item.getReturnWeight());
        dto.setUnit(item.getUnit());
        dto.setRate(item.getRate());
        dto.setAmount(item.getAmount());

        if (item.getMaterial() != null) {
            dto.setMaterialId(item.getMaterial().getId());
            dto.setMaterialName(item.getMaterial().getMaterialName());
            dto.setItemName(item.getMaterial().getMaterialName());
            Object group = invoke(item.getMaterial(), "getMaterialGroup");
            if (dto.getMaterialGroupName() == null || dto.getMaterialGroupName().isBlank()) {
                dto.setMaterialGroupName(firstNonBlank(
                        asString(invoke(group, "getGroupName")),
                        asString(invoke(group, "getName"))));
            }
            dto.setMaterialGroupId(asLong(invoke(group, "getId")));
        } else {
            dto.setItemName(item.getFabricationName());
        }

        if (item.getShade() != null) {
            dto.setShadeCode(item.getShade().getShadeCode());
            dto.setShadeName(item.getShade().getShadeName());
        }
        return dto;
    }

    private MaterialPurchaseReturnItem toEntityItem(
            MaterialPurchaseReturn parent,
            MaterialPurchaseReturnItemDTO dto) {

        Material material = null;
        if (dto.getMaterialId() != null) {
            material = materialRepo.findById(dto.getMaterialId())
                    .orElseThrow(() -> new ResponseStatusException(
                            HttpStatus.BAD_REQUEST, "Material not found: " + dto.getMaterialId()));
        }

        Shade shade = null;
        if (dto.getShadeCode() != null && !dto.getShadeCode().isBlank()) {
            shade = shadeRepo.findById(dto.getShadeCode()).orElse(null);
        }

        if (material == null &&
                (firstNonBlank(dto.getFabricationName(), dto.getFabricName()) == null
                        || firstNonBlank(dto.getFabricationName(), dto.getFabricName()).isBlank()) &&
                (dto.getFabricationSerialNo() == null || dto.getFabricationSerialNo().isBlank())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                    "Return item must have a Material Item or Fabric Name");
        }

        MaterialPurchaseReturnItem item = new MaterialPurchaseReturnItem();
        item.setMaterialPurchaseReturn(parent);
        item.setMaterial(material);
        item.setShade(shade);
        item.setMaterialGroupName(dto.getMaterialGroupName());
        item.setFabricationSerialNo(dto.getFabricationSerialNo());
        item.setFabricationName(firstNonBlank(dto.getFabricationName(), dto.getFabricName()));
        item.setReceivedRolls(dto.getReceivedRolls());
        item.setReceivedWeight(dto.getReceivedWeight());
        item.setReturnRolls(dto.getReturnRolls());
        item.setQuantity(dto.getQuantity() == null ? 0 : dto.getQuantity().intValue());
        item.setReturnWeight(dto.getReturnWeight() == null ? 0.0 : dto.getReturnWeight());
        item.setUnit(dto.getUnit() != null ? dto.getUnit()
                : (material != null ? material.getMaterialUnit() : ""));
        item.setRate(dto.getRate() == null ? 0.0 : dto.getRate());
        item.setAmount(dto.getAmount() == null ? 0.0 : dto.getAmount());
        item.setOrderNo(dto.getOrderNo());
        return item;
    }

    private Object invoke(Object target, String getter) {
        if (target == null) return null;
        try {
            return target.getClass().getMethod(getter).invoke(target);
        } catch (ReflectiveOperationException ex) {
            return null;
        }
    }

    private String asString(Object value) {
        return value == null ? null : value.toString();
    }

    private Long asLong(Object value) {
        if (value == null) return null;
        try { return Long.valueOf(value.toString()); }
        catch (NumberFormatException ex) { return null; }
    }

    private String firstNonBlank(String first, String second) {
        return first != null && !first.isBlank() ? first : second;
    }
}
