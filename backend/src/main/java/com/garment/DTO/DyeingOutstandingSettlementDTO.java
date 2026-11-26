package com.garment.DTO;

import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.math.BigDecimal;
import java.time.LocalDateTime;

@Data
@NoArgsConstructor
@AllArgsConstructor
public class DyeingOutstandingSettlementDTO {
    private Long id;
    private String partyName;
    private String lotNo;
    private String itemName;
    private BigDecimal outwardWeight;
    private BigDecimal receivedWeight;
    private BigDecimal settledWeight;
    private LocalDateTime settledAt;
}
