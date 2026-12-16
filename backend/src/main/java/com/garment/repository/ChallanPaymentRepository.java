package com.garment.repository;

import com.garment.entity.ChallanPayment;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import jakarta.persistence.LockModeType;
import java.util.List;
import java.util.Optional;

public interface ChallanPaymentRepository extends JpaRepository<ChallanPayment, Long> {
    List<ChallanPayment> findByPartyNameIgnoreCase(String partyName);
    List<ChallanPayment> findByChallanIdAndStatus(Long challanId, String status);

    // Row lock, so one payment can never create two receipts.
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    Optional<ChallanPayment> findByRazorpayOrderId(String razorpayOrderId);
}