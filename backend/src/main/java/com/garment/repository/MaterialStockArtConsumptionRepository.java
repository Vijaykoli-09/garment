package com.garment.repository;

import java.time.LocalDate;
import java.util.List;

import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

/**
 * Read-only aggregate for Art Creation accessory consumption.
 *
 * Art accessory detail qty is treated as per-produced-piece quantity.
 * It is multiplied by actual Production Receipt row pcs for the same Art No
 * and process, and grouped by material id.
 */
@Repository
public interface MaterialStockArtConsumptionRepository
        extends org.springframework.data.repository.Repository<com.garment.model.Art, String> {

    interface ArtConsumptionRow {
        Long getMaterialId();
        Double getConsumedQty();
    }

    @Query(value = """
        SELECT aa.material_id AS "materialId",
               SUM(
                   COALESCE(
                       NULLIF(regexp_replace(trim(aad.qty), '[^0-9.\\-]', '', 'g'), '')::numeric,
                       0
                   ) *
                   COALESCE(
                       NULLIF(regexp_replace(trim(prr.pcs), '[^0-9.\\-]', '', 'g'), '')::numeric,
                       0
                   )
               )::double precision AS "consumedQty"
        FROM production_receipt pr
        JOIN production_receipt_row prr ON prr.receipt_id = pr.id
        JOIN arts a ON lower(trim(a.art_no)) = lower(trim(prr.art_no))
        JOIN art_accessories aa ON aa.art_serial_number = a.serial_number
        JOIN art_accessory_details aad
          ON aad.art_serial_number = a.serial_number
         AND lower(trim(aad.accessory_name)) = lower(trim(aa.material_name))
         AND lower(trim(aad.process_name)) = lower(trim(pr.process_name))
        WHERE pr.deleted = false
          AND pr.dated <= :toDate
          AND (CAST(:fromDate AS date) IS NULL OR pr.dated >= CAST(:fromDate AS date))
          AND aa.material_id IN (:itemIds)
        GROUP BY aa.material_id
        """, nativeQuery = true)
    List<ArtConsumptionRow> getArtConsumption(
            @Param("itemIds") List<Long> itemIds,
            @Param("fromDate") LocalDate fromDate,
            @Param("toDate") LocalDate toDate);
}
