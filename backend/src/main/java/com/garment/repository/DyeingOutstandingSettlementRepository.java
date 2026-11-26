package com.garment.repository;

import com.garment.model.DyeingOutstandingSettlement;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;

@Repository
public interface DyeingOutstandingSettlementRepository
        extends JpaRepository<DyeingOutstandingSettlement, Long> {

    List<DyeingOutstandingSettlement> findAllByOrderBySettledAtDesc();
}
