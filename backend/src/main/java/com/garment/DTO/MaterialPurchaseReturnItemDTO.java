package com.garment.DTO;

import lombok.Data;

@Data
public class MaterialPurchaseReturnItemDTO {
    private Long materialId;
    private String materialName;
    private String itemName;

    private Long materialGroupId;
    private String materialGroupName;

    private String fabricationSerialNo;
    private String fabricationName;
    // Frontend column/property name; kept as an alias for JSON compatibility.
    private String fabricName;

    private String shadeCode;
    private String shadeName;

    private String receivedRolls;
    private Double receivedWeight;

    private String returnRolls;
    private Double returnWeight;
    private Double quantity;

    private String unit;
    private Double rate;
    private Double amount;

    private String orderNo;
}
