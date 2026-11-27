"use client";

import type React from "react";
import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import Dashboard from "../../Dashboard";
import Swal from "sweetalert2";
import api from "../../../api/axiosInstance";

interface ReceiptRow {
  id: number;
  fabricLotNo: string;
  fabric: string;
  rolls: string;
  weight: string;
  receivedWeight: string;

  shortage: string;
  percentage: string;

  knittingYarnRate: string;
  dyeingRate: string;
  amount: string;

  selected: boolean;
}

// Lot numbers can repeat across different fabrics; treat the lot+fabric pair
// as the identity for duplicate checks and availability.
const normalizePartyKey = (value: unknown) =>
  String(value ?? "").trim().replace(/\s+/g, " ").toUpperCase();

const makeLotFabricKey = (lotNo: unknown, fabricName: unknown) =>
  `${String(lotNo ?? "").trim().toUpperCase()}::${String(fabricName ?? "").trim().replace(/\s+/g, " ").toUpperCase()}`;

const DyeingInward: React.FC = () => {
  const navigate = useNavigate();

  const [rows, setRows] = useState<ReceiptRow[]>([]);
  const [transferToStock, setTransferToStock] = useState(false);

  const [partyList, setPartyList] = useState<any[]>([]);
  const [partyName, setPartyName] = useState<string>("");
  const [showPartyModal, setShowPartyModal] = useState(false);
  const [partySearchText, setPartySearchText] = useState("");
  const partySearchInputRef = useRef<HTMLInputElement>(null);

  const [dyeingOutwardList, setDyeingOutwardList] = useState<any[]>([]);
  const [filteredDyeingOutwardList, setFilteredDyeingOutwardList] = useState<
    any[]
  >([]);
  const [showLotModal, setShowLotModal] = useState(false);
  const [lotSearchText, setLotSearchText] = useState("");
  const lotSearchInputRef = useRef<HTMLInputElement>(null);
  const [, setCurrentRowId] = useState<number | null>(null);
  const [selectedLots, setSelectedLots] = useState<Set<string>>(new Set());
  const [removedLotKeys, setRemovedLotKeys] = useState<Set<string>>(new Set());

  const [dated, setDated] = useState("");
  const [challanNo, setChallanNo] = useState("");
  const [vehicleNo, setVehicleNo] = useState("");
  const [through, setThrough] = useState("");
  const [narration, setNarration] = useState("");

  const [showList, setShowList] = useState(false);
  const [dyeingInwardList, setDyeingInwardList] = useState<any[]>([]);
  const [searchText, setSearchText] = useState("");
  const listSearchInputRef = useRef<HTMLInputElement>(null);
  const [editingId, setEditingId] = useState<number | null>(null);

  const [savedRecords, setSavedRecords] = useState<any[]>([]);
  const savingRef = useRef(false);
  const [isSaving, setIsSaving] = useState(false);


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
    loadParties();
  }, []);

  const loadParties = () => {
    api
      .get("/party/category/Dyeing")
      .then((r) => setPartyList(Array.isArray(r.data) ? r.data : []))
      .catch(() => Swal.fire("Error", "Failed to load parties", "error"));
  };

  const loadDyeingOutwardLots = useCallback(async () => {
    try {
      const [outwardResponse, inwardResponse, settlementResponse] = await Promise.all([
        api.get("/dyeing-outward"),
        api.get("/dyeing-inward"),
        api.get("/dyeing-outstanding-settlements"),
      ]);

      const outwardRecords = Array.isArray(outwardResponse.data) ? outwardResponse.data : [];
      const inwardRecords = Array.isArray(inwardResponse.data) ? inwardResponse.data : [];
      const settlementRecords = Array.isArray(settlementResponse.data) ? settlementResponse.data : [];

      // When editing an inward challan, exclude its own quantities from the
      // received total so its lots can be selected again without double-counting.
      const receivedByLot = new Map<string, number>();
      inwardRecords.forEach((record: any) => {
        if (editingId != null && Number(record.id) === Number(editingId)) return;
        (Array.isArray(record.rows) ? record.rows : []).forEach((row: any) => {
          const lotNo = String(row.fabricLotNo || row.lotNo || "").trim();
          const fabricName = row.fabric || row.fabricName || "";
          const key = `${normalizePartyKey(record.partyName)}::${makeLotFabricKey(lotNo, fabricName)}`;
          if (!lotNo) return;
          const received = Number.parseFloat(String(row.receivedWeight ?? "")) || 0;
          receivedByLot.set(key, (receivedByLot.get(key) || 0) + received);
        });
      });

      // Settled outstanding quantities also consume the outward balance.
      // Use the same party + lot + fabric identity as the inward lot grouping.
      const settledByLot = new Map<string, number>();
      settlementRecords.forEach((settlement: any) => {
        const lotNo = String(settlement.lotNo || settlement.fabricLotNo || "").trim();
        const fabricName = settlement.itemName || settlement.fabric || settlement.fabricName || "";
        if (!lotNo) return;
        const key = `${normalizePartyKey(settlement.partyName)}::${makeLotFabricKey(lotNo, fabricName)}`;
        const settledWeight = Number.parseFloat(String(settlement.settledWeight ?? "")) || 0;
        settledByLot.set(key, (settledByLot.get(key) || 0) + settledWeight);
      });

      // Group repeated outward rows for the same party + lot + fabric so
      // partial inward receipts and settlements share one common pending balance.
      const groupedLots = new Map<string, any>();
      outwardRecords.forEach((dyeing: any) => {
        if (!Array.isArray(dyeing.rows)) return;

        dyeing.rows.forEach((row: any) => {
          const lotNo = String(row.lotNo || row.fabricLotNo || "").trim();
          const fabricName = row.fabricName || row.fabric || "";
          if (!lotNo) return;

          const key = `${normalizePartyKey(dyeing.partyName)}::${makeLotFabricKey(lotNo, fabricName)}`;
          const outwardWeight = Number.parseFloat(String(row.weight ?? "")) || 0;
          const rolls = Number.parseFloat(String(row.roll ?? row.rolls ?? "")) || 0;
          const existing = groupedLots.get(key);

          if (existing) {
            existing.weight += outwardWeight;
            existing.rolls += rolls;
            existing.knittingYarnRate = Number(row.knittingYarnRate) || existing.knittingYarnRate;
          } else {
            groupedLots.set(key, {
              selectionKey: key,
              fabricLotNo: lotNo,
              fabricName,
              rolls,
              weight: outwardWeight,
              knittingYarnRate: Number(row.knittingYarnRate) || 0,
              partyName: dyeing.partyName || "",
              shortage: row.shortage ?? "",
              percentage: row.percentage ?? "",
            });
          }
        });
      });

      const lots = Array.from(groupedLots.values()).flatMap((lot: any) => {
        const key = `${normalizePartyKey(lot.partyName)}::${makeLotFabricKey(lot.fabricLotNo, lot.fabricName)}`;
        const totalReceived = receivedByLot.get(key) || 0;
        const totalSettled = settledByLot.get(key) || 0;
        const pendingWeight = Math.max(
          0,
          Number((lot.weight - totalReceived - totalSettled).toFixed(3))
        );

        // Fully received or fully settled lots are hidden. Partial lots show only their balance.
        if (pendingWeight <= 0.0001) return [];

        return [{
          ...lot,
          weight: pendingWeight,
          receivedWeight: pendingWeight,
          pendingWeight,
          totalOutwardWeight: lot.weight,
          totalReceivedWeight: totalReceived,
          totalSettledWeight: totalSettled,
          rolls: lot.rolls,
        }];
      });

      setDyeingOutwardList(lots);
    } catch (err) {
      console.error("Error loading Dyeing Outward/Inward lots:", err);
      Swal.fire("Error", "Failed to load lot numbers", "error");
    }
  }, [editingId]);

  useEffect(() => {
    void loadDyeingOutwardLots();
  }, [loadDyeingOutwardLots]);

  useEffect(() => {
    if (partyName) {
      const filtered = dyeingOutwardList.filter(
        (lot) => lot.partyName === partyName
      );
      setFilteredDyeingOutwardList(filtered);
    } else {
      setFilteredDyeingOutwardList(dyeingOutwardList);
    }
  }, [partyName, dyeingOutwardList]);

  // ✅ keep existing sessionStorage prefill from DyeingOutward (already in your code)
  useEffect(() => {
    const storedData = sessionStorage.getItem("dyeingOutwardData");
    if (!storedData) return;

    try {
      const outwardData = JSON.parse(storedData);

      setPartyName(outwardData.dyeingPartyName || "");
      setDated(outwardData.dyeingDate || "");
      setChallanNo(outwardData.dyeingChallanNo || "");

      const inwardRows: ReceiptRow[] = (outwardData.dyeingRows || []).map(
        (row: any, idx: number) => ({
          id: Date.now() + idx,
          fabricLotNo: row.lotNo || "",
          fabric: row.fabricName || "",
          rolls: String(row.roll ?? ""),
          weight: String(row.weight ?? ""),
          receivedWeight: String(row.receivedWeight ?? row.weight ?? ""),
          shortage: String(row.shortage ?? ""),
          percentage: String(row.percentage ?? ""),
          knittingYarnRate: String(row.knittingYarnRate ?? ""),
          dyeingRate: "",
          amount: "",
          selected: true,
        })
      );

      setRows(inwardRows);
    } catch (error) {
      console.error("Error retrieving outward data:", error);
    } finally {
      sessionStorage.removeItem("dyeingOutwardData");
    }
  }, []);

  const addRow = useCallback(() => {
    setRows((prev) => [
      ...prev,
      {
        id: Date.now() + prev.length,
        fabricLotNo: "",
        fabric: "",
        rolls: "",
        weight: "",
        receivedWeight: "",
        shortage: "",
        percentage: "",
        knittingYarnRate: "",
        dyeingRate: "",
        amount: "",
        selected: true,
      },
    ]);
  }, []);

  useEffect(() => {
    if (rows.length === 0) addRow();
  }, [addRow, rows.length]);

  // Shortage / Percentage formula:
  // Percentage -> Shortage = Weight * Percentage / 100
  // Shortage   -> Percentage = Shortage * 100 / Weight
  const handleChange = (
    id: number,
    field: keyof ReceiptRow,
    value: string | boolean
  ) => {
    const updatedRows = rows.map((r) => {
      if (r.id !== id) return r;

      const updatedRow: ReceiptRow = { ...r, [field]: value as any };

      const weight = Number.parseFloat(updatedRow.weight) || 0;

      // Received Weight <-> Shortage <-> Percentage
      // Weight 100, Received 97 -> Shortage 3, Percentage 3%
      // Weight 100, Shortage 3 -> Received 97, Percentage 3%
      // Weight 100, Percentage 3 -> Shortage 3, Received 97
      if (field === "receivedWeight") {
        const receivedWeight = Number.parseFloat(String(value));

        if (weight > 0 && Number.isFinite(receivedWeight)) {
          const shortage = weight - receivedWeight;
          updatedRow.shortage = String(Number(shortage.toFixed(3)));
          updatedRow.percentage = String(
            Number(((shortage * 100) / weight).toFixed(4))
          );
        } else {
          updatedRow.shortage = "";
          updatedRow.percentage = "";
        }
      }

      if (field === "percentage") {
        const percentage = Number.parseFloat(String(value));

        if (weight > 0 && Number.isFinite(percentage)) {
          const shortage = (weight * percentage) / 100;
          updatedRow.shortage = String(Number(shortage.toFixed(3)));
          updatedRow.receivedWeight = String(
            Number((weight - shortage).toFixed(3))
          );
        } else {
          updatedRow.shortage = "";
          updatedRow.receivedWeight = "";
        }
      }

      if (field === "shortage") {
        const shortage = Number.parseFloat(String(value));

        if (weight > 0 && Number.isFinite(shortage)) {
          updatedRow.receivedWeight = String(
            Number((weight - shortage).toFixed(3))
          );
          updatedRow.percentage = String(
            Number(((shortage * 100) / weight).toFixed(4))
          );
        } else {
          updatedRow.receivedWeight = "";
          updatedRow.percentage = "";
        }
      }

      if (field === "weight" && updatedRow.receivedWeight !== "") {
        const receivedWeight = Number.parseFloat(updatedRow.receivedWeight);

        if (weight > 0 && Number.isFinite(receivedWeight)) {
          const shortage = weight - receivedWeight;
          updatedRow.shortage = String(Number(shortage.toFixed(3)));
          updatedRow.percentage = String(
            Number(((shortage * 100) / weight).toFixed(4))
          );
        }
      }

      // Amount is always based on the actual received quantity, never the
      // original/outstanding weight.
      const receivedForAmount = Number.parseFloat(updatedRow.receivedWeight) || 0;
      const dyeingRate = Number.parseFloat(updatedRow.dyeingRate) || 0;
      updatedRow.amount = (receivedForAmount * dyeingRate).toFixed(2);

      return updatedRow;
    });

    setRows(updatedRows);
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
    setSelectedLots(new Set());
    setCurrentRowId(null);
  };

  const openLotModal = (rowId: number) => {
    if (!partyName.trim()) {
      Swal.fire("Select Party", "Please select a Dyeing Party before selecting lot numbers.", "warning");
      return;
    }
    setCurrentRowId(rowId);
    setShowLotModal(true);
    setLotSearchText("");
  };

  const toggleLotSelection = (selectionKey: string) => {
    const newSelected = new Set(selectedLots);
    if (newSelected.has(selectionKey)) newSelected.delete(selectionKey);
    else newSelected.add(selectionKey);
    setSelectedLots(newSelected);
  };

  const addSelectedLots = () => {
    if (selectedLots.size === 0) {
      Swal.fire("Warning", "Please select at least one lot", "warning");
      return;
    }

    const lotsToAdd = filteredDyeingOutwardList.filter((lot) =>
      selectedLots.has(lot.selectionKey)
    );

    const newRows: ReceiptRow[] = lotsToAdd.map((lot) => ({
      id: Date.now() + Math.random(),
      fabricLotNo: lot.fabricLotNo,
      fabric: lot.fabricName,
      rolls: String(lot.rolls),
      weight: String(lot.weight),
      receivedWeight: String(lot.receivedWeight ?? lot.weight ?? ""),
      shortage: "0",
      percentage: "0",
      knittingYarnRate: String(lot.knittingYarnRate),
      dyeingRate: "",
      amount: "",
      selected: true,
    }));

    setRows((prev) => {
      const nonEmptyRows = prev.filter((r) => r.fabricLotNo.trim() !== "");
      return [...newRows, ...nonEmptyRows];
    });

    setShowLotModal(false);
    setSelectedLots(new Set());
    setCurrentRowId(null);
  };

  const filteredParties = partyList.filter((p) =>
    (p.partyName || "")
      .toLowerCase()
      .includes(partySearchText.toLowerCase())
  );

  const filteredLots = filteredDyeingOutwardList.filter((lot) => {
    const lotNo = String(lot.fabricLotNo || "").trim();
    const lotFabricKey = makeLotFabricKey(lotNo, lot.fabricName);
    const alreadyInCurrentForm = rows.some(
      (row) => makeLotFabricKey(row.fabricLotNo, row.fabric) === lotFabricKey
    );
    return (
      lotNo &&
      !removedLotKeys.has(lot.selectionKey) &&
      !alreadyInCurrentForm &&
      lotNo.toLowerCase().includes(lotSearchText.toLowerCase())
    );
  });

  const handleSave = async () => {
    if (savingRef.current) return;

    const selectedRows = rows.filter((r) => r.selected);
    if (!partyName || !dated || selectedRows.length === 0) {
      await Swal.fire(
        "Error",
        "Please fill all required fields and select at least one row!",
        "error"
      );
      return;
    }

    const invalidReceivedRow = selectedRows.find((r) => {
      const available = Number.parseFloat(r.weight) || 0;
      const received = Number.parseFloat(r.receivedWeight) || 0;
      return received < 0 || received - available > 0.0001;
    });
    if (invalidReceivedRow) {
      await Swal.fire(
        "Invalid Received Weight",
        `Received Weight for lot ${invalidReceivedRow.fabricLotNo} cannot be greater than its pending Weight.`,
        "warning"
      );
      return;
    }

    const lotFabricKeys = selectedRows
      .filter((r) => String(r.fabricLotNo || "").trim())
      .map((r) => makeLotFabricKey(r.fabricLotNo, r.fabric));
    if (new Set(lotFabricKeys).size !== lotFabricKeys.length) {
      await Swal.fire(
        "Duplicate Lot + Fabric",
        "The same lot number and fabric combination is selected more than once. Different fabrics may use the same lot number.",
        "warning"
      );
      return;
    }

    savingRef.current = true;
    setIsSaving(true);

    const payload = {
      dated,
      partyName,
      challanNo,
      transferToStock,
      vehicleNo,
      through,
      narration,
      rows: selectedRows
        .filter((r) => String(r.fabricLotNo || "").trim() !== "")
        .map((r) => ({
        fabricLotNo: r.fabricLotNo,
        fabric: r.fabric,
        rolls: r.rolls,
        weight: r.weight,
        receivedWeight: r.receivedWeight,
        shortage: r.shortage,
        percentage: r.percentage,
        knittingYarnRate: r.knittingYarnRate,
        dyeingRate: r.dyeingRate,
        amount: r.amount,
      })),
    };

    try {
      if (editingId) {
        await api.put(`/dyeing-inward/${editingId}`, payload);
        await Swal.fire("Success", "Dyeing inward updated!", "success");
      } else {
        await api.post("/dyeing-inward", payload);
        await Swal.fire("Success", "Dyeing inward saved!", "success");
      }

      setEditingId(null);
      await loadSavedRecords();
      await loadDyeingOutwardLots();
    } catch (err: any) {
      console.error("Save Error:", err);
      await Swal.fire(
        "Error",
        err.response?.data?.message || "Failed to save record",
        "error"
      );
    } finally {
      savingRef.current = false;
      setIsSaving(false);
    }
  };

  const loadSavedRecords = async () => {
    try {
      const res = await api.get("/dyeing-inward");
      const data = Array.isArray(res.data) ? res.data : [];
      data.sort((a: any, b: any) => {
        const timeA = new Date(a.createdAt || a.updatedAt || 0).getTime() || 0;
        const timeB = new Date(b.createdAt || b.updatedAt || 0).getTime() || 0;
        if (timeA !== timeB) return timeB - timeA;
        return (Number(b.id) || 0) - (Number(a.id) || 0);
      });
      setSavedRecords(data);
    } catch (err) {
      console.error("Error loading saved records:", err);
    }
  };

  const resetForm = () => {
    setRows([]);
    addRow();
    setPartyName("");
    setDated("");
    setChallanNo("");
    setVehicleNo("");
    setThrough("");
    setNarration("");
    setTransferToStock(false);
    setEditingId(null);
    setSelectedLots(new Set());
  };

  const openList = async () => {
    try {
      const res = await api.get("/dyeing-inward");
      const data = Array.isArray(res.data) ? res.data : [];
      data.sort((a: any, b: any) => {
        const timeA = new Date(a.createdAt || a.updatedAt || 0).getTime() || 0;
        const timeB = new Date(b.createdAt || b.updatedAt || 0).getTime() || 0;
        if (timeA !== timeB) return timeB - timeA;
        return (Number(b.id) || 0) - (Number(a.id) || 0);
      });
      setDyeingInwardList(data);
      setShowList(true);
    } catch (err) {
      console.error("Load List Error:", err);
      Swal.fire("Error", "Failed to load list", "error");
    }
  };

  const handleEdit = async (id: number) => {
    try {
      const res = await api.get(`/dyeing-inward/${id}`);
      const inward = res.data;

      setDated(inward.dated || "");
      setPartyName(inward.partyName || "");
      setChallanNo(inward.challanNo || "");
      setTransferToStock(inward.transferToStock || false);
      setVehicleNo(inward.vehicleNo || "");
      setThrough(inward.through || "");
      setNarration(inward.narration || "");
      setEditingId(id);

      const mapped: ReceiptRow[] = (inward.rows || []).map(
        (r: any, i: number) => ({
          id: Date.now() + i,
          fabricLotNo: r.fabricLotNo || "",
          fabric: r.fabric || "",
          rolls: r.rolls || "",
          weight: r.weight || "",
          receivedWeight: String(r.receivedWeight ?? ""),
          shortage: String(r.shortage ?? ""),
          percentage: String(r.percentage ?? ""),
          knittingYarnRate: r.knittingYarnRate || "",
          dyeingRate: r.dyeingRate || "",
          amount: (
            (Number.parseFloat(String(r.receivedWeight ?? "")) || 0) *
            (Number.parseFloat(String(r.dyeingRate ?? "")) || 0)
          ).toFixed(2),
          selected: true,
        })
      );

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
        await api.delete(`/dyeing-inward/${id}`);
        setDyeingInwardList((prev) => prev.filter((x) => x.id !== id));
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

    const totalRolls = selectedRows.reduce(
      (sum, r) => sum + (Number.parseFloat(r.rolls) || 0),
      0
    );
    const totalWeight = selectedRows.reduce(
      (sum, r) => sum + (Number.parseFloat(r.weight) || 0),
      0
    );
    const totalAmount = selectedRows.reduce(
      (sum, r) => sum + (Number.parseFloat(r.amount) || 0),
      0
    );

    const html = `
      <html>
        <head>
          <title>Dyeing Inward - ${challanNo}</title>
          <style>
            body { font-family: Arial; margin: 20px; }
            table { border-collapse: collapse; width: 100%; margin-top: 10px; }
            th, td { border: 1px solid #555; padding: 6px; text-align: center; font-size: 11px; }
            th { background-color: #f0f0f0; }
            h2 { text-align: center; }
            .info { margin: 10px 0; }
            .totals { margin-top: 20px; font-weight: bold; }
          </style>
        </head>
        <body>
          <h2>Dyeing Receipt/Inward</h2>
          <div class="info">
            <p><b>Date:</b> ${dated}</p>
            <p><b>Party:</b> ${partyName}</p>
            <p><b>Challan No:</b> ${challanNo}</p>
            <p><b>Vehicle No:</b> ${vehicleNo}</p>
            <p><b>Through:</b> ${through}</p>
            <p><b>Narration:</b> ${narration}</p>
          </div>
          <table>
            <thead>
              <tr>
                <th>#</th>
                <th>Fabric Lot No</th>
                <th>Fabric</th>
                <th>Rolls</th>
                <th>Weight</th>
                <th>Received Weight</th>
                <th>Shortage</th>
                <th>%</th>
                <th>Knitting+Yarn Rate</th>
                <th>Dyeing Rate</th>
                <th>Amount</th>
              </tr>
            </thead>
            <tbody>
              ${selectedRows
                .map(
                  (r, i) => `
                <tr>
                  <td>${i + 1}</td>
                  <td>${r.fabricLotNo}</td>
                  <td>${r.fabric}</td>
                  <td>${r.rolls}</td>
                  <td>${r.weight}</td>
                  <td>${r.receivedWeight}</td>
                  <td>${r.shortage}</td>
                  <td>${r.percentage}</td>
                  <td>${r.knittingYarnRate}</td>
                  <td>${r.dyeingRate}</td>
                  <td>${r.amount}</td>
                </tr>
              `
                )
                .join("")}
            </tbody>
          </table>
          <div class="totals">
            <p>Total Rolls: ${totalRolls}</p>
            <p>Total Weight: ${totalWeight.toFixed(3)}</p>
            <p>Total Amount: ₹${totalAmount.toFixed(2)}</p>
          </div>
          <script>window.print(); window.onafterprint = function(){ window.close(); }</script>
        </body>
      </html>
    `;
    printWindow.document.write(html);
    printWindow.document.close();
  };

  // ✅✅ FIXED: Issue To -> Finishing Outward with rows (shortage/percentage included)
  const handleIssueTo = async () => {
    const selectedRowsToSend = rows
      .filter((r) => r.selected)
      .map((r) => ({
        fabricLotNo: r.fabricLotNo,
        fabric: r.fabric,
        rolls: r.rolls,
        weight: r.weight,
        shortage: r.shortage,
        percentage: r.percentage,
        knittingYarnRate: r.knittingYarnRate,
        dyeingRate: r.dyeingRate,
      }));

    if (selectedRowsToSend.length === 0) {
      Swal.fire("Warning", "Please select at least one row", "warning");
      return;
    }

    const normalize = (value: unknown) =>
      String(value ?? "").trim().replace(/\s+/g, " ").toUpperCase();
    const makeIssueKey = (_party: unknown, lot: unknown, fabric: unknown) =>
      `${normalize(lot)}|${normalize(fabric)}`;
    const selectedIssueKeys = Array.from(new Set(
      selectedRowsToSend
        .map((row) => makeIssueKey(partyName, row.fabricLotNo, row.fabric))
        .filter((key) => key.split("|")[0] !== "")
    ));

    const historyKey = "dyeingInwardIssuedToFinishingOutwardLotHistory";
    let issueHistory = new Set<string>();
    try {
      const parsed = JSON.parse(localStorage.getItem(historyKey) || "[]");
      if (Array.isArray(parsed)) {
        parsed.forEach((entry: any) => {
          // New entries are lot+fabric keys. Ignore legacy lot-only
          // strings because they cannot safely distinguish different fabrics.
          if (typeof entry === "string" && entry.includes("|")) issueHistory.add(entry);
          else if (entry && typeof entry === "object") {
            issueHistory.add(makeIssueKey("", entry.lotNo, entry.fabricName));
          }
        });
      }
    } catch {
      issueHistory = new Set<string>();
    }

    // Also check records already saved in Finishing Outward after refresh.
    const savedFinishingLots = new Set<string>();
    try {
      const finishingResponse = await api.get("/finishing-outwards");
      const finishingRecords = Array.isArray(finishingResponse.data) ? finishingResponse.data : [];
      finishingRecords.forEach((record: any) => {
        (Array.isArray(record.rows) ? record.rows : []).forEach((row: any) => {
          const key = makeIssueKey(
            "",
            row.lotNo || row.fabricLotNo,
            row.itemName || row.item || row.fabric || row.fabricName
          );
          if (key.split("|")[0]) savedFinishingLots.add(key);
        });
      });
    } catch (error) {
      console.error("Could not check saved Finishing Outward lots:", error);
    }

    const alreadyIssuedKeys = selectedIssueKeys.filter(
      (key) => issueHistory.has(key) || savedFinishingLots.has(key)
    );
    const alreadyIssuedNames = alreadyIssuedKeys.map((key) => {
      const parts = key.split("|");
      return `${parts[0]} (${parts[1] || "Fabric not specified"})`;
    });

    const result = alreadyIssuedKeys.length
      ? await Swal.fire({
          title: "Lot + Fabric Already Issued",
          html: `These lot/fabric combinations were issued to Finishing Outward before:<br><b>${alreadyIssuedNames.join(", ")}</b><br><br>Do you want to issue them again?`,
          icon: "warning",
          showCancelButton: true,
          confirmButtonText: "Yes, Issue Again",
          cancelButtonText: "Cancel",
          confirmButtonColor: "#d97706",
        })
      : await Swal.fire({
          title: "Issue To",
          text: "Go to Finishing Outward with selected rows?",
          icon: "question",
          showCancelButton: true,
          confirmButtonText: "Finishing Outward",
          cancelButtonText: "Cancel",
        });

    if (!result.isConfirmed) return;

    localStorage.setItem(
      historyKey,
      JSON.stringify(Array.from(new Set(Array.from(issueHistory).concat(selectedIssueKeys))))
    );

    // fallback store
    sessionStorage.setItem(
      "fromDyeingInwardToFinishingOutward",
      JSON.stringify({ rows: selectedRowsToSend })
    );

    navigate("/knitting/finishing/outward-challan", {
      state: {
        fromDyeingInward: {
          rows: selectedRowsToSend,
        },
      },
    });
  };

  const normalizedListSearch = searchText.trim().toLowerCase();
  const filteredList = Array.isArray(dyeingInwardList)
    ? dyeingInwardList.filter((record) => {
        if (!normalizedListSearch) return true;

        const challanMatches = String(record.challanNo || "")
          .toLowerCase()
          .includes(normalizedListSearch);
        const partyMatches = String(record.partyName || "")
          .toLowerCase()
          .includes(normalizedListSearch);
        const lotMatches = (Array.isArray(record.rows) ? record.rows : []).some(
          (row: any) =>
            String(row.fabricLotNo || "").toLowerCase().includes(normalizedListSearch)
        );

        return challanMatches || partyMatches || lotMatches;
      })
    : [];

  const selectedRows = rows.filter((r) => r.selected);
  const totalRolls = selectedRows.reduce(
    (sum, r) => sum + (Number.parseFloat(r.rolls) || 0),
    0
  );
  const totalWeight = selectedRows.reduce(
    (sum, r) => sum + (Number.parseFloat(r.weight) || 0),
    0
  );
  const totalAmount = selectedRows.reduce(
    (sum, r) => sum + (Number.parseFloat(r.amount) || 0),
    0
  );

  useEffect(() => {
    loadSavedRecords();
  }, []);

  return (
    <Dashboard>
      <div className="p-2 bg-gray-100">
        <div className="bg-white p-3 rounded-lg max-w-7xl mx-auto shadow-md">
          <h2 className="text-2xl font-bold text-center mb-2">
            Dyeing Receipt/Inward
          </h2>

          {/* Header */}
          <div className="grid grid-cols-4 gap-4 mb-2">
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
              <label className="block font-semibold">Party Name</label>
              <input
                type="text"
                value={partyName}
                onClick={openPartyModal}
                readOnly
                className="border p-2 rounded w-full cursor-pointer bg-gray-50 hover:bg-gray-100"
                placeholder="Click to select party"
              />
            </div>

            <div>
              <label className="block font-semibold">Challan No.</label>
              <input
                type="text"
                value={challanNo}
                onChange={(e) => setChallanNo(e.target.value)}
                className="border p-2 rounded w-full"
              />
            </div>

            <div className="flex items-center mt-6">
              <input
                type="checkbox"
                checked={transferToStock}
                onChange={(e) => setTransferToStock(e.target.checked)}
                className="mr-2"
              />
              <label className="font-semibold">Transfer to Stock</label>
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

            <div>
              <label className="block font-semibold">Narration</label>
              <input
                type="text"
                value={narration}
                onChange={(e) => setNarration(e.target.value)}
                className="border p-2 rounded w-full"
              />
            </div>
          </div>

          {/* Table */}
          <div className="overflow-auto max-h-[300px]">
            <table className="min-w-[1200px] w-full border border-blue-500 text-sm">
              <thead className="bg-gray-200">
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
                  <th className="border p-2">Fabric Lot No</th>
                  <th className="border p-2">Fabric</th>
                  <th className="border p-2">Rolls</th>
                  <th className="border p-2">Weight</th>
                  <th className="border p-2">Received Weight</th>
                  <th className="border p-2">Shortage</th>
                  <th className="border p-2">%</th>
                  <th className="border p-2">Knitting+Yarn Rate</th>
                  <th className="border p-2">Dyeing Rate</th>
                  <th className="border p-2">Amount</th>
                </tr>
              </thead>

              <tbody>
                {rows.map((row, index) => (
                  <tr
                    key={row.id}
                    className={!row.selected ? "bg-gray-100" : ""}
                  >
                    <td className="border p-2 text-center">
                      <input
                        type="checkbox"
                        checked={row.selected}
                        onChange={(e) =>
                          handleChange(row.id, "selected", e.target.checked)
                        }
                      />
                    </td>

                    <td className="border p-2 text-center">{index + 1}</td>

                    <td className="border p-1">
                      <input
                        type="text"
                        value={row.fabricLotNo}
                        onClick={() => openLotModal(row.id)}
                        readOnly
                        className="border p-1 rounded w-full cursor-pointer bg-gray-50 hover:bg-gray-100"
                        placeholder="Click to select"
                      />
                    </td>

                    <td className="border p-1">
                      <input
                        type="text"
                        value={row.fabric}
                        readOnly
                        className="border p-1 rounded w-full bg-gray-50"
                      />
                    </td>

                    <td className="border p-1">
                      <input
                        type="text"
                        value={row.rolls}
                        readOnly
                        className="border p-1 rounded w-full bg-gray-50"
                      />
                    </td>

                    <td className="border p-1">
                      <input
                        type="text"
                        value={row.weight}
                        readOnly
                        className="border p-1 rounded w-full bg-gray-50"
                      />
                    </td>

                    <td className="border p-1">
                      <input
                        type="text"
                        value={row.receivedWeight}
                        onChange={(e) =>
                          handleChange(row.id, "receivedWeight", e.target.value)
                        }
                        className="border p-1 rounded w-full"
                        placeholder="Received Weight"
                      />
                    </td>

                    <td className="border p-1">
                      <input
                        type="text"
                        value={row.shortage}
                        onChange={(e) =>
                          handleChange(row.id, "shortage", e.target.value)
                        }
                        className="border p-1 rounded w-full"
                      />
                    </td>

                    <td className="border p-1">
                      <input
                        type="text"
                        value={row.percentage}
                        onChange={(e) =>
                          handleChange(row.id, "percentage", e.target.value)
                        }
                        className="border p-1 rounded w-full"
                      />
                    </td>

                    <td className="border p-1">
                      <input
                        type="text"
                        value={row.knittingYarnRate}
                        readOnly
                        className="border p-1 rounded w-full bg-gray-50 font-semibold"
                      />
                    </td>

                    <td className="border p-1">
                      <input
                        type="text"
                        value={row.dyeingRate}
                        onChange={(e) =>
                          handleChange(row.id, "dyeingRate", e.target.value)
                        }
                        className="border p-1 rounded w-full"
                      />
                    </td>

                    <td className="border p-1">
                      <input
                        type="text"
                        value={row.amount}
                        readOnly
                        className="border p-1 rounded w-full bg-gray-50"
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Footer */}
          <div className="flex justify-between mt-4">
            <div>
              <button
                onClick={addRow}
                className="px-4 py-2 bg-blue-500 text-white rounded mr-2 hover:bg-blue-600"
              >
                Add
              </button>

              <button
                onClick={handleSave}
                disabled={isSaving}
                className={`px-4 py-2 text-white rounded mr-2 ${isSaving ? "bg-gray-400 cursor-not-allowed" : "bg-green-500 hover:bg-green-600"}`}
              >
                {isSaving ? "Saving..." : editingId ? "Update" : "Save"}
              </button>

              <button
                onClick={resetForm}
                className="px-4 py-2 bg-orange-500 text-white rounded mr-2 hover:bg-orange-600"
              >
                New Entry
              </button>

              <button
                onClick={openList}
                className="px-4 py-2 bg-yellow-500 text-white rounded mr-2 hover:bg-yellow-600"
              >
                View List
              </button>

              <button
                onClick={handlePrint}
                className="px-4 py-2 bg-gray-600 text-white rounded mr-2 hover:bg-gray-700"
              >
                Print
              </button>

              <button
                onClick={handleIssueTo}
                className="px-4 py-2 bg-purple-500 text-white rounded mr-2 hover:bg-purple-600"
              >
                Issue To
              </button>
            </div>

            <div className="text-right font-semibold">
              <p>Selected: {selectedRows.length} rows</p>
              <p>Total Rolls: {totalRolls}</p>
              <p>Total Weight: {totalWeight.toFixed(3)}</p>
              <p className="text-green-700">
                Total Amt: ₹{totalAmount.toFixed(2)}
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Party Selection Modal */}
      {showPartyModal && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
          <div className="bg-white rounded-lg shadow-lg w-full max-w-2xl p-5">
            <h3 className="text-xl font-bold text-center mb-4">
              Select Party
            </h3>

            <input ref={partySearchInputRef}
              type="text"
              placeholder="Search party name..."
              value={partySearchText}
              onChange={(e) => setPartySearchText(e.target.value)}
              className="border p-2 rounded w-full mb-3"
            />

            <div className="overflow-auto max-h-96">
              <table className="min-w-[1200px] w-full text-sm border">
                <thead className="bg-gray-200">
                  <tr>
                    <th className="border p-2">Serial No</th>
                    <th className="border p-2">Party Name</th>
                    <th className="border p-2">GST No</th>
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
              <button
                onClick={() => setShowPartyModal(false)}
                className="px-5 py-2 bg-gray-300 hover:bg-gray-400 rounded"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Lot Number Selection Modal */}
      {showLotModal && partyName.trim() && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
          <div className="bg-white rounded-lg shadow-lg w-full max-w-4xl p-5">
            <h3 className="text-xl font-bold text-center mb-4">
              Select Fabric Lot Numbers (Multiple Selection)
            </h3>

            <input ref={lotSearchInputRef}
              type="text"
              placeholder="Search lot number..."
              value={lotSearchText}
              onChange={(e) => setLotSearchText(e.target.value)}
              className="border p-2 rounded w-full mb-3"
            />

            <div className="mb-2 text-xs text-gray-600">
              Total lots available: {filteredLots.length}
            </div>

            <div className="overflow-auto max-h-96">
              <table className="w-full text-sm border">
                <thead className="bg-gray-200">
                  <tr>
                    <th className="border p-2 w-12">
                      <input
                        type="checkbox"
                        checked={
                          selectedLots.size === filteredLots.length &&
                          filteredLots.length > 0
                        }
                        onChange={(e) => {
                          if (e.target.checked) {
                            setSelectedLots(
                              new Set(filteredLots.map((l) => l.selectionKey))
                            );
                          } else {
                            setSelectedLots(new Set());
                          }
                        }}
                      />
                    </th>
                    <th className="border p-2">Fabric Lot No</th>
                    <th className="border p-2">Fabric Name</th>
                    <th className="border p-2">Rolls</th>
                    <th className="border p-2">Outward Weight</th>
                    <th className="border p-2">Already Received</th>
                    <th className="border p-2">Pending Weight</th>
                    <th className="border p-2">Auto Received Weight</th>
                    <th className="border p-2">Shortage</th>
                    <th className="border p-2">%</th>
                    <th className="border p-2">Knitting+Yarn Rate</th>
                  </tr>
                </thead>

                <tbody>
                  {filteredLots.length === 0 ? (
                    <tr>
                      <td
                        colSpan={12}
                        className="border p-4 text-center text-gray-500"
                      >
                        {dyeingOutwardList.length === 0
                          ? "No lot numbers found. Please save Dyeing Outward records first."
                          : "No matching lot numbers found for selected party."}
                      </td>
                    </tr>
                  ) : (
                    filteredLots.map((lot) => (
                      <tr key={lot.selectionKey}>
                        <td className="border p-2 text-center">
                          <input
                            type="checkbox"
                            checked={selectedLots.has(lot.selectionKey)}
                            onChange={() => toggleLotSelection(lot.selectionKey)}
                          />
                        </td>
                        <td className="border p-2">{lot.fabricLotNo}</td>
                        <td className="border p-2">{lot.fabricName}</td>
                        <td className="border p-2 text-right">{lot.rolls}</td>
                        <td className="border p-2 text-right">
                          {Number(lot.totalOutwardWeight ?? lot.weight ?? 0).toFixed(3)}
                        </td>
                        <td className="border p-2 text-right text-blue-700 font-semibold">
                          {Number(lot.totalReceivedWeight ?? 0).toFixed(3)}
                        </td>
                        <td className="border p-2 text-right font-semibold text-orange-700">
                          {Number(lot.pendingWeight ?? lot.weight ?? 0).toFixed(3)}
                        </td>
                        <td className="border p-2 text-right font-semibold text-green-700">
                          {Number(lot.pendingWeight ?? lot.weight ?? 0).toFixed(3)}
                        </td>
                        <td className="border p-2 text-right">
                          {String(lot.shortage ?? "")}
                        </td>
                        <td className="border p-2 text-right">
                          {String(lot.percentage ?? "")}
                        </td>
                        <td className="border p-2 text-right font-semibold">
                          {lot.knittingYarnRate}
                        </td>
                        <td className="border p-2 text-center"><button type="button" onClick={() => { setRemovedLotKeys(prev => new Set(prev).add(lot.selectionKey)); setSelectedLots(prev => { const n = new Set(prev); n.delete(lot.selectionKey); return n; }); }} className="px-2 py-1 bg-red-600 text-white rounded">Remove</button></td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            <div className="flex justify-center gap-3 mt-4">
              <button
                onClick={addSelectedLots}
                className="px-5 py-2 bg-green-500 text-white rounded hover:bg-green-600"
              >
                Add Selected ({selectedLots.size})
              </button>
              <button
                onClick={() => {
                  setShowLotModal(false);
                  setCurrentRowId(null);
                  setSelectedLots(new Set());
                }}
                className="px-5 py-2 bg-gray-300 hover:bg-gray-400 rounded"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* List View Modal */}
      {showList && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
          <div className="bg-white rounded-lg shadow-lg w-[95vw] max-w-[95vw] p-5 flex flex-col max-h-[90vh]">
            <h3 className="text-xl font-bold text-center mb-4">
              Dyeing Inward List
            </h3>

            <input ref={listSearchInputRef}
              placeholder="Search by Challan No, Party Name or Lot Number"
              className="border p-2 rounded w-full mb-3"
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
            />

            <div className="overflow-auto flex-1">
              <table className="w-full text-sm border">
                <thead className="bg-gray-200 sticky top-0">
                  <tr>
                    <th className="border p-2">#</th>
                    <th className="border p-2">Date</th>
                    <th className="border p-2">Party</th>
                    <th className="border p-2">Challan No</th>
                    <th className="border p-2">Lot Number</th>
                    <th className="border p-2">Fabric Name</th>
                    <th className="border p-2">Roll</th>
                    <th className="border p-2">Weight</th>
                    <th className="border p-2">Received Weight</th>
                    <th className="border p-2">Amount</th>
                    <th className="border p-2">Actions</th>
                  </tr>
                </thead>

                <tbody>
                  {filteredList.length === 0 ? (
                    <tr>
                      <td
                        colSpan={11}
                        className="border p-4 text-center text-gray-500"
                      >
                        No records found
                      </td>
                    </tr>
                  ) : (
                    filteredList.map((d, i) => {
                      const recordRows = Array.isArray(d.rows) ? d.rows : [];
                      const challanOrPartyMatches =
                        !normalizedListSearch ||
                        String(d.challanNo || "").toLowerCase().includes(normalizedListSearch) ||
                        String(d.partyName || "").toLowerCase().includes(normalizedListSearch);
                      const visibleRows = challanOrPartyMatches
                        ? recordRows
                        : recordRows.filter((row: any) =>
                            String(row.fabricLotNo || "")
                              .toLowerCase()
                              .includes(normalizedListSearch)
                          );

                      const totalAmount2 = visibleRows.reduce(
                        (sum: number, row: any) =>
                          sum + (Number.parseFloat(row.amount) || 0),
                        0
                      );

                      const renderLotValues = (
                        valueGetter: (row: any) => React.ReactNode,
                        className = ""
                      ) => (
                        <div className="flex flex-col">
                          {visibleRows.length > 0
                            ? visibleRows.map((row: any, rowIndex: number) => (
                                <div
                                  key={`${d.id}-list-${rowIndex}`}
                                  className={`min-h-8 py-1 leading-6 ${rowIndex > 0 ? "border-t" : ""} ${className}`}
                                >
                                  {valueGetter(row) ?? "-"}
                                </div>
                              ))
                            : <div className="min-h-8">-</div>}
                        </div>
                      );

                      return (
                        <tr key={d.id}>
                          <td className="border p-2 text-center align-middle">{i + 1}</td>
                          <td className="border p-2 align-middle">
                            {d.dated ? new Date(d.dated).toLocaleDateString() : "-"}
                          </td>
                          <td className="border p-2 align-middle">{d.partyName || "-"}</td>
                          <td className="border p-2 align-middle">{d.challanNo || "-"}</td>
                          <td className="border p-2 font-semibold align-top">
                            {renderLotValues((row) => row.fabricLotNo || "-")}
                          </td>
                          <td className="border p-2 align-top min-w-[240px]">
                            {renderLotValues((row) => row.fabric || "-", "whitespace-nowrap overflow-hidden text-ellipsis")}
                          </td>
                          <td className="border p-2 text-right align-top">
                            {renderLotValues((row) => row.rolls || "-")}
                          </td>
                          <td className="border p-2 text-right align-top">
                            {renderLotValues((row) => {
                              const value = row.weight;
                              return value == null || value === ""
                                ? "-"
                                : Number.isFinite(Number(value))
                                  ? Number(value).toFixed(3)
                                  : value;
                            })}
                          </td>
                          <td className="border p-2 text-right align-top">
                            {renderLotValues((row) => {
                              const value = row.receivedWeight;
                              return value == null || value === ""
                                ? "-"
                                : Number.isFinite(Number(value))
                                  ? Number(value).toFixed(3)
                                  : value;
                            })}
                          </td>
                          <td className="border p-2 text-right align-middle">
                            ₹{totalAmount2.toFixed(2)}
                          </td>
                          <td className="border p-2 text-center align-middle whitespace-nowrap">
                            <button
                              onClick={() => handleEdit(d.id)}
                              className="px-2 py-1 bg-blue-500 text-white rounded mr-1 hover:bg-blue-600"
                            >
                              Edit
                            </button>
                            <button
                              onClick={() => handleDelete(d.id)}
                              className="px-2 py-1 bg-red-500 text-white rounded hover:bg-red-600"
                            >
                              Delete
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            <div className="flex justify-center mt-5">
              <button
                onClick={() => setShowList(false)}
                className="px-5 py-2 bg-gray-300 hover:bg-gray-400 rounded"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Recently Saved Records */}
      {savedRecords.length > 0 && (
        <div className="mt-6 p-4 bg-green-50 rounded-lg border border-green-200">
          <h3 className="font-bold text-lg mb-3">Recently Saved Records</h3>
          <div className="overflow-auto max-h-[200px]">
            <table className="w-full text-sm border">
              <thead className="bg-green-100">
                <tr>
                  <th className="border p-2">#</th>
                  <th className="border p-2">Date</th>
                  <th className="border p-2">Party</th>
                  <th className="border p-2">Challan No</th>
                  <th className="border p-2">Rolls</th>
                  <th className="border p-2">Weight</th>
                  <th className="border p-2">Received Weight</th>
                  <th className="border p-2">Amount</th>
                </tr>
              </thead>
              <tbody>
                {savedRecords.slice(-5).map((record, idx) => {
                  const totalRolls2 = (record.rows || []).reduce(
                    (sum: number, r: any) =>
                      sum + (Number.parseFloat(r.rolls) || 0),
                    0
                  );
                  const totalWeight2 = (record.rows || []).reduce(
                    (sum: number, r: any) =>
                      sum + (Number.parseFloat(r.weight) || 0),
                    0
                  );
                  const totalReceivedWeight2 = (record.rows || []).reduce(
                    (sum: number, r: any) =>
                      sum + (Number.parseFloat(r.receivedWeight) || 0),
                    0
                  );
                  const totalAmount2 = (record.rows || []).reduce(
                    (sum: number, r: any) =>
                      sum + (Number.parseFloat(r.amount) || 0),
                    0
                  );

                  return (
                    <tr key={record.id}>
                      <td className="border p-2 text-center">{idx + 1}</td>
                      <td className="border p-2">
                        {record.dated
                          ? new Date(record.dated).toLocaleDateString()
                          : "-"}
                      </td>
                      <td className="border p-2">{record.partyName}</td>
                      <td className="border p-2">{record.challanNo}</td>
                      <td className="border p-2 text-right">{totalRolls2}</td>
                      <td className="border p-2 text-right">
                        {totalWeight2.toFixed(3)}
                      </td>
                      <td className="border p-2 text-right">
                        {totalReceivedWeight2.toFixed(3)}
                      </td>
                      <td className="border p-2 text-right">
                        ₹{totalAmount2.toFixed(2)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </Dashboard>
  );
};

export default DyeingInward;