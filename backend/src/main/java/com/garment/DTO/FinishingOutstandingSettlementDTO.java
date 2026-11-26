package com.garment.DTO;

import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;
import java.time.LocalDateTime;

@Data
@NoArgsConstructor
@AllArgsConstructor
public class FinishingOutstandingSettlementDTO {
    private Long id;
    private String partyName;
    private String lotNo;
    private String itemName;
    private String outwardWeight;
    private String receivedWeight;
    private String settledWeight;
    private LocalDateTime settledAt;
}
