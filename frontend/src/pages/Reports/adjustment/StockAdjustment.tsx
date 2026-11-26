"use client";

import React, { useEffect, useMemo, useState } from "react";
import Dashboard from "../../Dashboard";
import Swal from "sweetalert2";
import api from "../../../api/axiosInstance";
import axios from "axios";

/* ---------------- helpers ---------------- */
const todayStr = () => {
  const d = new Date();
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
};

const toNum = (v: any) => {
  const n = typeof v === "string" ? parseFloat(v) : typeof v === "number" ? v : 0;
  return Number.isFinite(n) ? n : 0;
};

/* ---------------- types (art) ---------------- */
interface ArtListView {
  serialNumber: string;
  artGroup: string;
  artName: string;
  artNo: string;
  saleRate: string;
  styleName: string;
  season: string;
  brandName: string;
}
interface ShadeFromCreation {
  shadeCode: string;
  shadeName: string;
  colorFamily: string;
}
interface SizeFromCreation {
  serialNo: string;
  sizeName: string;
  orderNo: string;
}
interface SizeDetail {
  id: number;
  serialNo: string;
  sizeName: string;
  orderNo: string;
  box?: string;
  pcs?: string;
  rate?: string;
}
interface ArtDetailView {
  serialNumber: string;
  artGroup: string;
  artName: string;
  artNo: string;
  saleRate: string;
  sizes: SizeDetail[];
  sizeDetails?: SizeDetail[];
}
interface ArtAdjRow {
  id: number;
  adjDate?: string;
  adj_date?: string;
  artNo?: string;
  art_no?: string;
  shadeName?: string;
  shade_name?: string;
  sizeName?: string;
  size_name?: string;
  pcsDelta?: number;
  pcs_delta?: number;
  perBox?: number | null;
  per_box?: number | null;
  rate?: number | null;
  remarks?: string | null;
}

const getArtTransferDetails = (row: ArtAdjRow, allRows: ArtAdjRow[]) => {
  const remarks = String(row.remarks || "");
  const ref = remarks.match(/\[(ARTRF-[^\]]+)\]/i)?.[1] || "";
  const currentArt = String(row.artNo || row.art_no || "-");
  const isOut = /\bOUT\s*->/i.test(remarks);
  const isIn = /\bIN\b/i.test(remarks);

  if (!ref || (!isOut && !isIn)) {
    return { fromArt: "-", toArt: "-", transferRef: "-", transferType: "Adjustment" };
  }

  if (isOut) {
    const target = remarks.match(/\bOUT\s*->\s*([^.;]+)/i)?.[1]?.trim() || "-";
    return { fromArt: currentArt, toArt: target, transferRef: ref, transferType: "OUT" };
  }

  const matchingOut = allRows.find((candidate) => {
    const candidateRemarks = String(candidate.remarks || "");
    const candidateRef = candidateRemarks.match(/\[(ARTRF-[^\]]+)\]/i)?.[1] || "";
    return candidateRef === ref && /\bOUT\s*->/i.test(candidateRemarks);
  });
  const sourceArt = matchingOut
    ? String(matchingOut.artNo || matchingOut.art_no || "-")
    : "Source not found";
  return { fromArt: sourceArt, toArt: currentArt, transferRef: ref, transferType: "IN" };
};
type ArtStockInfo = { pcs: number; perBox: number; rate: number };

/* ---------------- types (material) ---------------- */
interface MaterialGroup {
  id: number;
  materialGroup: string;
}

// backend entity /materials may return materialGroup object
type MaterialApiRow = {
  id: number;
  materialName: string;
  materialUnit?: string | null;
  materialGroupId?: number | null;
  materialGroup?: { id: number; materialGroup?: string } | null;
};

interface MaterialItem {
  id: number;
  materialGroupId: number;
  materialName: string;
  materialUnit: string; // <-- your field
}

interface StockReportRow {
  id: number;
  groupName: string;
  itemName: string;
  shadeName: string;
  openingStock: number;
  purchase: number;
  consumed: number;
  balance: number;
}
interface MatAdjRow {
  id: number;
  adjDate?: string;
  adj_date?: string;
  materialGroupId?: number;
  material_group_id?: number;
  materialId?: number;
  material_id?: number;
  shadeName?: string | null;
  shade_name?: string | null;
  qtyDelta?: number;
  qty_delta?: number;
  remarks?: string | null;
}

type Tab = "ART" | "MATERIAL";

/* ---------- pure helper ---------- */
const getMaterialUnit = (materials: MaterialItem[], itemIdStr: string) => {
  const id = Number(itemIdStr);
  if (!Number.isFinite(id) || id <= 0) return "";
  const it = materials.find((x) => x.id === id);
  return (it?.materialUnit || "").trim();
};

