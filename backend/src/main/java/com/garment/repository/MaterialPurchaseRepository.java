package com.garment.repository;

import java.util.List;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import com.garment.model.MaterialPurchaseEntry;

public interface MaterialPurchaseRepository
        extends JpaRepository<MaterialPurchaseEntry, Long> {

    /*
     * Paginated Purchase Entry list.
     * Keeps the existing search fields and latest-entry-first sorting.
     */
    @Query(
            value = """
            SELECT
                e.id AS "id",
                e.challan_no AS "challanNo",
                CAST(e.date AS text) AS "date",
                p.party_name AS "partyName",
                COALESCE(summary.material_names, '') AS "materialNames",
                COALESCE(summary.fabrication_names, '') AS "fabricationNames",
                COALESCE(summary.total_quantity, 0) AS "totalQuantity",
                COALESCE(summary.total_amount, 0) AS "totalAmount"
            FROM purchase_entries e
            LEFT JOIN party p ON p.id = e.party_id
            LEFT JOIN LATERAL (
                SELECT
                    STRING_AGG(
                        COALESCE(i.material_name, '-'),
                        ', ' ORDER BY i.id
                    ) AS material_names,
                    STRING_AGG(DISTINCT f.fabric_name, ', ') AS fabrication_names,
                    SUM(i.wt_per_box) AS total_quantity,
                    SUM(i.amount) AS total_amount
                FROM purchase_entry_items i
                LEFT JOIN fabrication f
                    ON f.serial_no = i.fabrication_serial_no
                WHERE i.entry_id = e.id
            ) summary ON TRUE
            WHERE
                LOWER(COALESCE(e.challan_no, '')) LIKE :q
                OR LOWER(COALESCE(p.party_name, '')) LIKE :q
                OR LOWER(COALESCE(CAST(e.date AS text), '')) LIKE :q
                OR EXISTS (
                    SELECT 1
                    FROM purchase_entry_items search_item
                    JOIN fabrication search_fabrication
                        ON search_fabrication.serial_no =
                           search_item.fabrication_serial_no
                    WHERE search_item.entry_id = e.id
                      AND LOWER(
                          COALESCE(search_fabrication.fabric_name, '')
                      ) LIKE :q
                )
            ORDER BY e.date DESC, e.id DESC
            """,
            countQuery = """
            SELECT COUNT(*)
            FROM purchase_entries e
            LEFT JOIN party p ON p.id = e.party_id
            WHERE
                LOWER(COALESCE(e.challan_no, '')) LIKE :q
                OR LOWER(COALESCE(p.party_name, '')) LIKE :q
                OR LOWER(COALESCE(CAST(e.date AS text), '')) LIKE :q
                OR EXISTS (
                    SELECT 1
                    FROM purchase_entry_items search_item
                    JOIN fabrication search_fabrication
                        ON search_fabrication.serial_no =
                           search_item.fabrication_serial_no
                    WHERE search_item.entry_id = e.id
                      AND LOWER(
                          COALESCE(search_fabrication.fabric_name, '')
                      ) LIKE :q
                )
            """,
            nativeQuery = true
    )
    Page<MaterialPurchaseEntryListProjection> searchPaged(
            @Param("q") String query,
            Pageable pageable
    );

    /*
     * Fetch a party's saved Purchase Entries and their items.
     * Fetching the required relations here avoids lazy-loading each item
     * separately while building the return-item template.
     */
    @Query("""
        SELECT DISTINCT e
        FROM MaterialPurchaseEntry e
        LEFT JOIN FETCH e.party
        LEFT JOIN FETCH e.items i
        LEFT JOIN FETCH i.material
        WHERE e.party.id = :partyId
        ORDER BY e.date DESC, e.id DESC
        """)
    List<MaterialPurchaseEntry> findEntriesWithItemsByPartyId(
            @Param("partyId") Long partyId
    );

    interface MaterialPurchaseEntryListProjection {
        Long getId();

        String getChallanNo();

        String getDate();

        String getPartyName();

        String getMaterialNames();

        String getFabricationNames();

        java.math.BigDecimal getTotalQuantity();

        java.math.BigDecimal getTotalAmount();
    }
}
