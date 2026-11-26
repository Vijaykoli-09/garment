package com.garment.DTO;

import java.util.List;
import lombok.Data;

@Data
public class DyeingOutwardLotCheckDTO {
    private List<LotFabric> lots;

    @Data
    public static class LotFabric {
        private String lotNo;
        private String fabricName;
    }
}