/* ---------------- component ---------------- */
const StockAdjustment: React.FC = () => {
  const [tab, setTab] = useState<Tab>("ART");
  const [loading, setLoading] = useState(false);
  const [showArtList, setShowArtList] = useState(false);
  const [showMaterialList, setShowMaterialList] = useState(false);
  const [artAdjustments, setArtAdjustments] = useState<ArtAdjRow[]>([]);
  const [materialAdjustments, setMaterialAdjustments] = useState<MatAdjRow[]>([]);
  const [listLoading, setListLoading] = useState(false);
  const [artListPage, setArtListPage] = useState(1);
  const [materialListPage, setMaterialListPage] = useState(1);
  const LIST_PAGE_SIZE = 10;

  const [arts, setArts] = useState<ArtListView[]>([]);
  const [shades, setShades] = useState<ShadeFromCreation[]>([]);
  const [sizes, setSizes] = useState<SizeFromCreation[]>([]);
  const [matGroups, setMatGroups] = useState<MaterialGroup[]>([]);
  const [materials, setMaterials] = useState<MaterialItem[]>([]);

  useEffect(() => {
    const boot = async () => {
      setLoading(true);
      try {
        const results = await Promise.allSettled([
          api.get("/arts"),
          api.get("/shade/list"),
          api.get("/sizes"),
          api.get("/material-groups"),
          api.get("/materials"),
        ]);

        const [a, sh, sz, mg, m] = results;

        setArts(a.status === "fulfilled" && Array.isArray(a.value.data) ? a.value.data : []);
        setShades(sh.status === "fulfilled" && Array.isArray(sh.value.data) ? sh.value.data : []);
        setSizes(sz.status === "fulfilled" && Array.isArray(sz.value.data) ? sz.value.data : []);
        setMatGroups(mg.status === "fulfilled" && Array.isArray(mg.value.data) ? mg.value.data : []);

        // ✅ normalize /materials -> MaterialItem (materialGroupId + materialUnit)
        if (m.status === "fulfilled" && Array.isArray(m.value.data)) {
          const raw: MaterialApiRow[] = m.value.data;
          const norm: MaterialItem[] = raw
            .map((r) => {
              const groupId =
                toNum(r.materialGroupId) ||
                toNum((r.materialGroup as any)?.id) ||
                0;

              return {
                id: toNum(r.id),
                materialGroupId: groupId,
                materialName: String(r.materialName || "").trim(),
                materialUnit: String(r.materialUnit || "").trim(),
              };
            })
            .filter((x) => x.id > 0 && x.materialGroupId > 0 && x.materialName);

          setMaterials(norm);
        } else {
          setMaterials([]);
        }

        const failed = results
          .map((r, i) => ({ r, i }))
          .filter((x) => x.r.status === "rejected");

        if (failed.length > 0) {
          const msgLines = failed.map((x) => {
            const err = (x.r as PromiseRejectedResult).reason;
            if (axios.isAxiosError(err)) {
              const url = `${err.config?.baseURL || ""}${err.config?.url || ""}`;
              return `API failed: ${url} (status: ${err.response?.status ?? "NO_RESPONSE"})`;
            }
            return `API failed: index ${x.i}`;
          });

          Swal.fire({
            icon: "warning",
            title: "Some data could not load",
            html: `<div style="text-align:left;font-size:13px;white-space:pre-line">${msgLines.join("\n")}</div>`,
          });
        }
      } catch (e) {
        console.error(e);
        Swal.fire("Error", "Failed to load master data.", "error");
      } finally {
        setLoading(false);
      }
    };

    boot();
  }, []);

  const artByNo = useMemo(() => {
    const map = new Map<string, ArtListView>();
    arts.forEach((x) => map.set((x.artNo || "").trim().toUpperCase(), x));
    return map;
  }, [arts]);

  const matsByGroup = useMemo(() => {
    const m: Record<number, MaterialItem[]> = {};
    materials.forEach((x) => {
      m[x.materialGroupId] = m[x.materialGroupId] || [];
      m[x.materialGroupId].push(x);
    });
    return m;
  }, [materials]);

  /* ======================= COMMON: ART STOCK CALC ======================= */
  const calcArtStockForParams = async (params: {
    artNoRaw: string;
    shadeNameX: string;
    sizeNameX: string;
    asOn: string;
  }): Promise<ArtStockInfo> => {
    const art = artByNo.get(params.artNoRaw.trim().toUpperCase());
    if (!art) return { pcs: 0, perBox: 0, rate: 0 };
    if (!params.shadeNameX || !params.sizeNameX) return { pcs: 0, perBox: 0, rate: 0 };

    let pcs = 0;
    let perBox = 0;
    let rate = 0;

    // 1) Opening from Art detail
    const det = await api.get<ArtDetailView>(`/arts/${art.serialNumber}`).then((r) => r.data);

    const sizeList: SizeDetail[] =
      Array.isArray(det.sizeDetails) && det.sizeDetails.length > 0
        ? (det.sizeDetails as any)
        : Array.isArray(det.sizes)
          ? det.sizes
          : [];

    const sz = sizeList.find((x) => (x.sizeName || "").trim() === params.sizeNameX.trim());
    if (sz) {
      const pb = toNum(sz.pcs);
      const box = toNum(sz.box);
      pcs += box * pb;
      if (pb > 0) perBox = pb;

      const rt = toNum(sz.rate || det.saleRate || 0);
      if (rt > 0) rate = rt;
    }

    // 2) Packing incoming
    const packingRes = await api.get<any[]>("/packing-challans");
    const packingList: any[] = Array.isArray(packingRes.data) ? packingRes.data : [];
    packingList.forEach((ch) => {
      const rows: any[] = Array.isArray(ch.rows) ? ch.rows : [];
      rows.forEach((r) => {
        const rArtNo = String(r.artNo || "").trim().toUpperCase();
        if (rArtNo !== art.artNo.trim().toUpperCase()) return;

        const sh = String(r.shadeName || r.shade || "").trim();
        if (sh !== params.shadeNameX) return;

        const details: any[] = Array.isArray(r.sizeDetails) ? r.sizeDetails : [];
        if (details.length > 0) {
          details.forEach((sd) => {
            const sName = String(sd.sizeName || sd.size || "").trim();
            if (sName !== params.sizeNameX.trim()) return;

            const p = toNum(sd.pcs) || toNum(sd.boxCount || 0) * toNum(sd.perBox || 0);
            pcs += p;

            const pb = toNum(sd.perBox);
            if (pb > 0) perBox = pb;

            const rt = toNum(sd.rate);
            if (rt > 0) rate = rt;
          });
        } else {
          const sName = String(r.sizeName || r.size || "").trim();
          if (sName !== params.sizeNameX.trim()) return;

          const p = toNum(r.pcs) || toNum(r.box || 0) * toNum(r.perBox || 0);
          pcs += p;

          const pb = toNum(r.perBox);
          if (pb > 0) perBox = pb;

          const rt = toNum(r.rate);
          if (rt > 0) rate = rt;
        }
      });
    });

    // 3) Dispatch outgoing
    const dispatchRes = await api.get<any[]>("/dispatch-challan");
    const dispatchList: any[] = Array.isArray(dispatchRes.data) ? dispatchRes.data : [];
    dispatchList.forEach((dc) => {
      const rows: any[] = Array.isArray(dc.rows) ? dc.rows : [];
      rows.forEach((r) => {
        const rArtNo = String(r.artNo || "").trim().toUpperCase();
        if (rArtNo !== art.artNo.trim().toUpperCase()) return;

        const sh = String(r.shade || r.shadeName || "").trim();
        if (sh !== params.shadeNameX) return;

        const sName = String(r.size || r.sizeName || "").trim();
        if (sName !== params.sizeNameX.trim()) return;

        const p = toNum(r.pcs) || toNum(r.box || 0) * toNum(r.pcsPerBox || 0);
        pcs -= p;

        const pb = toNum(r.pcsPerBox);
        if (pb > 0) perBox = pb;
      });
    });

    // 4) Adjustments
    const adjRes = await api.get<ArtAdjRow[]>("/art-stock-adjustments", {
      params: { toDate: params.asOn, limit: 10000 },
    });
    const adjs = Array.isArray(adjRes.data) ? adjRes.data : [];
    adjs.forEach((a) => {
      const aArtNo = String(a.art_no || a.artNo || "").trim().toUpperCase();
      if (aArtNo !== art.artNo.trim().toUpperCase()) return;

      const sh = String(a.shade_name || a.shadeName || "").trim();
      const sn = String(a.size_name || a.sizeName || "").trim();
      if (sh !== params.shadeNameX) return;
      if (sn !== params.sizeNameX.trim()) return;

      pcs += toNum(a.pcs_delta ?? a.pcsDelta);

      const pb = toNum(a.per_box ?? a.perBox);
      if (pb > 0) perBox = pb;

      const rt = toNum(a.rate);
      if (rt > 0) rate = rt;
    });

    return { pcs, perBox, rate };
  };

  const artStockText = (s: ArtStockInfo | null) => {
    if (!s) return "-";
    const box = s.perBox ? s.pcs / s.perBox : 0;
    return `Pcs: ${s.pcs.toFixed(2)}${s.perBox ? ` | Box: ${box.toFixed(2)} | PerBox: ${s.perBox}` : ""}${
      s.rate ? ` | Rate: ${s.rate}` : ""
    }`;
  };

  /* ======================= ART TAB (FROM -> TO) ======================= */
  const [asOnArt, setAsOnArt] = useState(todayStr());
  const [shadeCodeArt, setShadeCodeArt] = useState("");

  const shadeNameArt = useMemo(
    () => shades.find((s) => s.shadeCode === shadeCodeArt)?.shadeName || "",
    [shadeCodeArt, shades]
  );

  const [fromArt, setFromArt] = useState("");
  const [fromSizeSerialArt, setFromSizeSerialArt] = useState("");
  const fromSizeNameArt = useMemo(
    () => sizes.find((s) => s.serialNo === fromSizeSerialArt)?.sizeName || "",
    [fromSizeSerialArt, sizes]
  );

  const [toArt, setToArt] = useState("");
  const [toSizeSerialArt, setToSizeSerialArt] = useState("");
  const toSizeNameArt = useMemo(
    () => sizes.find((s) => s.serialNo === toSizeSerialArt)?.sizeName || "",
    [toSizeSerialArt, sizes]
  );

  const [qtyArt, setQtyArt] = useState("");
  const [remarksArt, setRemarksArt] = useState("");

  const [stkFromArt, setStkFromArt] = useState<ArtStockInfo | null>(null);
  const [stkToArt, setStkToArt] = useState<ArtStockInfo | null>(null);

  const checkArtStocks = async (): Promise<{ sFrom: ArtStockInfo; sTo: ArtStockInfo } | null> => {
    const aFrom = artByNo.get(fromArt.trim().toUpperCase());
    const aTo = artByNo.get(toArt.trim().toUpperCase());

    if (!shadeNameArt) {
      Swal.fire("Warning", "Select Shade first.", "warning");
      return null;
    }
    if (!aFrom) {
      Swal.fire("Warning", "Select FROM Art.", "warning");
      return null;
    }
    if (!aTo) {
      Swal.fire("Warning", "Select TO Art.", "warning");
      return null;
    }
    if (!fromSizeSerialArt) {
      Swal.fire("Warning", "Select FROM Size.", "warning");
      return null;
    }
    if (!toSizeSerialArt) {
      Swal.fire("Warning", "Select TO Size.", "warning");
      return null;
    }

    try {
      setLoading(true);
      const [sFrom, sTo] = await Promise.all([
        calcArtStockForParams({
          artNoRaw: aFrom.artNo,
          shadeNameX: shadeNameArt,
          sizeNameX: fromSizeNameArt,
          asOn: asOnArt,
        }),
        calcArtStockForParams({
          artNoRaw: aTo.artNo,
          shadeNameX: shadeNameArt,
          sizeNameX: toSizeNameArt,
          asOn: asOnArt,
        }),
      ]);

      setStkFromArt(sFrom);
      setStkToArt(sTo);
      return { sFrom, sTo };
    } catch (e) {
      console.error(e);
      Swal.fire("Error", "Failed to load art stock.", "error");
      return null;
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const t = setTimeout(() => {
      if (tab !== "ART") return;
      if (!shadeCodeArt) return;
      if (!fromArt || !toArt || !fromSizeSerialArt || !toSizeSerialArt) return;
      checkArtStocks();
    }, 450);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, asOnArt, shadeCodeArt, fromArt, toArt, fromSizeSerialArt, toSizeSerialArt]);

  const saveArtTransfer = async () => {
    const aFrom = artByNo.get(fromArt.trim().toUpperCase());
    const aTo = artByNo.get(toArt.trim().toUpperCase());

    if (!shadeNameArt) return Swal.fire("Warning", "Select Shade.", "warning");
    if (!aFrom) return Swal.fire("Warning", "Select FROM Art.", "warning");
    if (!aTo) return Swal.fire("Warning", "Select TO Art.", "warning");
    if (!fromSizeSerialArt) return Swal.fire("Warning", "Select FROM Size.", "warning");
    if (!toSizeSerialArt) return Swal.fire("Warning", "Select TO Size.", "warning");

    // Size adjustment removed => Art transfer requires same size
    if (fromSizeSerialArt !== toSizeSerialArt) {
      return Swal.fire("Warning", "FROM Size and TO Size must be same.", "warning");
    }

    const qty = toNum(qtyArt);
    if (qty <= 0) return Swal.fire("Warning", "Enter Qty (>0).", "warning");

    const stocks = await checkArtStocks();
    if (!stocks) return;

    const available = stocks.sFrom.pcs ?? 0;
    if (qty > available) {
      return Swal.fire("Warning", `FROM stock is ${available}. You entered ${qty}`, "warning");
    }

    const ref = `ARTRF-${Date.now()}`;
    const rem = (remarksArt || "").trim();

    const ok = await Swal.fire({
      icon: "question",
      title: "Confirm Art Transfer?",
      html: `<div style="text-align:left;font-size:13px">
        <div><b>FROM:</b> ${aFrom.artNo} | Size: ${fromSizeNameArt} | OUT: ${qty}</div>
        <div><b>TO:</b> ${aTo.artNo} | Size: ${toSizeNameArt} | IN: ${qty}</div>
        <div><b>Shade:</b> ${shadeNameArt}</div>
      </div>`,
      showCancelButton: true,
      confirmButtonText: "Save",
    });
    if (!ok.isConfirmed) return;

    try {
      setLoading(true);

      await Promise.all([
        api.post("/art-stock-adjustments", {
          adjDate: asOnArt,
          artSerial: aFrom.serialNumber,
          artGroup: aFrom.artGroup,
          artNo: aFrom.artNo,
          artName: aFrom.artName,
          shadeCode: shadeCodeArt,
          shadeName: shadeNameArt,
          sizeSerial: fromSizeSerialArt,
          sizeName: fromSizeNameArt,
          pcsDelta: -qty,
          remarks: `[${ref}] OUT -> ${aTo.artNo}. ${rem}`.trim(),
        }),
        api.post("/art-stock-adjustments", {
          adjDate: asOnArt,
          artSerial: aTo.serialNumber,
          artGroup: aTo.artGroup,
          artNo: aTo.artNo,
          artName: aTo.artName,
          shadeCode: shadeCodeArt,
          shadeName: shadeNameArt,
          sizeSerial: toSizeSerialArt,
          sizeName: toSizeNameArt,
          pcsDelta: qty,
          remarks: `[${ref}] IN. ${rem}`.trim(),
        }),
      ]);

      Swal.fire("Saved", "Art transfer saved successfully.", "success");
      setQtyArt("");
      setRemarksArt("");
      await checkArtStocks();
      if (showArtList) await loadArtAdjustmentList();
    } catch (e) {
      console.error(e);
      Swal.fire("Error", "Save failed. Check backend APIs.", "error");
    } finally {
      setLoading(false);
    }
  };

  /* ======================= MATERIAL TAB (FROM -> TO) + UNIT SHOW ======================= */
  const [asOnMat, setAsOnMat] = useState(todayStr());
  const [mShade, setMShade] = useState("");
  const [mRem, setMRem] = useState("");

  const [fromGroup, setFromGroup] = useState("");
  const [fromItem, setFromItem] = useState("");
  const [matQty, setMatQty] = useState("");

  const [toGroup, setToGroup] = useState("");
  const [toItem, setToItem] = useState("");

  const fromUnit = useMemo(() => getMaterialUnit(materials, fromItem), [materials, fromItem]);
  const toUnit = useMemo(() => getMaterialUnit(materials, toItem), [materials, toItem]);

  const [mbFrom, setMbFrom] = useState<number | null>(null);
  const [mbTo, setMbTo] = useState<number | null>(null);

  const calcOneMaterialBalance = async (groupId: number, itemId: number) => {
    const res = await api.post<StockReportRow[]>("/stock-report", {
      groupIds: [groupId],
      itemIds: [itemId],
      fromDate: null,
      toDate: null,
    });

    const rows = Array.isArray(res.data) ? res.data : [];
    let bal = 0;

    if (!mShade.trim()) {
      bal = rows.reduce((acc, r) => acc + toNum(r.balance), 0);
    } else {
      const sn = mShade.trim().toLowerCase();
      bal = rows
        .filter((r) => String(r.shadeName || "").trim().toLowerCase() === sn)
        .reduce((acc, r) => acc + toNum(r.balance), 0);
    }

    const adjRes = await api.get<MatAdjRow[]>("/material-stock-adjustments", {
      params: { toDate: asOnMat, limit: 10000 },
    });
    const adjs = Array.isArray(adjRes.data) ? adjRes.data : [];
    const sn = mShade.trim().toLowerCase();

    adjs.forEach((a) => {
      const ag = toNum(a.material_group_id ?? a.materialGroupId);
      const ai = toNum(a.material_id ?? a.materialId);
      if (ag !== groupId || ai !== itemId) return;

      if (mShade.trim()) {
        const ash = String(a.shade_name ?? a.shadeName ?? "").trim().toLowerCase();
        if (ash !== sn) return;
      }
      bal += toNum(a.qty_delta ?? a.qtyDelta);
    });

    return bal;
  };

  const checkMaterialStocks = async (): Promise<{ bFrom: number; bTo: number } | null> => {
    const Gf = toNum(fromGroup),
      If = toNum(fromItem);
    const Gt = toNum(toGroup),
      It = toNum(toItem);

    if (!Gf || !If) {
      Swal.fire("Warning", "Select FROM Group & Item.", "warning");
      return null;
    }
    if (!Gt || !It) {
      Swal.fire("Warning", "Select TO Group & Item.", "warning");
      return null;
    }

    try {
      setLoading(true);
      const [bFrom, bTo] = await Promise.all([calcOneMaterialBalance(Gf, If), calcOneMaterialBalance(Gt, It)]);
      setMbFrom(bFrom);
      setMbTo(bTo);
      return { bFrom, bTo };
    } catch (e) {
      console.error(e);
      Swal.fire("Error", "Failed to load material stock.", "error");
      return null;
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const t = setTimeout(() => {
      if (tab !== "MATERIAL") return;
      if (!fromGroup || !fromItem || !toGroup || !toItem) return;
      checkMaterialStocks();
    }, 450);

    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, asOnMat, mShade, fromGroup, fromItem, toGroup, toItem]);

  const saveMaterialTransfer = async () => {
    const Gf = toNum(fromGroup),
      If = toNum(fromItem);
    const Gt = toNum(toGroup),
      It = toNum(toItem);

    if (!Gf || !If) return Swal.fire("Warning", "Select FROM Group & Item.", "warning");
    if (!Gt || !It) return Swal.fire("Warning", "Select TO Group & Item.", "warning");

    const qty = toNum(matQty);
    if (qty <= 0) return Swal.fire("Warning", "Enter Qty (>0).", "warning");

    const stocks = await checkMaterialStocks();
    if (!stocks) return;

    if (qty > stocks.bFrom) {
      return Swal.fire("Warning", `FROM balance is ${stocks.bFrom}. You entered ${qty}`, "warning");
    }

    const ref = `MATTRF-${Date.now()}`;
    const rem = (mRem || "").trim();

    const ok = await Swal.fire({
      icon: "question",
      title: "Confirm Material Transfer?",
      html: `<div style="text-align:left;font-size:13px">
        <div><b>OUT:</b> ${qty}${fromUnit ? ` ${fromUnit}` : ""}</div>
        <div><b>IN:</b> ${qty}${toUnit ? ` ${toUnit}` : ""}</div>
        <div><b>Shade:</b> ${mShade || "-"}</div>
      </div>`,
      showCancelButton: true,
      confirmButtonText: "Save",
    });
    if (!ok.isConfirmed) return;

    try {
      setLoading(true);

      await Promise.all([
        api.post("/material-stock-adjustments", {
          adjDate: asOnMat,
          materialGroupId: Gf,
          materialId: If,
          shadeName: mShade.trim() || null,
          qtyDelta: -qty,
          remarks: `[${ref}] OUT -> ${It}. ${rem}`.trim(),
        }),
        api.post("/material-stock-adjustments", {
          adjDate: asOnMat,
          materialGroupId: Gt,
          materialId: It,
          shadeName: mShade.trim() || null,
          qtyDelta: qty,
          remarks: `[${ref}] IN. ${rem}`.trim(),
        }),
      ]);

      Swal.fire("Saved", "Material transfer saved.", "success");
      setMatQty("");
      setMRem("");
      await checkMaterialStocks();
      if (showMaterialList) await loadMaterialAdjustmentList();
    } catch (e) {
      console.error(e);
      Swal.fire("Error", "Save failed. Check backend APIs.", "error");
    } finally {
      setLoading(false);
    }
  };


  const escapeHtml = (value: unknown) =>
    String(value ?? "").replace(/[&<>"']/g, (ch) => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
    }[ch] || ch));

  const loadArtAdjustmentList = async () => {
    try {
      setListLoading(true);
      const res = await api.get<ArtAdjRow[]>("/art-stock-adjustments", {
        params: { toDate: asOnArt || todayStr(), limit: 10000 },
      });
      setArtAdjustments(Array.isArray(res.data) ? res.data : []);
    } catch (error) {
      console.error(error);
      Swal.fire("Error", "Failed to load art stock adjustment list.", "error");
    } finally {
      setListLoading(false);
    }
  };

  const loadMaterialAdjustmentList = async () => {
    try {
      setListLoading(true);
      const res = await api.get<MatAdjRow[]>("/material-stock-adjustments", {
        params: { toDate: asOnMat || todayStr(), limit: 10000 },
      });
      setMaterialAdjustments(Array.isArray(res.data) ? res.data : []);
    } catch (error) {
      console.error(error);
      Swal.fire("Error", "Failed to load material stock adjustment list.", "error");
    } finally {
      setListLoading(false);
    }
  };

  const editArtAdjustment = async (row: ArtAdjRow) => {
    const date = row.adjDate || row.adj_date || todayStr();
    const shade = row.shadeName || row.shade_name || "";
    const qty = toNum(row.pcsDelta ?? row.pcs_delta);
    const perBox = toNum(row.perBox ?? row.per_box);
    const rate = toNum(row.rate);
    const record = row as ArtAdjRow & Record<string, any>;

    const result = await Swal.fire({
      title: `Edit Art Adjustment #${row.id}`,
      html: `
        <div style="text-align:left">
          <label>Date</label><input id="edit-adj-date" type="date" class="swal2-input" value="${escapeHtml(date)}">
          <label>Shade</label><input id="edit-adj-shade" class="swal2-input" value="${escapeHtml(shade)}">
          <label>PCS Delta (+ / -)</label><input id="edit-adj-qty" type="number" step="0.001" class="swal2-input" value="${qty}">
          <label>Per Box</label><input id="edit-adj-perbox" type="number" step="0.001" class="swal2-input" value="${perBox}">
          <label>Rate</label><input id="edit-adj-rate" type="number" step="0.01" class="swal2-input" value="${rate}">
          <label>Remarks</label><textarea id="edit-adj-remarks" class="swal2-textarea">${escapeHtml(record.remarks || "")}</textarea>
        </div>`,
      focusConfirm: false,
      showCancelButton: true,
      confirmButtonText: "Update",
      preConfirm: () => {
        const value = (id: string) => (document.getElementById(id) as HTMLInputElement | HTMLTextAreaElement | null)?.value ?? "";
        const adjDate = value("edit-adj-date");
        const shadeName = value("edit-adj-shade").trim();
        const pcsDelta = Number(value("edit-adj-qty"));
        if (!adjDate || !shadeName || !Number.isFinite(pcsDelta)) {
          Swal.showValidationMessage("Date, shade and valid PCS delta are required.");
          return;
        }
        return {
          ...record,
          adjDate,
          shadeName,
          pcsDelta,
          perBox: value("edit-adj-perbox") === "" ? null : Number(value("edit-adj-perbox")),
          rate: value("edit-adj-rate") === "" ? null : Number(value("edit-adj-rate")),
          remarks: value("edit-adj-remarks").trim(),
        };
      },
    });
    if (!result.isConfirmed || !result.value) return;
    try {
      setLoading(true);
      await api.put(`/art-stock-adjustments/${row.id}`, result.value);
      await loadArtAdjustmentList();
      await checkArtStocks();
      Swal.fire("Updated", "Art stock adjustment updated successfully.", "success");
    } catch (error) {
      console.error(error);
      Swal.fire("Error", "Art adjustment update failed.", "error");
    } finally {
      setLoading(false);
    }
  };

  const deleteArtAdjustment = async (row: ArtAdjRow) => {
    const result = await Swal.fire({
      icon: "warning",
      title: `Delete Art Adjustment #${row.id}?`,
      text: "This record will be permanently deleted and stock will be recalculated.",
      showCancelButton: true,
      confirmButtonText: "Delete",
      confirmButtonColor: "#dc2626",
    });
    if (!result.isConfirmed) return;
    try {
      setLoading(true);
      await api.delete(`/art-stock-adjustments/${row.id}`);
      await loadArtAdjustmentList();
      await checkArtStocks();
      Swal.fire("Deleted", "Art stock adjustment deleted.", "success");
    } catch (error) {
      console.error(error);
      Swal.fire("Error", "Art adjustment delete failed.", "error");
    } finally {
      setLoading(false);
    }
  };

  const editMaterialAdjustment = async (row: MatAdjRow) => {
    const date = row.adjDate || row.adj_date || todayStr();
    const shade = row.shadeName ?? row.shade_name ?? "";
    const qty = toNum(row.qtyDelta ?? row.qty_delta);
    const groupId = toNum(row.materialGroupId ?? row.material_group_id);
    const itemId = toNum(row.materialId ?? row.material_id);
    const groupName = matGroups.find((g) => g.id === groupId)?.materialGroup || String(groupId);
    const itemName = materials.find((m) => m.id === itemId)?.materialName || String(itemId);

    const result = await Swal.fire({
      title: `Edit Material Adjustment #${row.id}`,
      html: `
        <div style="text-align:left">
          <p><b>Group:</b> ${escapeHtml(groupName)}</p>
          <p><b>Item:</b> ${escapeHtml(itemName)}</p>
          <label>Date</label><input id="edit-mat-date" type="date" class="swal2-input" value="${escapeHtml(date)}">
          <label>Shade</label><input id="edit-mat-shade" class="swal2-input" value="${escapeHtml(shade)}">
          <label>Quantity Delta (+ / -)</label><input id="edit-mat-qty" type="number" step="0.001" class="swal2-input" value="${qty}">
          <label>Remarks</label><textarea id="edit-mat-remarks" class="swal2-textarea">${escapeHtml(row.remarks || "")}</textarea>
        </div>`,
      focusConfirm: false,
      showCancelButton: true,
      confirmButtonText: "Update",
      preConfirm: () => {
        const value = (id: string) => (document.getElementById(id) as HTMLInputElement | HTMLTextAreaElement | null)?.value ?? "";
        const adjDate = value("edit-mat-date");
        const qtyDelta = Number(value("edit-mat-qty"));
        if (!adjDate || !Number.isFinite(qtyDelta)) {
          Swal.showValidationMessage("Date and valid quantity delta are required.");
          return;
        }
        return {
          adjDate,
          materialGroupId: groupId,
          materialId: itemId,
          shadeName: value("edit-mat-shade").trim() || null,
          qtyDelta,
          remarks: value("edit-mat-remarks").trim(),
        };
      },
    });
    if (!result.isConfirmed || !result.value) return;
    try {
      setLoading(true);
      await api.put(`/material-stock-adjustments/${row.id}`, result.value);
      await loadMaterialAdjustmentList();
      await checkMaterialStocks();
      Swal.fire("Updated", "Material stock adjustment updated successfully.", "success");
    } catch (error) {
      console.error(error);
      Swal.fire("Error", "Material adjustment update failed.", "error");
    } finally {
      setLoading(false);
    }
  };

  const deleteMaterialAdjustment = async (row: MatAdjRow) => {
    const result = await Swal.fire({
      icon: "warning",
      title: `Delete Material Adjustment #${row.id}?`,
      text: "This record will be permanently deleted and stock will be recalculated.",
      showCancelButton: true,
      confirmButtonText: "Delete",
      confirmButtonColor: "#dc2626",
    });
    if (!result.isConfirmed) return;
    try {
      setLoading(true);
      await api.delete(`/material-stock-adjustments/${row.id}`);
      await loadMaterialAdjustmentList();
      await checkMaterialStocks();
      Swal.fire("Deleted", "Material stock adjustment deleted.", "success");
    } catch (error) {
      console.error(error);
      Swal.fire("Error", "Material adjustment delete failed.", "error");
    } finally {
      setLoading(false);
    }
  };

  /* ------------------------------- UI ------------------------------- */
  return (
    <Dashboard>
      <div className="p-6 bg-gray-50 min-h-screen">
        <div className="bg-white rounded-2xl shadow-md p-5 w-full max-w-6xl mx-auto">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-xl font-semibold">Stock Transfer (From → To)</h2>

            <div className="flex gap-2">
              <button
                className={`px-4 py-2 rounded border text-sm ${
                  tab === "ART" ? "bg-blue-600 text-white" : "bg-white text-gray-700"
                }`}
                onClick={() => { setTab("ART"); setShowMaterialList(false); }}
              >
                Art
              </button>

              <button
                className={`px-4 py-2 rounded border text-sm ${
                  tab === "MATERIAL" ? "bg-blue-600 text-white" : "bg-white text-gray-700"
                }`}
                onClick={() => { setTab("MATERIAL"); setShowArtList(false); }}
              >
                Material
              </button>
            </div>
          </div>

          {/* shared datalist */}
          <datalist id="artList">
            {arts.map((a) => (
              <option key={a.serialNumber} value={a.artNo}>
                {a.artNo} - {a.artName}
              </option>
            ))}
          </datalist>

          {/* ======================= ART TAB ======================= */}
          {tab === "ART" ? (
            <div className="border rounded-xl p-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <div className="text-sm font-semibold mb-1">As On Date</div>
                  <input
                    className="border rounded px-3 py-2 w-full"
                    type="date"
                    value={asOnArt}
                    onChange={(e) => setAsOnArt(e.target.value)}
                  />
                </div>

                <div>
                  <div className="text-sm font-semibold mb-1">Shade</div>
                  <select
                    className="border rounded px-3 py-2 w-full"
                    value={shadeCodeArt}
                    onChange={(e) => {
                      setShadeCodeArt(e.target.value);
                      setStkFromArt(null);
                      setStkToArt(null);
                    }}
                  >
                    <option value="">--Select--</option>
                    {shades.map((s) => (
                      <option key={s.shadeCode} value={s.shadeCode}>
                        {s.shadeName}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 mt-4">
                {/* FROM */}
                <div className="border rounded p-3">
                  <div className="text-sm font-semibold mb-2">FROM</div>

                  <div className="text-sm font-semibold mb-1">Art</div>
                  <input
                    className="border rounded px-3 py-2 w-full"
                    list="artList"
                    value={fromArt}
                    onChange={(e) => {
                      setFromArt(e.target.value);
                      setFromSizeSerialArt("");
                      setStkFromArt(null);
                    }}
                    placeholder="Select Art No"
                  />

                  <div className="text-sm font-semibold mt-3 mb-1">Size</div>
                  <select
                    className="border rounded px-3 py-2 w-full"
                    value={fromSizeSerialArt}
                    onChange={(e) => {
                      setFromSizeSerialArt(e.target.value);
                      setStkFromArt(null);
                      if (!toSizeSerialArt) setToSizeSerialArt(e.target.value);
                    }}
                    disabled={!fromArt}
                  >
                    <option value="">--Select--</option>
                    {sizes.map((s) => (
                      <option key={s.serialNo} value={s.serialNo}>
                        {s.sizeName}
                      </option>
                    ))}
                  </select>

                  <div className="text-xs text-gray-600 mt-2">
                    Stock: <b>{artStockText(stkFromArt)}</b>
                  </div>

                  <div className="text-sm font-semibold mt-3 mb-1">Qty OUT</div>
                  <input
                    className="border rounded px-3 py-2 w-full"
                    value={qtyArt}
                    onChange={(e) => setQtyArt(e.target.value)}
                    placeholder="0"
                  />
                </div>

                {/* TO */}
                <div className="border rounded p-3">
                  <div className="text-sm font-semibold mb-2">TO</div>

                  <div className="text-sm font-semibold mb-1">Art</div>
                  <input
                    className="border rounded px-3 py-2 w-full"
                    list="artList"
                    value={toArt}
                    onChange={(e) => {
                      setToArt(e.target.value);
                      setStkToArt(null);
                    }}
                    placeholder="Select Art No"
                  />

                  <div className="text-sm font-semibold mt-3 mb-1">Size</div>
                  <select
                    className="border rounded px-3 py-2 w-full"
                    value={toSizeSerialArt}
                    onChange={(e) => {
                      setToSizeSerialArt(e.target.value);
                      setStkToArt(null);
                    }}
                    disabled={!toArt}
                  >
                    <option value="">--Select--</option>
                    {sizes.map((s) => (
                      <option key={s.serialNo} value={s.serialNo}>
                        {s.sizeName}
                      </option>
                    ))}
                  </select>

                  <div className="text-xs text-gray-600 mt-2">
                    Stock: <b>{artStockText(stkToArt)}</b>
                  </div>

                  <div className="mt-3 text-sm">
                    Total IN = <b>{toNum(qtyArt) > 0 ? toNum(qtyArt) : 0}</b>
                  </div>
                </div>
              </div>

              <div className="mt-4">
                <div className="text-sm font-semibold mb-1">Remarks</div>
                <input
                  className="border rounded px-3 py-2 w-full"
                  value={remarksArt}
                  onChange={(e) => setRemarksArt(e.target.value)}
                  placeholder="optional"
                />
              </div>

              <div className="flex justify-end gap-2 mt-4">
                <button
                  disabled={loading || listLoading}
                  onClick={async () => {
                    const next = !showArtList;
                    setShowArtList(next);
                    setShowMaterialList(false);
                    if (next) {
                      setArtListPage(1);
                      await loadArtAdjustmentList();
                    }
                  }}
                  className="px-4 py-2 rounded bg-indigo-600 text-white text-sm font-semibold disabled:opacity-60"
                >
                  {showArtList ? "Hide List" : "View List"}
                </button>
                <button
                  disabled={loading}
                  onClick={checkArtStocks}
                  className="px-4 py-2 rounded bg-gray-700 text-white text-sm font-semibold disabled:opacity-60"
                >
                  {loading ? "..." : "Check Stock"}
                </button>
                <button
                  disabled={loading}
                  onClick={saveArtTransfer}
                  className="px-5 py-2 rounded bg-blue-600 text-white font-semibold disabled:opacity-60"
                >
                  {loading ? "Saving..." : "Save Transfer"}
                </button>
              </div>
            </div>
          ) : null}

          {/* ======================= MATERIAL TAB ======================= */}
          {tab === "MATERIAL" ? (
            <div className="border rounded-xl p-4">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div>
                  <div className="text-sm font-semibold mb-1">As On Date</div>
                  <input
                    className="border rounded px-3 py-2 w-full"
                    type="date"
                    value={asOnMat}
                    onChange={(e) => setAsOnMat(e.target.value)}
                  />
                </div>
                <div>
                  <div className="text-sm font-semibold mb-1">Shade (optional)</div>
                  <input
                    className="border rounded px-3 py-2 w-full"
                    value={mShade}
                    onChange={(e) => setMShade(e.target.value)}
                    placeholder="e.g. Black"
                  />
                </div>
                <div>
                  <div className="text-sm font-semibold mb-1">Remarks</div>
                  <input
                    className="border rounded px-3 py-2 w-full"
                    value={mRem}
                    onChange={(e) => setMRem(e.target.value)}
                    placeholder="optional"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 mt-4">
                {/* FROM */}
                <div className="border rounded p-3">
                  <div className="text-sm font-semibold mb-2">FROM</div>

                  <div className="text-sm font-semibold mb-1">Group</div>
                  <select
                    className="border rounded px-3 py-2 w-full"
                    value={fromGroup}
                    onChange={(e) => {
                      setFromGroup(e.target.value);
                      setFromItem("");
                      setMbFrom(null);
                    }}
                  >
                    <option value="">--Group--</option>
                    {matGroups.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.materialGroup}
                      </option>
                    ))}
                  </select>

                  <div className="text-sm font-semibold mt-3 mb-1">Item</div>
                  <select
                    className="border rounded px-3 py-2 w-full"
                    value={fromItem}
                    onChange={(e) => {
                      setFromItem(e.target.value);
                      setMbFrom(null);
                    }}
                    disabled={!fromGroup}
                  >
                    <option value="">--Item--</option>
                    {(matsByGroup[toNum(fromGroup)] || []).map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.materialName}
                        {m.materialUnit ? ` (${m.materialUnit})` : ""}
                      </option>
                    ))}
                  </select>

                  <div className="text-xs text-gray-600 mt-2">
                    Unit: <b>{fromUnit || "-"}</b>
                  </div>
                  <div className="text-xs text-gray-600 mt-1">
                    Stock:{" "}
                    <b>{mbFrom === null ? "-" : `${mbFrom.toFixed(2)}${fromUnit ? ` ${fromUnit}` : ""}`}</b>
                  </div>

                  <div className="text-sm font-semibold mt-3 mb-1">
                    Qty OUT{fromUnit ? ` (${fromUnit})` : ""}
                  </div>
                  <input
                    className="border rounded px-3 py-2 w-full"
                    value={matQty}
                    onChange={(e) => setMatQty(e.target.value)}
                    placeholder="0"
                  />
                </div>

                {/* TO */}
                <div className="border rounded p-3">
                  <div className="text-sm font-semibold mb-2">TO</div>

                  <div className="text-sm font-semibold mb-1">Group</div>
                  <select
                    className="border rounded px-3 py-2 w-full"
                    value={toGroup}
                    onChange={(e) => {
                      setToGroup(e.target.value);
                      setToItem("");
                      setMbTo(null);
                    }}
                  >
                    <option value="">--Group--</option>
                    {matGroups.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.materialGroup}
                      </option>
                    ))}
                  </select>

                  <div className="text-sm font-semibold mt-3 mb-1">Item</div>
                  <select
                    className="border rounded px-3 py-2 w-full"
                    value={toItem}
                    onChange={(e) => {
                      setToItem(e.target.value);
                      setMbTo(null);
                    }}
                    disabled={!toGroup}
                  >
                    <option value="">--Item--</option>
                    {(matsByGroup[toNum(toGroup)] || []).map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.materialName}
                        {m.materialUnit ? ` (${m.materialUnit})` : ""}
                      </option>
                    ))}
                  </select>

                  <div className="text-xs text-gray-600 mt-2">
                    Unit: <b>{toUnit || "-"}</b>
                  </div>
                  <div className="text-xs text-gray-600 mt-1">
                    Stock:{" "}
                    <b>{mbTo === null ? "-" : `${mbTo.toFixed(2)}${toUnit ? ` ${toUnit}` : ""}`}</b>
                  </div>

                  <div className="mt-3 text-sm">
                    Total IN ={" "}
                    <b>{toNum(matQty) > 0 ? `${toNum(matQty)}${toUnit ? ` ${toUnit}` : ""}` : 0}</b>
                  </div>
                </div>
              </div>

              <div className="flex justify-end gap-2 mt-4">
                <button
                  disabled={loading || listLoading}
                  onClick={async () => {
                    const next = !showMaterialList;
                    setShowMaterialList(next);
                    setShowArtList(false);
                    if (next) {
                      setMaterialListPage(1);
                      await loadMaterialAdjustmentList();
                    }
                  }}
                  className="px-4 py-2 rounded bg-indigo-600 text-white text-sm font-semibold disabled:opacity-60"
                >
                  {showMaterialList ? "Hide List" : "View List"}
                </button>
                <button
                  disabled={loading}
                  onClick={checkMaterialStocks}
                  className="px-4 py-2 rounded bg-gray-700 text-white text-sm font-semibold disabled:opacity-60"
                >
                  {loading ? "..." : "Check Stock"}
                </button>
                <button
                  disabled={loading}
                  onClick={saveMaterialTransfer}
                  className="px-5 py-2 rounded bg-blue-600 text-white font-semibold disabled:opacity-60"
                >
                  {loading ? "Saving..." : "Save Transfer"}
                </button>
              </div>
            </div>
          ) : null}


          {/* ART LIST MODAL */}
          {showArtList && tab === "ART" && (
            <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 p-3 sm:p-6" onClick={() => setShowArtList(false)}>
              <div className="w-full max-w-6xl max-h-[90vh] overflow-hidden rounded-xl bg-white shadow-2xl flex flex-col" onClick={(e) => e.stopPropagation()}>
                <div className="flex items-center justify-between gap-3 border-b bg-gray-100 px-4 py-3">
                  <div>
                    <h3 className="font-semibold text-lg">Art Stock Adjustment List</h3>
                    <p className="text-xs text-gray-500">Total Records: {artAdjustments.length} · Blue = source art (stock OUT) · Green = destination art (stock IN)</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button disabled={listLoading} onClick={() => { setArtListPage(1); loadArtAdjustmentList(); }} className="rounded bg-blue-600 px-3 py-2 text-sm text-white disabled:opacity-50">Refresh</button>
                    <button onClick={() => setShowArtList(false)} className="rounded bg-gray-700 px-3 py-2 text-sm text-white">Close ✕</button>
                  </div>
                </div>
                <div className="flex-1 overflow-auto">
                  {listLoading ? <div className="p-8 text-center">Loading...</div> : (
                    <table className="min-w-full text-sm">
                      <thead className="sticky top-0 bg-gray-50">
                        <tr>{["ID", "Date", "Transfer Route (FROM → TO)", "Shade", "Size", "PCS Delta", "Transfer Ref", "Entry Type", "Actions"].map((h) => <th key={h} className="border-b px-3 py-3 text-left whitespace-nowrap">{h}</th>)}</tr>
                      </thead>
                      <tbody>
                        {artAdjustments.slice((artListPage - 1) * LIST_PAGE_SIZE, artListPage * LIST_PAGE_SIZE).map((r) => {
                          const transfer = getArtTransferDetails(r, artAdjustments);
                          return (
                            <tr key={r.id} className="hover:bg-gray-50">
                              <td className="border-b px-3 py-2">{r.id}</td>
                              <td className="border-b px-3 py-2 whitespace-nowrap">{r.adjDate || r.adj_date || "-"}</td>
                              <td className="border-b px-3 py-2">
                                <div className="flex items-center gap-2 whitespace-nowrap rounded-lg bg-slate-50 px-3 py-2">
                                  <span className="text-xs font-bold text-slate-500">FROM</span>
                                  <span className="text-base font-extrabold text-blue-700">{transfer.fromArt}</span>
                                  <span className="text-xl font-black text-slate-500">➜</span>
                                  <span className="text-xs font-bold text-slate-500">TO</span>
                                  <span className="text-base font-extrabold text-green-700">{transfer.toArt}</span>
                                </div>
                              </td>
                              <td className="border-b px-3 py-2">{r.shadeName || r.shade_name || "-"}</td>
                              <td className="border-b px-3 py-2">{r.sizeName || r.size_name || "-"}</td>
                              <td className={`border-b px-3 py-2 font-semibold ${toNum(r.pcsDelta ?? r.pcs_delta) < 0 ? "text-red-600" : "text-green-700"}`}>{toNum(r.pcsDelta ?? r.pcs_delta).toFixed(3)}</td>
                              <td className="border-b px-3 py-2 whitespace-nowrap">{transfer.transferRef}</td>
                              <td className="border-b px-3 py-2">
                                <span className={`rounded px-2 py-1 text-xs font-semibold ${transfer.transferType === "OUT" ? "bg-red-100 text-red-700" : transfer.transferType === "IN" ? "bg-green-100 text-green-700" : "bg-gray-100 text-gray-700"}`}>{transfer.transferType}</span>
                              </td>
                              <td className="border-b px-3 py-2 whitespace-nowrap">
                                <button disabled={loading} onClick={() => editArtAdjustment(r)} className="mr-1 rounded bg-amber-500 px-2 py-1 text-white">Edit</button>
                                <button disabled={loading} onClick={() => deleteArtAdjustment(r)} className="rounded bg-red-600 px-2 py-1 text-white">Delete</button>
                              </td>
                            </tr>
                          );
                        })}
                        {artAdjustments.length === 0 && <tr><td colSpan={9} className="p-6 text-center text-gray-500">No art adjustments found.</td></tr>}
                      </tbody>
                    </table>
                  )}
                </div>
                <div className="flex flex-wrap items-center justify-between gap-3 border-t bg-gray-50 px-4 py-3">
                  <span className="text-sm text-gray-600">Showing {artAdjustments.length ? (artListPage - 1) * LIST_PAGE_SIZE + 1 : 0}-{Math.min(artListPage * LIST_PAGE_SIZE, artAdjustments.length)} of {artAdjustments.length}</span>
                  <div className="flex items-center gap-2">
                    <button disabled={artListPage <= 1 || listLoading} onClick={() => setArtListPage((p) => Math.max(1, p - 1))} className="rounded border px-3 py-1.5 text-sm disabled:opacity-40">Previous</button>
                    <span className="text-sm">Page {artListPage} of {Math.max(1, Math.ceil(artAdjustments.length / LIST_PAGE_SIZE))}</span>
                    <button disabled={artListPage >= Math.ceil(artAdjustments.length / LIST_PAGE_SIZE) || listLoading} onClick={() => setArtListPage((p) => p + 1)} className="rounded border px-3 py-1.5 text-sm disabled:opacity-40">Next</button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* MATERIAL LIST MODAL */}
          {showMaterialList && tab === "MATERIAL" && (
            <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 p-3 sm:p-6" onClick={() => setShowMaterialList(false)}>
              <div className="w-full max-w-6xl max-h-[90vh] overflow-hidden rounded-xl bg-white shadow-2xl flex flex-col" onClick={(e) => e.stopPropagation()}>
                <div className="flex items-center justify-between gap-3 border-b bg-gray-100 px-4 py-3">
                  <div>
                    <h3 className="font-semibold text-lg">Material Stock Adjustment List</h3>
                    <p className="text-xs text-gray-500">Total Records: {materialAdjustments.length}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button disabled={listLoading} onClick={() => { setMaterialListPage(1); loadMaterialAdjustmentList(); }} className="rounded bg-blue-600 px-3 py-2 text-sm text-white disabled:opacity-50">Refresh</button>
                    <button onClick={() => setShowMaterialList(false)} className="rounded bg-gray-700 px-3 py-2 text-sm text-white">Close ✕</button>
                  </div>
                </div>
                <div className="flex-1 overflow-auto">
                  {listLoading ? <div className="p-8 text-center">Loading...</div> : (
                    <table className="min-w-full text-sm">
                      <thead className="sticky top-0 bg-gray-50">
                        <tr>{["ID", "Date", "Group", "Material", "Shade", "Qty Delta", "Remarks", "Actions"].map((h) => <th key={h} className="border-b px-3 py-3 text-left whitespace-nowrap">{h}</th>)}</tr>
                      </thead>
                      <tbody>
                        {materialAdjustments.slice((materialListPage - 1) * LIST_PAGE_SIZE, materialListPage * LIST_PAGE_SIZE).map((r) => {
                          const gid = toNum(r.materialGroupId ?? r.material_group_id);
                          const mid = toNum(r.materialId ?? r.material_id);
                          return (
                            <tr key={r.id} className="hover:bg-gray-50">
                              <td className="border-b px-3 py-2">{r.id}</td>
                              <td className="border-b px-3 py-2 whitespace-nowrap">{r.adjDate || r.adj_date || "-"}</td>
                              <td className="border-b px-3 py-2">{matGroups.find((g) => g.id === gid)?.materialGroup || gid}</td>
                              <td className="border-b px-3 py-2">{materials.find((m) => m.id === mid)?.materialName || mid}</td>
                              <td className="border-b px-3 py-2">{r.shadeName ?? r.shade_name ?? "-"}</td>
                              <td className="border-b px-3 py-2">{toNum(r.qtyDelta ?? r.qty_delta).toFixed(3)}</td>
                              <td className="border-b px-3 py-2">{r.remarks || "-"}</td>
                              <td className="border-b px-3 py-2 whitespace-nowrap">
                                <button disabled={loading} onClick={() => editMaterialAdjustment(r)} className="mr-1 rounded bg-amber-500 px-2 py-1 text-white">Edit</button>
                                <button disabled={loading} onClick={() => deleteMaterialAdjustment(r)} className="rounded bg-red-600 px-2 py-1 text-white">Delete</button>
                              </td>
                            </tr>
                          );
                        })}
                        {materialAdjustments.length === 0 && <tr><td colSpan={8} className="p-6 text-center text-gray-500">No material adjustments found.</td></tr>}
                      </tbody>
                    </table>
                  )}
                </div>
                <div className="flex flex-wrap items-center justify-between gap-3 border-t bg-gray-50 px-4 py-3">
                  <span className="text-sm text-gray-600">Showing {materialAdjustments.length ? (materialListPage - 1) * LIST_PAGE_SIZE + 1 : 0}-{Math.min(materialListPage * LIST_PAGE_SIZE, materialAdjustments.length)} of {materialAdjustments.length}</span>
                  <div className="flex items-center gap-2">
                    <button disabled={materialListPage <= 1 || listLoading} onClick={() => setMaterialListPage((p) => Math.max(1, p - 1))} className="rounded border px-3 py-1.5 text-sm disabled:opacity-40">Previous</button>
                    <span className="text-sm">Page {materialListPage} of {Math.max(1, Math.ceil(materialAdjustments.length / LIST_PAGE_SIZE))}</span>
                    <button disabled={materialListPage >= Math.ceil(materialAdjustments.length / LIST_PAGE_SIZE) || listLoading} onClick={() => setMaterialListPage((p) => p + 1)} className="rounded border px-3 py-1.5 text-sm disabled:opacity-40">Next</button>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </Dashboard>
  );
};

export default StockAdjustment;