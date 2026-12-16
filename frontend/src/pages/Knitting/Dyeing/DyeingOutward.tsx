"use client";

import type React from "react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Dashboard from "../../Dashboard";
import Swal from "sweetalert2";
import api from "../../../api/axiosInstance";

type IssuedFromKnittingRow = {
  fabricLotNo: string;
  fabricationName: string;
  fabricationSerialNo?: string;
  rolls: number;
  weight: number;
  knittingRate: number;
  yarnRate: number;
  shortage?: number;
  percentage?: number;
  knittingInwardId?: number | null;
  knittingRowId?: number | null;
  issueRowKey?: string;
};

type KnittingIssueToDyeingOutwardData = {
  partyId?: number | null;
  partyName?: string;
  dated?: string;
  rows: IssuedFromKnittingRow[];
};

interface DyeingRow {
  id: number;

  sourceKey?: string;

  lotNo: string;
  fabricName: string;

  shortage: string;
  percentage: string;

  roll: string;
  weight: string;
  receivedWeight: string;
  knittingYarnRate: string;

  selected: boolean;
}

interface KnittingLot {
  key: string;
  fabricLotNo: string;

  fabrication: string;
  fabricationSerialNo: string;

  rolls: number;
  weight: number;
  knittingRate: number;
  yarnRate: number;

  shortage?: number;
  percentage?: number;

  partyId?: number;

  knittingInwardId?: number;
  knittingRowId?: number;
}

type DyeingOutwardListItem = {
  id: number;
  challanNo: string | null;
  dated: string | null;
  partyName: string | null;
};

type DyeingOutwardLotDetail = {
  lotNo?: string | null;
  fabricName?: string | null;
  roll?: string | number | null;
  weight?: string | number | null;
  receivedWeight?: string | number | null;
};

const normalizeLotFabricPart = (value: unknown): string =>
  String(value ?? "").trim().replace(/\s+/g, " ").toUpperCase();

const getLotFabricIdentity = (lotNo: unknown, fabricName: unknown): string => {
  const lot = normalizeLotFabricPart(lotNo);
  const fabric = normalizeLotFabricPart(fabricName);
  return lot && fabric ? `LOT-FABRIC::${lot}::${fabric}` : "";
};

