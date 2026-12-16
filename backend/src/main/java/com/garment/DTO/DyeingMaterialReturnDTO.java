package com.garment.DTO;

import java.util.List;

public class DyeingMaterialReturnDTO {
    public String docType;
    public String challanNo;
    public String dated; // expecting yyyy-MM-dd from frontend
    public String partyName;
    public Long partyId;
    public String receivedPartyName;
    public Long receivedPartyId;
    public Long inwardId;
    public String vehicleNo;
    public String through;
    public String narration;
    public Integer totalRolls;
    public Double totalWeight;
    public Double totalWastage;
    public List<DyeingMaterialReturnRowDTO> rows;
}

