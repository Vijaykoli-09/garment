package com.garment.entity;

import jakarta.persistence.*;
import java.math.BigDecimal;
import java.time.LocalDateTime;

@Entity
@Table(name = "challan_payments")
public class ChallanPayment {
    @Id @GeneratedValue(strategy = GenerationType.IDENTITY)
    public Long id;
    public Long challanId;
    public String challanNo;
    public String partyName;
    public BigDecimal amount;
    public String method;     // UPI, BANK_TRANSFER, CHEQUE
    public String reference;  // UTR / cheque number
    public String status;     // CREATED, CONFIRMED
    public String razorpayOrderId;
    public String razorpayPaymentId;
    public LocalDateTime createdAt;
}