const DyeingOutward: React.FC = () => {
  const [rows, setRows] = useState<DyeingRow[]>([]);

  const [partyList, setPartyList] = useState<any[]>([]);
  const [partyName, setPartyName] = useState<string>("");
  const [showPartyModal, setShowPartyModal] = useState(false);
  const [partySearchText, setPartySearchText] = useState("");
  const partySearchInputRef = useRef<HTMLInputElement>(null);

  const [knittingLotList, setKnittingLotList] = useState<KnittingLot[]>([]);
  const [issuedSourceKeys, setIssuedSourceKeys] = useState<Set<string>>(new Set());
  const [filteredKnittingLots, setFilteredKnittingLots] = useState<KnittingLot[]>([]);
  const [showLotModal, setShowLotModal] = useState(false);
  const [lotSearchText, setLotSearchText] = useState("");
  const lotSearchInputRef = useRef<HTMLInputElement>(null);

  const [selectedLotKeys, setSelectedLotKeys] = useState<Set<string>>(new Set());
  const [removedLotKeys, setRemovedLotKeys] = useState<Set<string>>(new Set());

  const [challanNo, setChallanNo] = useState("");
  const [dated, setDated] = useState("");
  const [narration, setNarration] = useState("");
  const [vehicleNo, setVehicleNo] = useState("");
  const [through, setThrough] = useState("");

  const [showList, setShowList] = useState(false);
  const [dyeingList, setDyeingList] = useState<DyeingOutwardListItem[]>([]);
  const [searchText, setSearchText] = useState("");
  const listSearchInputRef = useRef<HTMLInputElement>(null);
  const [listPage, setListPage] = useState(0);
  const [listTotalPages, setListTotalPages] = useState(0);
  const [listLoading, setListLoading] = useState(false);
  const [listError, setListError] = useState("");
  const [listRefresh, setListRefresh] = useState(0);
  const [listLotDetails, setListLotDetails] = useState<Record<number, DyeingOutwardLotDetail[]>>({});
  const [listDetailsLoading, setListDetailsLoading] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const savingRef = useRef(false);
  const [isSaving, setIsSaving] = useState(false);
  const issueToRef = useRef(false);

  const [yarnList, setYarnList] = useState<any[]>([]);
  const [fabricationList, setFabricationList] = useState<any[]>([]);


  useEffect(() => {
    if (showPartyModal) partySearchInputRef.current?.focus();
  }, [showPartyModal]);

  useEffect(() => {
    if (showLotModal) lotSearchInputRef.current?.focus();
  }, [showLotModal]);

  useEffect(() => {
    if (showList) listSearchInputRef.current?.focus();
  }, [showList]);

  useEffect(() => {
    if (!showList) return;
    let active = true;
    const timeout = window.setTimeout(async () => {
      setListLoading(true);
      setListError("");
      setDyeingList([]);
      try {
        const response = await api.get<{
          content: DyeingOutwardListItem[];
          totalPages: number;
        }>("/dyeing-outward/paged", {
          params: { page: listPage, size: 20, search: searchText.trim() },
        });
        if (!active) return;
        if (response.data.totalPages === 0 && listPage !== 0) {
          setListPage(0);
          setListTotalPages(0);
          return;
        }
        if (response.data.totalPages > 0 && listPage >= response.data.totalPages) {
          setListPage(response.data.totalPages - 1);
          return;
        }
        const pageItems = Array.isArray(response.data.content) ? response.data.content : [];
        setDyeingList(pageItems);
        setListTotalPages(response.data.totalPages);

        // Load lot rows for the visible challan page so each lot is shown
        // directly in the main list table (not in an expandable nested table).
        setListDetailsLoading(true);
        const detailEntries = await Promise.all(
          pageItems.map(async (item) => {
            try {
              const detailResponse = await api.get(`/dyeing-outward/${item.id}`);
              const detailRows = Array.isArray(detailResponse.data?.rows)
                ? detailResponse.data.rows
                : [];
              return [item.id, detailRows] as const;
            } catch (detailError) {
              console.error(`Could not load lot details for challan ${item.id}:`, detailError);
              return [item.id, []] as const;
            }
          })
        );
        if (!active) return;
        setListLotDetails((previous) => ({
          ...previous,
          ...Object.fromEntries(detailEntries),
        }));
        setListDetailsLoading(false);
      } catch (error) {
        console.error("Could not load Dyeing Outward list:", error);
        if (active) setListError("Could not load Dyeing Outward list. Please try again.");
      } finally {
        if (active) {
          setListLoading(false);
          setListDetailsLoading(false);
        }
      }
    }, 300);
    return () => {
      active = false;
      window.clearTimeout(timeout);
    };
  }, [showList, listPage, searchText, listRefresh]);
  useEffect(() => {
    loadParties();
    loadYarnList();
    loadFabricationList();
    generateChallanNo();
  }, []);

  // ---------- AUTO FETCH FROM KNITTING ISSUE TO ----------
  useEffect(() => {
    void (async () => {
    const raw = sessionStorage.getItem("knittingIssueToDyeingOutwardData");
    if (!raw) return;

    try {
      const data: KnittingIssueToDyeingOutwardData = JSON.parse(raw);

      if (data?.partyName) setPartyName(data.partyName);
      if (data?.dated && !dated) setDated(data.dated);

      const issuedRows = Array.isArray(data?.rows) ? data.rows : [];

      // Confirmation belongs to the Issue To action from Knitting Receipt,
      // not to the normal Save button in Dyeing Outward.
      if (issuedRows.length > 0) {
        try {
          const incomingLots = new Set(
            issuedRows.map((r) => String(r.fabricLotNo || "").trim().toUpperCase()).filter(Boolean)
          );
          const alreadyIssued = (
            await api.post<string[]>("/dyeing-outward/previously-issued-lots", {
              lotNos: Array.from(incomingLots),
            })
          ).data;
          if (alreadyIssued.length > 0) {
            const confirmation = await Swal.fire({
              title: "Lot Already Issued",
              html: `These lot number(s) were issued before:<br><b>${alreadyIssued.join(", ")}</b><br><br>Do you want to issue them again?`,
              icon: "warning",
              showCancelButton: true,
              confirmButtonText: "Yes, Issue Again",
              cancelButtonText: "Cancel",
              confirmButtonColor: "#d97706",
            });
            if (!confirmation.isConfirmed) {
              // Do not load previously issued lots into the form if user cancels.
              sessionStorage.removeItem("knittingIssueToDyeingOutwardData");
              return;
            }
          }
        } catch (checkError) {
          console.error("Could not verify previously issued lots:", checkError);
          await Swal.fire("Error", "Could not verify previously issued lots. The lots were not loaded.", "error");
          sessionStorage.removeItem("knittingIssueToDyeingOutwardData");
          return;
        }
      }

      const newRows: DyeingRow[] = issuedRows.map((r, idx) => {
        // Prefer the persisted knitting challan/row identity. When the Issue To
        // action comes from an unsaved/local row, use its stable issueRowKey.
        const inwardId = r.knittingInwardId;
        const rowId = r.knittingRowId;
        const fallbackKey = String((r as any).issueRowKey || "").trim();
        const sourceKey =
          inwardId != null && rowId != null
            ? `${inwardId}-${rowId}`
            : fallbackKey
              ? `knitting-${fallbackKey}`
              : `lot-${String(r.fabricLotNo || "").trim().toUpperCase()}-${String(r.fabricationSerialNo || r.fabricationName || "").trim().toUpperCase()}`;

        const knit = Number(r.knittingRate) || 0;
        const yarn = Number(r.yarnRate) || 0;

        return {
          id: Date.now() + Math.random(),
          sourceKey,

          lotNo: r.fabricLotNo || "",
          fabricName: r.fabricationName || "",

          shortage: String(r.shortage ?? ""),
          percentage: String(r.percentage ?? ""),

          roll: String(r.rolls ?? ""),
          weight: String(r.weight ?? ""),
          receivedWeight: String(r.weight ?? ""),
          knittingYarnRate: String((knit + yarn).toFixed(2)),

          selected: true,
        };
      });

      setRows((prev) => {
        // Merge by source identity instead of blindly prepending every transfer.
        // This prevents duplicate table rows when Issue To is triggered twice,
        // while still allowing distinct source rows that share the same lot number.
        const merged = [...prev];
        const seenIncoming = new Set<string>();

        newRows.forEach((incoming) => {
          const identity = String(incoming.sourceKey || "").trim() ||
            `${String(incoming.lotNo || "").trim().toUpperCase()}::${String(incoming.fabricName || "").trim().toUpperCase()}`;

          if (seenIncoming.has(identity)) return;
          seenIncoming.add(identity);

          const existingIndex = merged.findIndex((current) => {
            const currentIdentity = String(current.sourceKey || "").trim() ||
              `${String(current.lotNo || "").trim().toUpperCase()}::${String(current.fabricName || "").trim().toUpperCase()}`;
            return currentIdentity === identity;
          });

          if (existingIndex >= 0) {
            // Re-issue updates the existing row rather than creating a duplicate.
            merged[existingIndex] = { ...merged[existingIndex], ...incoming, id: merged[existingIndex].id };
          } else {
            merged.unshift(incoming);
          }
        });

        return merged;
      });
    } catch (e) {
      console.error("Failed to read knitting issue data:", e);
    } finally {
      sessionStorage.removeItem("knittingIssueToDyeingOutwardData");
    }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const loadYarnList = () => {
    api
      .get("/yarn/list")
      .then((r) => setYarnList(Array.isArray(r.data) ? r.data : []))
      .catch(() => Swal.fire("Error", "Failed to load yarn list", "error"));
  };

  const loadFabricationList = () => {
    api
      .get("/fabrication")
      .then((r) => setFabricationList(Array.isArray(r.data) ? r.data : []))
      .catch(() => Swal.fire("Error", "Failed to load fabrication list", "error"));
  };

  const loadParties = () => {
    api
      .get("/party/category/Dyeing")
      .then((r) => setPartyList(Array.isArray(r.data) ? r.data : []))
      .catch(() => Swal.fire("Error", "Failed to load parties", "error"));
  };

  const calculateYarnRate = (fabricationSerialNo: string): number => {
    if (!fabricationSerialNo || !fabricationList.length || !yarnList.length) return 0;

    const fabrication = fabricationList.find((f: any) => String(f.serialNo) === String(fabricationSerialNo));
    if (!fabrication || !Array.isArray(fabrication.yarns)) return 0;

    let totalRate = 0;
    fabrication.yarns.forEach((yarnComp: any) => {
      const yarn = yarnList.find((y: any) => String(y.serialNo) === String(yarnComp.yarnSerialNo));
      if (yarn) {
        const yarnRate = Number(yarn.rate) || 0;
        const percentage = Number(yarnComp.percent) || 0;
        totalRate += (percentage / 100) * yarnRate;
      }
    });

    return Number(totalRate.toFixed(2));
  };

  const loadKnittingLots = async (excludeId: number | null = editingId) => {
    try {
      // Read the saved Dyeing Outward rows directly. This avoids relying on a
      // separate issued-source-keys endpoint that may be stale or unavailable.
      const [knittingResponse, dyeingOutwardResponse] = await Promise.all([
        api.get("/knitting/list"),
        api.get("/dyeing-outward"),
      ]);

      const data = Array.isArray(knittingResponse.data) ? knittingResponse.data : [];
      const savedOutwards = Array.isArray(dyeingOutwardResponse.data)
        ? dyeingOutwardResponse.data
        : [];
      const usedSources = new Set<string>();

      savedOutwards.forEach((document: any) => {
        // While editing, the current challan is excluded so its own rows remain
        // available in the picker. After Save/Update, call loadKnittingLots(null)
        // so the newly saved/updated rows are hidden immediately.
        if (excludeId != null && Number(document.id) === Number(excludeId)) return;

        (Array.isArray(document.rows) ? document.rows : []).forEach((savedRow: any) => {
          const sourceKey = String(savedRow.sourceKey || "").trim();
          if (sourceKey) usedSources.add(sourceKey);

          const identity = getLotFabricIdentity(
            savedRow.lotNo || savedRow.fabricLotNo,
            savedRow.fabricName || savedRow.fabricationName || savedRow.fabric
          );
          if (identity) usedSources.add(identity);
        });
      });

      setIssuedSourceKeys(usedSources);
      const lots: KnittingLot[] = [];

      data.forEach((knitting: any) => {
        const knittingInwardId = knitting.id;

        if (Array.isArray(knitting.rows)) {
          knitting.rows.forEach((row: any) => {
            const knittingRowId = row.id;
            const fabricationSerialNo = row.fabrication?.serialNo || row.item || "";
            const key = knittingRowId != null
              ? `${knittingInwardId}-${knittingRowId}`
              : `lot-${normalizeLotFabricPart(row.fabricLotNo)}-${normalizeLotFabricPart(
                  row.fabrication?.serialNo || row.item || row.fabricationName
                )}`;

            const calculatedYarnRate = calculateYarnRate(String(fabricationSerialNo));
            const fallbackYarnRate = Number(row.yarnRate) || 0;

            lots.push({
              key,
              fabricLotNo: row.fabricLotNo || "",
              fabrication: row.fabrication?.fabricName || row.fabricName || row.fabricationName || "",
              fabricationSerialNo: String(fabricationSerialNo || ""),
              rolls: row.rolls || 0,
              weight: row.weight || 0,
              knittingRate: row.knittingRate || 0,
              yarnRate: calculatedYarnRate || fallbackYarnRate,
              shortage: row.shortage ?? 0,
              percentage: row.percentage ?? 0,
              knittingInwardId,
              knittingRowId,
            });
          });
        }
      });

      setKnittingLotList(lots);
    } catch (error) {
      console.error("Error loading knitting lots / saved Dyeing Outward rows:", error);
      Swal.fire("Error", "Failed to refresh available knitting lots", "error");
    }
  };

  useEffect(() => {
    // Load knitting source rows even when yarn/fabrication master data is empty
    // or still loading. The lot list must not depend on rate-master availability.
    void loadKnittingLots();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [yarnList, fabricationList, editingId]);

  useEffect(() => {
    // Dyeing Outward is where the operator decides which dyeing party receives
    // each knitting lot. Knitting's party is not the dyeing party, so never
    // filter available knitting lots by selectedPartyId here.
    setFilteredKnittingLots(knittingLotList);
  }, [knittingLotList]);

  const generateChallanNo = async () => {
    try {
      const response = await api.get<string>("/dyeing-outward/next-challan-no");
      setChallanNo(response.data);
    } catch (error) {
      console.error("Could not generate Dyeing Outward challan number:", error);
      await Swal.fire("Error", "Could not generate a challan number.", "error");
    }
  };

  const addRow = useCallback(() => {
    setRows((prev) => [
      ...prev,
      {
        id: Date.now() + Math.random(),
        lotNo: "",
        fabricName: "",
        shortage: "",
        percentage: "",
        roll: "",
        weight: "",
        receivedWeight: "",
        knittingYarnRate: "",
        selected: true,
      },
    ]);
  }, []);

  useEffect(() => {
    if (rows.length === 0) addRow();
  }, [addRow, rows.length]);

  // Received Weight / Shortage / Percentage calculation:
  // Received Weight -> Shortage = Weight - Received Weight
  // Received Weight -> Percentage = Shortage * 100 / Weight
  // Shortage -> Received Weight = Weight - Shortage
  // Shortage -> Percentage = Shortage * 100 / Weight
  const handleChange = (id: number, field: keyof DyeingRow, value: string | boolean) => {
    setRows((prev) =>
      prev.map((r) => {
        if (r.id !== id) return r;

        const updated: DyeingRow = { ...r, [field]: value as any };
        const weight = Number.parseFloat(updated.weight) || 0;

        if (field === "receivedWeight") {
          const received = Number.parseFloat(String(value));
          if (Number.isFinite(received) && weight > 0) {
            const safeReceived = Math.max(0, Math.min(weight, received));
            const shortage = weight - safeReceived;
            updated.receivedWeight = String(Number(safeReceived.toFixed(3)));
            updated.shortage = String(Number(shortage.toFixed(3)));
            updated.percentage = String(Number(((shortage * 100) / weight).toFixed(4)));
          } else if (String(value).trim() === "") {
            updated.shortage = "";
            updated.percentage = "";
          }
        }

        if (field === "shortage") {
          const shortage = Number.parseFloat(String(value));
          if (Number.isFinite(shortage) && weight > 0) {
            const safeShortage = Math.max(0, Math.min(weight, shortage));
            updated.receivedWeight = String(Number((weight - safeShortage).toFixed(3)));
            updated.percentage = String(Number(((safeShortage * 100) / weight).toFixed(4)));
          } else if (String(value).trim() === "") {
            updated.receivedWeight = "";
            updated.percentage = "";
          }
        }

        return updated;
      })
    );
  };

  const toggleSelectAll = () => {
    const allSelected = rows.every((r) => r.selected);
    setRows(rows.map((r) => ({ ...r, selected: !allSelected })));
  };

  const openPartyModal = () => {
    setShowPartyModal(true);
    setPartySearchText("");
  };

  const selectParty = (party: any) => {
    setPartyName(party.partyName);
    setShowPartyModal(false);
    setSelectedLotKeys(new Set());
  };

  const openLotModal = () => {
    setShowLotModal(true);
    setLotSearchText("");
    setSelectedLotKeys(new Set());
  };

  const usedKeys = useMemo(() => {
    const s = new Set<string>();
    rows.forEach((r) => {
      if (r.sourceKey) s.add(r.sourceKey);
      const identity = getLotFabricIdentity(r.lotNo, r.fabricName);
      if (identity) s.add(identity);
    });
    return s;
  }, [rows]);

  const filteredLots = useMemo(() => {
    const q = lotSearchText.toLowerCase();
    // Source rows already saved in Dyeing Outward are hidden from the normal picker.
    // A previously issued lot can be reintroduced only through Issue To from Knitting Receipt,
    // where the explicit duplicate confirmation is shown.
    return filteredKnittingLots
      .filter((l) => !removedLotKeys.has(l.key))
      .filter((l) => !usedKeys.has(l.key))
      .filter((l) => !usedKeys.has(getLotFabricIdentity(l.fabricLotNo, l.fabrication)))
      .filter((l) => !issuedSourceKeys.has(l.key))
      .filter((l) => !issuedSourceKeys.has(getLotFabricIdentity(l.fabricLotNo, l.fabrication)))
      .filter((l) => !q || (l.fabricLotNo || "").toLowerCase().includes(q));
  }, [filteredKnittingLots, lotSearchText, usedKeys, issuedSourceKeys, removedLotKeys]);

  const toggleLotSelection = (lotKey: string) => {
    setSelectedLotKeys((prev) => {
      const next = new Set(prev);
      if (next.has(lotKey)) next.delete(lotKey);
      else next.add(lotKey);
      return next;
    });
  };

  const addSelectedLots = () => {
    if (selectedLotKeys.size === 0) {
      Swal.fire("Warning", "Please select at least one lot", "warning");
      return;
    }

    const lotsToAdd = filteredLots.filter((lot) => selectedLotKeys.has(lot.key));

    const newRows: DyeingRow[] = lotsToAdd.map((lot) => {
      const knittingRate = Number(lot.knittingRate) || 0;
      const yarnRate = Number(lot.yarnRate) || 0;

      return {
        id: Date.now() + Math.random(),
        sourceKey: lot.key,

        lotNo: lot.fabricLotNo,
        fabricName: lot.fabrication,

        shortage: String(lot.shortage ?? ""),
        percentage: String(lot.percentage ?? ""),

        roll: String(lot.rolls),
        weight: String(lot.weight),
        receivedWeight: String(lot.weight ?? ""),
        knittingYarnRate: String((knittingRate + yarnRate).toFixed(2)),
        selected: true,
      };
    });

    setRows((prev) => {
      const nonEmptyRows = prev.filter((r) => String(r.lotNo || "").trim() !== "");
      return [...newRows, ...nonEmptyRows];
    });

    setShowLotModal(false);
    setSelectedLotKeys(new Set());
  };

  const filteredParties = partyList.filter((p) =>
    (p.partyName || "").toLowerCase().includes(partySearchText.toLowerCase())
  );

  const handleSave = async () => {
    if (savingRef.current) return;
    savingRef.current = true;
    setIsSaving(true);

    try {
      const selectedRows = rows.filter((r) => r.selected);

      if (!partyName || !dated || selectedRows.length === 0) {
        await Swal.fire("Error", "Please fill all required fields and select at least one row!", "error");
        return;
      }

      const payload = {
        challanNo,
        dated,
        partyName,
        narration,
        vehicleNo,
        through,
        rows: selectedRows.map((r) => ({
          lotNo: r.lotNo,
          fabricName: r.fabricName,
          shortage: r.shortage,
          percentage: r.percentage,
          roll: r.roll,
          weight: r.weight,
          receivedWeight: r.receivedWeight,
          knittingYarnRate: r.knittingYarnRate,
          sourceKey: r.sourceKey || null,
        })),
      };

      if (editingId) {
        await api.put(`/dyeing-outward/${editingId}`, payload);
        await Swal.fire("Success", "Dyeing outward updated!", "success");
      } else {
        await api.post("/dyeing-outward", payload);
        await Swal.fire("Success", "Dyeing outward saved!", "success");
      }

      setEditingId(null);
      await generateChallanNo();
      await loadKnittingLots(null);
    } catch (err: any) {
      console.error("Save Error:", err);
      await Swal.fire("Error", err.response?.data?.message || "Failed to save record", "error");
    } finally {
      savingRef.current = false;
      setIsSaving(false);
    }
  };

  const resetForm = () => {
    setRows([]);
    addRow();
    setPartyName("");
    setDated("");
    setNarration("");
    setVehicleNo("");
    setThrough("");
    setEditingId(null);
    setSelectedLotKeys(new Set());
    generateChallanNo();
  };

  const openList = () => {
    setListPage(0);
    setShowList(true);
  };

  const handleEdit = async (id: number) => {
    try {
      const res = await api.get(`/dyeing-outward/${id}`);
      const dyeing = res.data;

      setChallanNo(dyeing.challanNo || "");
      setDated(dyeing.dated || "");
      setPartyName(dyeing.partyName || "");
      setNarration(dyeing.narration || "");
      setVehicleNo(dyeing.vehicleNo || "");
      setThrough(dyeing.through || "");
      setEditingId(id);

      const mapped: DyeingRow[] = (dyeing.rows || []).map((r: any, i: number) => ({
        id: Date.now() + i,
        sourceKey: r.sourceKey || undefined,

        lotNo: r.lotNo || "",
        fabricName: r.fabricName || "",

        shortage: String(r.shortage ?? ""),
        percentage: String(r.percentage ?? ""),

        roll: r.roll || "",
        weight: r.weight || "",
        receivedWeight: String(r.receivedWeight ?? r.weight ?? ""),
        knittingYarnRate: r.knittingYarnRate || "",
        selected: true,
      }));

      setRows(mapped);
      setShowList(false);
    } catch (err) {
      console.error("Edit Error:", err);
      Swal.fire("Error", "Failed to load record", "error");
    }
  };

  const handleDelete = async (id: number) => {
    const result = await Swal.fire({
      title: "Delete?",
      text: "This will delete the record permanently",
      icon: "warning",
      showCancelButton: true,
      confirmButtonText: "Yes, delete it!",
      confirmButtonColor: "#d33",
    });

    if (result.isConfirmed) {
      try {
        await api.delete(`/dyeing-outward/${id}`);
        setListRefresh((refresh) => refresh + 1);
        Swal.fire("Deleted!", "Record deleted successfully", "success");
      } catch (err) {
        console.error("Delete Error:", err);
        Swal.fire("Error", "Delete failed", "error");
      }
    }
  };

  const handlePrint = () => {
    const selectedRows = rows.filter((r) => r.selected);
    const printWindow = window.open("", "_blank");
    if (!printWindow) return;

    const totalRolls = selectedRows.reduce((sum, r) => sum + (Number.parseFloat(r.roll) || 0), 0);
    const totalWeight = selectedRows.reduce((sum, r) => sum + (Number.parseFloat(r.weight) || 0), 0);

    const html = `
      <html>
        <head>
          <title>Dyeing Outward - ${challanNo}</title>
          <style>
            body { font-family: Arial; margin: 20px; }
            table { border-collapse: collapse; width: 100%; margin-top: 10px; }
            th, td { border: 1px solid #555; padding: 6px; text-align: center; font-size: 12px; }
            th { background-color: #f0f0f0; }
            h2 { text-align: center; }
            .info { margin: 10px 0; }
            .totals { margin-top: 20px; font-weight: bold; }
          </style>
        </head>
        <body>
          <h2>Dyeing Issue/Outward</h2>
          <div class="info">
            <p><b>Challan No:</b> ${challanNo}</p>
            <p><b>Date:</b> ${dated}</p>
            <p><b>Party:</b> ${partyName}</p>
            <p><b>Narration:</b> ${narration}</p>
            <p><b>Vehicle No:</b> ${vehicleNo}</p>
            <p><b>Through:</b> ${through}</p>
          </div>
          <table>
            <thead>
              <tr>
                <th>#</th>
                <th>Lot No</th>
                <th>Fabric Name</th>
                <th>Shortage</th>
                <th>Percentage</th>
                <th>Roll</th>
                <th>Weight</th>
                <th>Knitting+Yarn Rate</th>
              </tr>
            </thead>
            <tbody>
              ${selectedRows
                .map(
                  (r, i) => `
                <tr>
                  <td>${i + 1}</td>
                  <td>${r.lotNo}</td>
                  <td>${r.fabricName}</td>
                  <td>${r.shortage || "-"}</td>
                  <td>${r.percentage || "-"}</td>
                  <td>${r.roll}</td>
                  <td>${r.weight}</td>
                  <td>${r.knittingYarnRate}</td>
                </tr>
              `
                )
                .join("")}
            </tbody>
          </table>
          <div class="totals">
            <p>Total Rolls: ${totalRolls}</p>
            <p>Total Weight: ${totalWeight.toFixed(3)}</p>
          </div>
          <script>window.print(); window.onafterprint = function(){ window.close(); }</script>
        </body>
      </html>
    `;
    printWindow.document.write(html);
    printWindow.document.close();
  };

  // ✅✅ FIXED: Issue To now passes shortage & percentage to inward via sessionStorage
  const handleIssueTo = async () => {
    if (issueToRef.current) return;

    const selectedRows = rows.filter((r) => r.selected);

    if (!challanNo) {
      await Swal.fire("Error", "Challan No not found", "error");
      return;
    }
    if (selectedRows.length === 0) {
      await Swal.fire("Error", "Please select at least one row to issue", "error");
      return;
    }

    issueToRef.current = true;
    try {
      const normalizedLots = Array.from(new Set(selectedRows
        .map((r) => String(r.lotNo || "").trim().toUpperCase())
        .filter(Boolean)));

      // Keep a browser-side transfer history too: Issue To is a navigation action,
      // so the first transfer may not yet exist in the saved Dyeing Inward API.
      const historyKey = "dyeingOutwardIssuedToInwardLotHistory";
      let history: string[] = [];
      try {
        const saved = JSON.parse(localStorage.getItem(historyKey) || "[]");
        if (Array.isArray(saved)) history = saved.map((x) => String(x).trim().toUpperCase());
      } catch {
        history = [];
      }

      // Also check saved Dyeing Inward records, if a previous inward was saved.
      const inwardResponse = await api.get("/dyeing-inward");
      const inwardRecords = Array.isArray(inwardResponse.data) ? inwardResponse.data : [];
      const savedInwardLots = new Set<string>();
      inwardRecords.forEach((record: any) => {
        (Array.isArray(record.rows) ? record.rows : []).forEach((row: any) => {
          const lot = String(row.fabricLotNo || row.lotNo || "").trim().toUpperCase();
          if (lot) savedInwardLots.add(lot);
        });
      });

      const alreadyIssued = Array.from(new Set(normalizedLots.filter(
        (lot) => history.includes(lot) || savedInwardLots.has(lot)
      )));

      if (alreadyIssued.length > 0) {
        const confirmation = await Swal.fire({
          title: "Lot Already Issued",
          html: `These lot number(s) were issued to Dyeing Inward before:<br><b>${alreadyIssued.join(", ")}</b><br><br>Do you want to issue them again?`,
          icon: "warning",
          showCancelButton: true,
          confirmButtonText: "Yes, Issue Again",
          cancelButtonText: "Cancel",
          confirmButtonColor: "#d97706",
        });
        if (!confirmation.isConfirmed) return;
      } else {
        const confirmation = await Swal.fire({
          title: "Issue To",
          text: "Proceed to issue selected fabric to Dyeing Inward?",
          icon: "question",
          showCancelButton: true,
          confirmButtonText: "Yes, Proceed",
          cancelButtonText: "Cancel",
        });
        if (!confirmation.isConfirmed) return;
      }

      // Record this Issue To attempt only after the user confirms it.
      const updatedHistory = history.slice();
      normalizedLots.forEach((lot) => {
        if (updatedHistory.indexOf(lot) === -1) updatedHistory.push(lot);
      });
      localStorage.setItem(historyKey, JSON.stringify(updatedHistory));

      const dyeingRows = selectedRows.map((r) => ({
        lotNo: r.lotNo,
        fabricName: r.fabricName,
        roll: r.roll,
        weight: r.weight,
        receivedWeight: r.receivedWeight,
        knittingYarnRate: r.knittingYarnRate,
        shortage: r.shortage ?? "",
        percentage: r.percentage ?? "",
      }));

      const outwardData = {
        dyeingChallanNo: challanNo,
        dyeingPartyName: partyName,
        dyeingRows,
        dyeingDate: dated,
      };
      sessionStorage.setItem("dyeingOutwardData", JSON.stringify(outwardData));
      window.location.href = "/knitting/dyeing/inward-challan";
    } catch (error) {
      console.error("Error issuing to Dyeing Inward:", error);
      await Swal.fire("Error", "Could not verify the lot status or proceed to Dyeing Inward.", "error");
    } finally {
      issueToRef.current = false;
    }
  };

  const selectedRows = rows.filter((r) => r.selected);
  const totalRolls = selectedRows.reduce((sum, r) => sum + (Number.parseFloat(r.roll) || 0), 0);
  const totalWeight = selectedRows.reduce((sum, r) => sum + (Number.parseFloat(r.weight) || 0), 0);

  return (
    <Dashboard>
      <div className="p-6 bg-gray-100 min-h-screen">
        <div className="bg-white p-6 rounded-lg shadow-md">
          <h2 className="text-2xl font-bold text-center mb-4">Dyeing Issue/Outward</h2>

          <div className="grid grid-cols-4 gap-4 mb-6">
            <div>
              <label className="block font-semibold">Dated</label>
              <input
                type="date"
                value={dated}
                onChange={(e) => setDated(e.target.value)}
                className="border p-2 rounded w-full"
              />
            </div>

            <div>
              <label className="block font-semibold">Challan No.</label>
              <input type="text" value={challanNo} readOnly className="border p-2 rounded w-full bg-gray-100" />
            </div>

            <div>
              <label className="block font-semibold">Party Name</label>
              <input
                type="text"
                value={partyName}
                readOnly
                onClick={openPartyModal}
                className="border p-2 rounded w-full bg-gray-50 cursor-pointer hover:bg-gray-100"
                placeholder="Click to select party"
              />
            </div>

            <div>
              <label className="block font-semibold">Narration</label>
              <input
                type="text"
                value={narration}
                onChange={(e) => setNarration(e.target.value)}
                className="border p-2 rounded w-full"
              />
            </div>

            <div>
              <label className="block font-semibold">Vehicle No.</label>
              <input
                type="text"
                value={vehicleNo}
                onChange={(e) => setVehicleNo(e.target.value)}
                className="border p-2 rounded w-full"
              />
            </div>

            <div>
              <label className="block font-semibold">Through</label>
              <input
                type="text"
                value={through}
                onChange={(e) => setThrough(e.target.value)}
                className="border p-2 rounded w-full"
              />
            </div>
          </div>

          <div className="overflow-auto max-h-[300px]">
            <table className="min-w-[1100px] w-full border border-blue-500 text-sm">
              <thead className="bg-gray-200 sticky top-0">
                <tr>
                  <th className="border p-2">
                    <input
                      type="checkbox"
                      checked={rows.length > 0 && rows.every((r) => r.selected)}
                      onChange={toggleSelectAll}
                      title="Select/Deselect All"
                    />
                  </th>
                  <th className="border p-2">S No</th>
                  <th className="border p-2">Lot No</th>
                  <th className="border p-2">Fabric Name</th>
                  <th className="border p-2">Shortage</th>
                  <th className="border p-2">Percentage</th>
                  <th className="border p-2">Roll</th>
                  <th className="border p-2">Weight</th>
                   <th className="border p-2">Received Weight</th>
                  <th className="border p-2">Knitting+Yarn Rate</th>
                </tr>
              </thead>

              <tbody>
                {rows.map((row, index) => (
                  <tr key={row.id} className={!row.selected ? "bg-gray-100" : ""}>
                    <td className="border p-2 text-center">
                      <input
                        type="checkbox"
                        checked={row.selected}
                        onChange={(e) => handleChange(row.id, "selected", e.target.checked)}
                      />
                    </td>

                    <td className="border p-2 text-center">{index + 1}</td>

                    <td className="border p-1">
                      <input
                        type="text"
                        value={row.lotNo}
                        readOnly
                        onClick={openLotModal}
                        className="border p-1 rounded w-full cursor-pointer hover:bg-gray-100 bg-gray-50"
                        placeholder="Click to select"
                      />
                    </td>

                    <td className="border p-1">
                      <input type="text" value={row.fabricName} readOnly className="border p-1 rounded w-full bg-gray-50" />
                    </td>

                    <td className="border p-1">
                      <input
                        type="text"
                        value={row.shortage}
                        onChange={(e) => handleChange(row.id, "shortage", e.target.value)}
                        className="border p-1 rounded w-full text-right"
                      />
                    </td>

                    <td className="border p-1">
                      <input
                        type="text"
                        value={row.percentage}
                        readOnly
                        className="border p-1 rounded w-full text-right bg-gray-50"
                      />
                    </td>

                    <td className="border p-1">
                      <input type="text" value={row.roll} readOnly className="border p-1 rounded w-full bg-gray-50 text-right" />
                    </td>

                    <td className="border p-1">
                      <input type="text" value={row.weight} readOnly className="border p-1 rounded w-full bg-gray-50 text-right" />
                    </td>

                     <td className="border p-1">
                       <input
                         type="text"
                         value={row.receivedWeight}
                         onChange={(e) => handleChange(row.id, "receivedWeight", e.target.value)}
                         className="border p-1 rounded w-full text-right"
                         placeholder="Received Weight"
                       />
                     </td>

                    <td className="border p-1">
                      <input
                        type="text"
                        value={row.knittingYarnRate}
                        readOnly
                        className="border p-1 rounded w-full bg-gray-50 font-semibold text-right"
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="flex justify-between mt-4">
            <div>
              <button onClick={addRow} className="px-4 py-2 bg-blue-500 text-white rounded mr-2 hover:bg-blue-600">
                Add
              </button>

              <button onClick={handleSave} disabled={isSaving} className={`px-4 py-2 text-white rounded mr-2 ${isSaving ? "bg-gray-400 cursor-not-allowed" : "bg-green-500 hover:bg-green-600"}`}>
                {editingId ? "Update" : "Save"}
              </button>

              <button onClick={resetForm} className="px-4 py-2 bg-orange-500 text-white rounded mr-2 hover:bg-orange-600">
                New Entry
              </button>

              <button onClick={openList} className="px-4 py-2 bg-yellow-500 text-white rounded mr-2 hover:bg-yellow-600">
                View List
              </button>

              <button onClick={handlePrint} className="px-4 py-2 bg-gray-600 text-white rounded mr-2 hover:bg-gray-700">
                Print
              </button>

              <button onClick={handleIssueTo} className="px-4 py-2 bg-purple-500 text-white rounded mr-2 hover:bg-purple-600">
                Issue To
              </button>
            </div>

            <div className="text-right font-semibold">
              <p>Selected: {selectedRows.length} rows</p>
              <p>Total Rolls: {totalRolls}</p>
              <p>Total Weight: {totalWeight.toFixed(3)}</p>
            </div>
          </div>
        </div>
      </div>

      {/* Party Modal */}
      {showPartyModal && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
          <div className="bg-white rounded-lg shadow-lg w-full max-w-2xl p-5">
            <h3 className="text-xl font-bold text-center mb-4">Select Party</h3>
            <input ref={partySearchInputRef}
              type="text"
              placeholder="Search party name..."
              value={partySearchText}
              onChange={(e) => setPartySearchText(e.target.value)}
              className="border p-2 rounded w-full mb-3"
            />
            <div className="overflow-auto max-h-96">
              <table className="w-full text-sm border">
                <thead className="bg-gray-200">
                  <tr>
                    <th className="border p-2">Serial No</th>
                    <th className="border p-2">Party Name</th>
                    <th className="border p-2">GST No</th>
                    <th className="border p-2">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredParties.map((p) => (
                    <tr key={p.id}>
                      <td className="border p-2">{p.serialNumber}</td>
                      <td className="border p-2">{p.partyName}</td>
                      <td className="border p-2">{p.gstNo}</td>
                      <td className="border p-2 text-center">
                        <button
                          onClick={() => selectParty(p)}
                          className="px-3 py-1 bg-green-500 text-white rounded hover:bg-green-600"
                        >
                          Select
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="flex justify-center mt-4">
              <button onClick={() => setShowPartyModal(false)} className="px-5 py-2 bg-gray-300 hover:bg-gray-400 rounded">
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Lot Modal */}
      {showLotModal && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
          <div className="bg-white rounded-lg shadow-lg w-full max-w-4xl p-5">
            <h3 className="text-xl font-bold text-center mb-4">Select Lot Numbers (Multiple Selection)</h3>

            <input ref={lotSearchInputRef}
              type="text"
              placeholder="Search lot number..."
              value={lotSearchText}
              onChange={(e) => setLotSearchText(e.target.value)}
              className="border p-2 rounded w-full mb-3"
            />

            <div className="overflow-auto max-h-96">
              <table className="w-full text-sm border">
                <thead className="bg-gray-200">
                  <tr>
                    <th className="border p-2 w-12">
                      <input
                        type="checkbox"
                        checked={filteredLots.length > 0 && selectedLotKeys.size === filteredLots.length}
                        onChange={(e) => {
                          if (e.target.checked) {
                            setSelectedLotKeys(new Set(filteredLots.map((l) => l.key)));
                          } else {
                            setSelectedLotKeys(new Set());
                          }
                        }}
                      />
                    </th>
                    <th className="border p-2">Lot No</th>
                    <th className="border p-2">Fabric Name</th>
                    <th className="border p-2">Shortage</th>
                    <th className="border p-2">Percentage</th>
                    <th className="border p-2">Rolls</th>
                    <th className="border p-2">Weight</th>
                    <th className="border p-2">Knitting Rate</th>
                    <th className="border p-2">Yarn Rate</th>
                    <th className="border p-2">Action</th>
                  </tr>
                </thead>

                <tbody>
                  {filteredLots.length === 0 ? (
                    <tr>
                      <td colSpan={10} className="border p-4 text-center text-gray-500">
                        No lot numbers found (or all lots already added)
                      </td>
                    </tr>
                  ) : (
                    filteredLots.map((lot) => (
                      <tr key={lot.key}>
                        <td className="border p-2 text-center">
                          <input
                            type="checkbox"
                            checked={selectedLotKeys.has(lot.key)}
                            onChange={() => toggleLotSelection(lot.key)}
                          />
                        </td>
                        <td className="border p-2">{lot.fabricLotNo}</td>
                        <td className="border p-2">{lot.fabrication}</td>
                        <td className="border p-2 text-right">{String(lot.shortage ?? "")}</td>
                        <td className="border p-2 text-right">{String(lot.percentage ?? "")}</td>
                        <td className="border p-2 text-right">{lot.rolls}</td>
                        <td className="border p-2 text-right">{Number(lot.weight || 0).toFixed(3)}</td>
                        <td className="border p-2 text-right">{lot.knittingRate}</td>
                        <td className="border p-2 text-right">{lot.yarnRate}</td>
                        <td className="border p-2 text-center"><button type="button" onClick={() => { setRemovedLotKeys(prev => new Set(prev).add(lot.key)); setSelectedLotKeys(prev => { const n = new Set(prev); n.delete(lot.key); return n; }); }} className="px-2 py-1 bg-red-600 text-white rounded">Remove</button></td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            <div className="flex justify-center gap-3 mt-4">
              <button onClick={addSelectedLots} className="px-5 py-2 bg-green-500 text-white rounded hover:bg-green-600">
                Add Selected ({selectedLotKeys.size})
              </button>
              <button
                onClick={() => {
                  setShowLotModal(false);
                  setSelectedLotKeys(new Set());
                }}
                className="px-5 py-2 bg-gray-300 hover:bg-gray-400 rounded"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* List Modal */}
      {showList && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
          <div className="bg-white rounded-lg shadow-lg w-full max-w-5xl p-5 flex flex-col max-h-[90vh]">
            <h3 className="text-xl font-bold text-center mb-4">Dyeing Outward List</h3>

            <input ref={listSearchInputRef}
              placeholder="Search by Challan No, Party Name or Lot Number"
              className="border p-2 rounded w-full mb-3"
              value={searchText}
              onChange={(e) => {
                setSearchText(e.target.value);
                setListPage(0);
              }}
            />

            <div className="overflow-auto flex-1">
              <table className="w-full text-sm border">
                <thead className="bg-gray-200 sticky top-0">
                  <tr>
                    <th className="border p-2">#</th>
                    <th className="border p-2">Challan No</th>
                    <th className="border p-2">Date</th>
                    <th className="border p-2">Party Name</th>
                    <th className="border p-2">Lot Number</th>
                    <th className="border p-2">Fabric Name</th>
                    <th className="border p-2">Roll</th>
                    <th className="border p-2">Weight</th>
                    <th className="border p-2">Received Weight</th>
                    <th className="border p-2">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {dyeingList
                    .map((dyeing, index) => {
                      const allLots = listLotDetails[dyeing.id] || [];
                      const query = searchText.trim().toLowerCase();
                      const challanOrPartyMatches =
                        String(dyeing.challanNo || "").toLowerCase().includes(query) ||
                        String(dyeing.partyName || "").toLowerCase().includes(query);

                      // If the search matches challan/party, show every lot in that
                      // challan. If it matches a lot number, show only matching lots
                      // while keeping the challan as a single row.
                      const visibleLots = !query || challanOrPartyMatches
                        ? allLots
                        : allLots.filter((lot) =>
                            String(lot.lotNo || "").toLowerCase().includes(query)
                          );

                      return {
                        dyeing,
                        index,
                        visibleLots,
                        shouldShow:
                          !query ||
                          challanOrPartyMatches ||
                          visibleLots.length > 0,
                      };
                    })
                    .filter((item) => item.shouldShow)
                    .map(({ dyeing, index, visibleLots }) => (
                      <tr key={dyeing.id}>
                        <td className="border p-2 text-center">
                          {listPage * 20 + index + 1}
                        </td>
                        <td className="border p-2 align-top">{dyeing.challanNo || "-"}</td>
                        <td className="border p-2 align-top">{dyeing.dated || "-"}</td>
                        <td className="border p-2 align-top">{dyeing.partyName || "-"}</td>
                        <td className="border p-2 font-medium align-top">
                          <div className="flex flex-col">
                            {visibleLots.length > 0
                              ? visibleLots.map((lot, lotIndex) => (
                                  <div
                                    key={`${dyeing.id}-lot-${lotIndex}`}
                                    className={`h-7 leading-7 whitespace-nowrap ${lotIndex > 0 ? "border-t" : ""}`}
                                  >
                                    {lot.lotNo || "-"}
                                  </div>
                                ))
                              : "-"}
                          </div>
                        </td>
                        <td className="border p-2 align-top">
                          <div className="flex flex-col">
                            {visibleLots.length > 0
                              ? visibleLots.map((lot, lotIndex) => (
                                  <div
                                    key={`${dyeing.id}-fabric-${lotIndex}`}
                                    className={`h-7 leading-7 whitespace-nowrap ${lotIndex > 0 ? "border-t" : ""}`}
                                  >
                                    {lot.fabricName || "-"}
                                  </div>
                                ))
                              : "-"}
                          </div>
                        </td>
                        <td className="border p-2 text-right align-top">
                          <div className="flex flex-col">
                            {visibleLots.length > 0
                              ? visibleLots.map((lot, lotIndex) => (
                                  <div
                                    key={`${dyeing.id}-roll-${lotIndex}`}
                                    className={`h-7 leading-7 whitespace-nowrap ${lotIndex > 0 ? "border-t" : ""}`}
                                  >
                                    {lot.roll ?? "-"}
                                  </div>
                                ))
                              : "-"}
                          </div>
                        </td>
                        <td className="border p-2 text-right align-top">
                          <div className="flex flex-col">
                            {visibleLots.length > 0
                              ? visibleLots.map((lot, lotIndex) => (
                                  <div
                                    key={`${dyeing.id}-weight-${lotIndex}`}
                                    className={`h-7 leading-7 whitespace-nowrap ${lotIndex > 0 ? "border-t" : ""}`}
                                  >
                                    {lot.weight == null || lot.weight === ""
                                      ? "-"
                                      : Number.isFinite(Number(lot.weight))
                                        ? Number(lot.weight).toFixed(3)
                                        : lot.weight}
                                  </div>
                                ))
                              : "-"}
                          </div>
                        </td>
                        <td className="border p-2 text-right align-top">
                          <div className="flex flex-col">
                            {visibleLots.length > 0
                              ? visibleLots.map((lot, lotIndex) => (
                                  <div
                                    key={`${dyeing.id}-received-weight-${lotIndex}`}
                                    className={`h-7 leading-7 whitespace-nowrap ${lotIndex > 0 ? "border-t" : ""}`}
                                  >
                                    {lot.receivedWeight == null || lot.receivedWeight === ""
                                      ? "-"
                                      : Number.isFinite(Number(lot.receivedWeight))
                                        ? Number(lot.receivedWeight).toFixed(3)
                                        : lot.receivedWeight}
                                  </div>
                                ))
                              : "-"}
                          </div>
                        </td>
                        <td className="border p-2 text-center whitespace-nowrap">
                          <button
                            onClick={() => handleEdit(dyeing.id)}
                            className="px-3 py-1 bg-blue-500 text-white rounded hover:bg-blue-600 mr-2"
                          >
                            Edit
                          </button>
                          <button
                            onClick={() => handleDelete(dyeing.id)}
                            className="px-3 py-1 bg-red-500 text-white rounded hover:bg-red-600"
                          >
                            Delete
                          </button>
                        </td>
                      </tr>
                    ))}
                  {listLoading || listDetailsLoading ? (
                    <tr>
                      <td colSpan={10} className="border p-4 text-center text-gray-500">
                        Loading Dyeing Outward entries and lot details...
                      </td>
                    </tr>
                  ) : listError ? (
                    <tr>
                      <td colSpan={9} className="border p-4 text-center text-red-600">
                        {listError}
                      </td>
                    </tr>
                  ) : dyeingList.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="border p-4 text-center text-gray-500">
                        No records found
                      </td>
                    </tr>
                  ) : null}
                </tbody>
              </table>
            </div>

            <div className="flex items-center justify-between mt-3 text-sm">
              <span>
                Page {listTotalPages === 0 ? 0 : listPage + 1} of {listTotalPages}
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={listPage === 0 || listLoading}
                  onClick={() => setListPage((page) => Math.max(0, page - 1))}
                  className="px-3 py-1 border rounded disabled:opacity-50"
                >
                  Previous
                </button>
                <button
                  type="button"
                  disabled={listPage + 1 >= listTotalPages || listLoading}
                  onClick={() => setListPage((page) => page + 1)}
                  className="px-3 py-1 border rounded disabled:opacity-50"
                >
                  Next
                </button>
              </div>
            </div>

            <div className="flex justify-center mt-4">
              <button onClick={() => setShowList(false)} className="px-5 py-2 bg-gray-300 hover:bg-gray-400 rounded">
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </Dashboard>
  );
};

export default DyeingOutward;
