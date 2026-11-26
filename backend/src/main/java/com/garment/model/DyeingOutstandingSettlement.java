package com.garment.model;

import jakarta.persistence.*;
import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.math.BigDecimal;
import java.time.LocalDateTime;

@Entity
@Table(name = "dyeing_outstanding_settlement")
@Data
@NoArgsConstructor
@AllArgsConstructor
public class DyeingOutstandingSettlement {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "party_name", nullable = false, length = 255)
    private String partyName;

    @Column(name = "lot_no", nullable = false, length = 255)
    private String lotNo;

    @Column(name = "item_name", nullable = false, length = 500)
    private String itemName;

    @Column(name = "outward_weight", precision = 19, scale = 3)
    private BigDecimal outwardWeight;

    @Column(name = "received_weight", precision = 19, scale = 3)
    private BigDecimal receivedWeight;

    @Column(name = "settled_weight", nullable = false, precision = 19, scale = 3)
    private BigDecimal settledWeight;

    @Column(name = "settled_at", nullable = false)
    private LocalDateTime settledAt;
}
