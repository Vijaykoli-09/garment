package com.garment.repository;

import java.time.LocalDate;
import java.util.List;

import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.Repository;
import org.springframework.data.repository.query.Param;

import com.garment.model.MaterialPurchaseOrderItem;

public interface MaterialPurchasePendingRepository
        extends Repository<MaterialPurchaseOrderItem, Long> {

    /** Material dropdown: Material maps to table material and column material_name. */
    @Query(value = """
            SELECT m.id, m.material_name
            FROM material m
            ORDER BY m.material_name
            """, nativeQuery = true)
    List<Object[]> listMaterials();

    /** Pending purchase orders for the selected parties. */
    @Query(value = """
            SELECT
                poi.id AS row_id,
                po.order_no AS order_no,
                po.order_date AS order_date,
                p.party_name AS party_name,
                m.material_name AS item_name,
                COALESCE(poi.quantity, 0) AS order_received,
                COALESCE(received.delivered_qty, 0) AS order_delivered,
                (COALESCE(poi.quantity, 0) - COALESCE(received.delivered_qty, 0)) AS order_pending
            FROM material_purchase_order po
            JOIN party p ON p.id = po.party_id
            JOIN material_purchase_order_item poi ON poi.purchase_order_id = po.id
            JOIN material m ON m.id = poi.material_id
            LEFT JOIN LATERAL (
                SELECT COALESCE(SUM(COALESCE(pei.wt_per_box, 0)), 0) AS delivered_qty
                FROM purchase_entry_items pei
                JOIN purchase_entries pe ON pe.id = pei.entry_id
                WHERE pe.party_id = po.party_id
                  AND pe.date <= :asOnDate
                  AND pei.order_no = po.order_no
                  AND pei.material_id = poi.material_id
            ) received ON TRUE
            WHERE po.order_date <= :asOnDate
              AND po.party_id IN (:partyIds)
            GROUP BY poi.id, po.order_no, po.order_date, p.party_name,
                     m.material_name, poi.quantity, received.delivered_qty
            HAVING (COALESCE(poi.quantity, 0) - COALESCE(received.delivered_qty, 0)) > 0
            ORDER BY po.order_date, po.order_no, poi.id
            """, nativeQuery = true)
    List<Object[]> pendingAllItems(
            @Param("asOnDate") LocalDate asOnDate,
            @Param("partyIds") List<Long> partyIds
    );

    /** Pending purchase orders filtered by selected material IDs. */
    @Query(value = """
            SELECT
                poi.id AS row_id,
                po.order_no AS order_no,
                po.order_date AS order_date,
                p.party_name AS party_name,
                m.material_name AS item_name,
                COALESCE(poi.quantity, 0) AS order_received,
                COALESCE(received.delivered_qty, 0) AS order_delivered,
                (COALESCE(poi.quantity, 0) - COALESCE(received.delivered_qty, 0)) AS order_pending
            FROM material_purchase_order po
            JOIN party p ON p.id = po.party_id
            JOIN material_purchase_order_item poi ON poi.purchase_order_id = po.id
            JOIN material m ON m.id = poi.material_id
            LEFT JOIN LATERAL (
                SELECT COALESCE(SUM(COALESCE(pei.wt_per_box, 0)), 0) AS delivered_qty
                FROM purchase_entry_items pei
                JOIN purchase_entries pe ON pe.id = pei.entry_id
                WHERE pe.party_id = po.party_id
                  AND pe.date <= :asOnDate
                  AND pei.order_no = po.order_no
                  AND pei.material_id = poi.material_id
            ) received ON TRUE
            WHERE po.order_date <= :asOnDate
              AND po.party_id IN (:partyIds)
              AND poi.material_id IN (:itemIds)
            GROUP BY poi.id, po.order_no, po.order_date, p.party_name,
                     m.material_name, poi.quantity, received.delivered_qty
            HAVING (COALESCE(poi.quantity, 0) - COALESCE(received.delivered_qty, 0)) > 0
            ORDER BY po.order_date, po.order_no, poi.id
            """, nativeQuery = true)
    List<Object[]> pendingWithItems(
            @Param("asOnDate") LocalDate asOnDate,
            @Param("partyIds") List<Long> partyIds,
            @Param("itemIds") List<Long> itemIds
    );
}
