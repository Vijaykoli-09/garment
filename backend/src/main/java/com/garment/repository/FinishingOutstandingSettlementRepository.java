package com.garment.repository;

import com.garment.model.FinishingOutstandingSettlement;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;
import java.util.List;

@Repository
public interface FinishingOutstandingSettlementRepository
        extends JpaRepository<FinishingOutstandingSettlement, Long> {
    List<FinishingOutstandingSettlement> findAllByOrderBySettledAtDesc();
}
