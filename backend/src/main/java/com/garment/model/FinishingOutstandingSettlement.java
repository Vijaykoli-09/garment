package com.garment.model;

import jakarta.persistence.*;
import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;
import java.time.LocalDateTime;

@Entity
@Table(name = "finishing_outstanding_settlement")
@Data
@NoArgsConstructor
@AllArgsConstructor
public class FinishingOutstandingSettlement {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "party_name", nullable = false)
    private String partyName;

    @Column(name = "lot_no", nullable = false)
    private String lotNo;

    @Column(name = "item_name", nullable = false)
    private String itemName;

    @Column(name = "outward_weight", nullable = false)
    private String outwardWeight;

    @Column(name = "received_weight", nullable = false)
    private String receivedWeight;

    @Column(name = "settled_weight", nullable = false)
    private String settledWeight;

    @Column(name = "settled_at", nullable = false)
    private LocalDateTime settledAt;
}
