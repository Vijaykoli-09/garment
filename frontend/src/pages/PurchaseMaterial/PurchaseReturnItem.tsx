import React, { useCallback, useEffect, useMemo, useState } from "react";
import Dashboard from "../Dashboard";
import Swal from "sweetalert2";
import api from "../../api/axiosInstance";

interface Party {
  id: number;
  partyName: string;
}

interface RowData {
  id: number;
  sourceType: "ORDER" | "ENTRY" | "MANUAL";
  orderNo: string;
  materialGroupId: string;
  materialGroupName: string;
  materialId: number | null;
  materialName: string;
  fabricationSerialNo: string;
  fabricName: string;
  unit: string;
  shadeCode: string;
  shadeName: string;
  receivedRolls: string;
  receivedWeight: string;
  returnRolls: string;
  returnQuantity: string;
  returnWeight: string;
  rate: string;
  amount: string;
}

const emptyRow = (id: number): RowData => ({
  id,
  sourceType: "MANUAL",
  orderNo: "",
  materialGroupId: "",
  materialGroupName: "",
  materialId: null,
  materialName: "",
  fabricationSerialNo: "",
  fabricName: "",
  unit: "",
  shadeCode: "",
  shadeName: "",
  receivedRolls: "",
  receivedWeight: "",
  returnRolls: "",
  returnQuantity: "",
  returnWeight: "",
  rate: "",
  amount: "",
});

const asText = (value: unknown): string =>
  value === null || value === undefined ? "" : String(value);

const PurchaseReturn: React.FC = () => {
  const [rows, setRows] = useState<RowData[]>([emptyRow(1)]);
  const [selectedRows, setSelectedRows] = useState<number[]>([]);
  const [parties, setParties] = useState<Party[]>([]);
  const [partyId, setPartyId] = useState("");
  const [receivedPartyId, setReceivedPartyId] = useState("");
  const [date, setDate] = useState("");
  const [challanNo, setChallanNo] = useState("");
  const [selectedReturnId, setSelectedReturnId] = useState<number | null>(null);
  const [returns, setReturns] = useState<any[]>([]);
  const [showReturnList, setShowReturnList] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");
  const [loading, setLoading] = useState(false);
  const [loadingItems, setLoadingItems] = useState(false);
  const [materialGroups, setMaterialGroups] = useState<any[]>([]);
  const [materials, setMaterials] = useState<any[]>([]);
  const [fabrications, setFabrications] = useState<any[]>([]);

  // Load dropdown/master data once. The /party endpoint is used for the complete party list.
  useEffect(() => {
    let active = true;

    const loadMasterData = async () => {
      const [partyResult, groupResult, materialResult, fabricationResult] =
        await Promise.allSettled([
          api.get("/party/all"),
          api.get("/material-groups"),
          api.get("/materials"),
          api.get("/fabrication"),
        ]);

      if (!active) return;

      if (partyResult.status === "fulfilled") {
        const partyData = Array.isArray(partyResult.value.data)
          ? partyResult.value.data
          : partyResult.value.data?.content || [];
        setParties(partyData);
      } else {
        // Existing project endpoint fallback. This may return Purchase-category parties only.
        try {
          const fallbackPartyResult = await api.get("/party/category/Purchase");
          if (active) {
            setParties(
              Array.isArray(fallbackPartyResult.data)
                ? fallbackPartyResult.data
                : []
            );
          }
        } catch (partyError) {
          console.error("Party fetch error:", partyError);
          if (active) Swal.fire("Error", "Failed to load party list.", "error");
        }
      }

      if (groupResult.status === "fulfilled") {
        setMaterialGroups(
          Array.isArray(groupResult.value.data) ? groupResult.value.data : []
        );
      }
      if (materialResult.status === "fulfilled") {
        setMaterials(
          Array.isArray(materialResult.value.data) ? materialResult.value.data : []
        );
      }
      if (fabricationResult.status === "fulfilled") {
        setFabrications(
          Array.isArray(fabricationResult.value.data)
            ? fabricationResult.value.data
            : []
        );
      }
    };

    loadMasterData();
    return () => {
      active = false;
    };
  }, []);

  const getMaterialDetails = useCallback(
    (item: any) => {
      const materialId = Number(
        item.materialId ?? item.material?.id ?? item.item?.id ?? 0
      );
      const material =
        materials.find((m: any) => Number(m.id) === materialId) ||
        item.material ||
        item.item ||
        {};

      const groupId = asText(
        item.materialGroupId ??
          item.materialGroup?.id ??
          material.materialGroupId ??
          material.materialGroup?.id
      );

      const group =
        materialGroups.find((g: any) => asText(g.id) === groupId) ||
        item.materialGroup ||
        material.materialGroup ||
        {};

      const fabricationSerialNo = asText(
        item.fabricationSerialNo ??
          item.fabrication?.serialNo ??
          item.fabricationSerialNumber
      );

      const fabrication =
        fabrications.find(
          (f: any) => asText(f.serialNo) === fabricationSerialNo
        ) ||
        item.fabrication ||
        {};

      return {
        materialId: materialId || null,
        materialGroupId: groupId,
        materialGroupName: asText(
          item.materialGroupName ?? group.groupName ?? group.name
        ),
        materialName: asText(
          item.materialName ?? material.materialName ?? item.itemName
        ),
        fabricationSerialNo,
        fabricName: asText(
          item.fabricName ?? item.fabricationName ?? fabrication.fabricName
        ),
        unit: asText(item.unit ?? material.materialUnit),
      };
    },
    [materials, materialGroups, fabrications]
  );

  const mapTemplateItem = useCallback(
    (item: any, index: number, sourceType: "ORDER" | "ENTRY"): RowData => {
      const material = getMaterialDetails(item);
      const receivedRolls = asText(
        item.receivedRolls ?? item.roll ?? item.returnRolls
      );
      const receivedWeight = asText(
        item.receivedWeight ?? item.wtPerBox ?? item.returnWeight
      );

      return {
        ...emptyRow(index + 1),
        sourceType,
        orderNo: asText(item.orderNo),
        ...material,
        shadeCode: asText(item.shadeCode ?? item.shade?.shadeCode),
        shadeName: asText(item.shadeName ?? item.shade?.shadeName),
        receivedRolls,
        receivedWeight,
        returnRolls: "",
        returnQuantity: "",
        returnWeight: "",
        rate: asText(item.rate),
        amount: "",
      };
    },
    [getMaterialDetails]
  );

  // Party selection loads both Purchase Order items and Purchase Entry received items.
  const handlePartyChange = async (nextPartyId: string) => {
    setPartyId(nextPartyId);
    setSelectedReturnId(null);
    setSelectedRows([]);

    if (!nextPartyId) {
      setRows([emptyRow(1)]);
      return;
    }

    setLoadingItems(true);
    try {
      const [orderResult, entryResult] = await Promise.allSettled([
        api.get(`/material-purchase/return-item/template/${nextPartyId}`),
       api.get(`/material-purchase/return-item/entry-template/${nextPartyId}`)
      ]);

      const orderItems =
        orderResult.status === "fulfilled" && Array.isArray(orderResult.value.data)
          ? orderResult.value.data
          : [];

      const entryItems =
        entryResult.status === "fulfilled" && Array.isArray(entryResult.value.data)
          ? entryResult.value.data
          : [];

      const combinedRows = [
        ...orderItems.map((item: any, index: number) =>
          mapTemplateItem(item, index, "ORDER")
        ),
        ...entryItems.map((item: any, index: number) =>
          mapTemplateItem(item, orderItems.length + index, "ENTRY")
        ),
      ];

      setRows(combinedRows.length ? combinedRows : [emptyRow(1)]);

      if (!combinedRows.length) {
        Swal.fire(
          "Info",
          "Selected party ke liye Purchase Order ya Purchase Entry data nahi mila.",
          "info"
        );
      }

      if (orderResult.status === "rejected" && entryResult.status === "rejected") {
        console.error("Both purchase data requests failed:", {
          orderError: orderResult.reason,
          entryError: entryResult.reason,
        });
        Swal.fire(
          "Error",
          "Purchase Order aur Purchase Entry dono ka data load nahi ho saka. API routes check karein.",
          "error"
        );
      }
    } catch (error) {
      console.error("Purchase Return item load error:", error);
      Swal.fire("Error", "Failed to load purchase data for this party.", "error");
    } finally {
      setLoadingItems(false);
    }
  };

  const handleAddRow = () => {
    setRows((previous) => [...previous, emptyRow(previous.length + 1)]);
  };

  const handleChange = (
    id: number,
    field: keyof RowData,
    value: string
  ) => {
    setRows((previous) =>
      previous.map((row) => {
        if (row.id !== id) return row;

        const updated = { ...row, [field]: value };

        if (field === "returnQuantity" || field === "rate") {
          const quantity = Number.parseFloat(updated.returnQuantity) || 0;
          const rate = Number.parseFloat(updated.rate) || 0;
          updated.amount = (quantity * rate).toFixed(2);
        }

        return updated;
      })
    );
  };

  const handleSelectRow = (id: number, checked: boolean) => {
    setSelectedRows((previous) =>
      checked
        ? [...previous, id]
        : previous.filter((rowId) => rowId !== id)
    );
  };

  const buildPayload = () => ({
    date: date || null,
    challanNo,
    partyId: partyId ? Number(partyId) : null,
    receivedPartyId: receivedPartyId ? Number(receivedPartyId) : null,
    items: rows
      .filter(
        (row) =>
          row.materialId ||
          row.materialName ||
          row.fabricationSerialNo ||
          row.orderNo
      )
      .map((row) => ({
        orderNo: row.orderNo,
        materialId: row.materialId,
        materialName: row.materialName,
        materialGroupId: row.materialGroupId
          ? Number(row.materialGroupId)
          : null,
        materialGroupName: row.materialGroupName,
        fabricationSerialNo: row.fabricationSerialNo,
        fabricName: row.fabricName,
        shadeCode: row.shadeCode,
        shadeName: row.shadeName,
        unit: row.unit,
        returnRolls: row.returnRolls,
        quantity: Number.parseFloat(row.returnQuantity) || 0,
        returnWeight: Number.parseFloat(row.returnWeight) || 0,
        rate: Number.parseFloat(row.rate) || 0,
        amount: Number.parseFloat(row.amount) || 0,
      })),
  });

  const handleSubmit = async () => {
    if (!date) {
      Swal.fire("Validation Error", "Please select a date.", "warning");
      return;
    }
    if (!partyId) {
      Swal.fire("Validation Error", "Please select Party Name.", "warning");
      return;
    }
    if (!receivedPartyId) {
      Swal.fire("Validation Error", "Please select Received Party.", "warning");
      return;
    }

    const payload = buildPayload();
    if (!payload.items.length) {
      Swal.fire("No Items", "Please add at least one item.", "warning");
      return;
    }

    try {
      setLoading(true);
      await (selectedReturnId
        ? api.put(`/material-purchase/return-item/${selectedReturnId}`, payload)
        : api.post("/material-purchase/return-item", payload));

      await Swal.fire({
        icon: "success",
        title: selectedReturnId ? "Updated!" : "Saved!",
        text: `Material Purchase Return ${
          selectedReturnId ? "updated" : "saved"
        } successfully.`,
        timer: 1800,
        showConfirmButton: false,
      });

      resetForm();
      if (showReturnList) await fetchReturns();
    } catch (error: any) {
      console.error("Purchase Return save error:", error);
      Swal.fire(
        "Error",
        error?.response?.data?.message || "Operation failed.",
        "error"
      );
    } finally {
      setLoading(false);
    }
  };

  const resetForm = () => {
    setSelectedReturnId(null);
    setPartyId("");
    setReceivedPartyId("");
    setDate("");
    setChallanNo("");
    setRows([emptyRow(1)]);
    setSelectedRows([]);
  };

  const fetchReturns = async () => {
    try {
      const response = await api.get("/material-purchase/return-item");
      const data = Array.isArray(response.data) ? response.data : [];
      setReturns(data);
      setShowReturnList(true);
    } catch (error) {
      console.error("Return list error:", error);
      Swal.fire("Error", "Failed to fetch return list.", "error");
    }
  };

  const handleEditReturn = (record: any) => {
    setShowReturnList(false);
    setSelectedReturnId(record.id);
    setDate(asText(record.date));
    setChallanNo(asText(record.challanNo));
    setPartyId(asText(record.partyId));
    setReceivedPartyId(asText(record.receivedPartyId));

    const mapped = (record.items || []).map((item: any, index: number) => {
      const material = getMaterialDetails(item);
      return {
        ...emptyRow(index + 1),
        sourceType: "MANUAL" as const,
        orderNo: asText(item.orderNo),
        ...material,
        shadeCode: asText(item.shadeCode),
        shadeName: asText(item.shadeName),
        receivedRolls: asText(item.receivedRolls),
        receivedWeight: asText(item.receivedWeight),
        returnRolls: asText(item.returnRolls),
        returnQuantity: asText(item.quantity),
        returnWeight: asText(item.returnWeight),
        rate: asText(item.rate),
        amount: asText(item.amount),
      };
    });

    setRows(mapped.length ? mapped : [emptyRow(1)]);
    setSelectedRows([]);
  };

  const handleDelete = async (id?: number) => {
    const returnId = id ?? selectedReturnId;
    if (!returnId) {
      Swal.fire("No Record Selected", "Please select a return record.", "warning");
      return;
    }

    const confirmation = await Swal.fire({
      title: "Delete this Return?",
      text: "This action cannot be undone.",
      icon: "warning",
      showCancelButton: true,
      confirmButtonText: "Yes, delete it!",
    });

    if (!confirmation.isConfirmed) return;

    try {
      await api.delete(`/material-purchase/return-item/${returnId}`);
      setReturns((previous) => previous.filter((item) => item.id !== returnId));
      if (selectedReturnId === returnId) resetForm();
      Swal.fire("Deleted!", "Purchase Return deleted successfully.", "success");
    } catch (error) {
      console.error("Return delete error:", error);
      Swal.fire("Error", "Failed to delete return.", "error");
    }
  };

  const filteredReturns = useMemo(() => {
    const term = searchTerm.trim().toLowerCase();
    if (!term) return returns;

    return returns.filter((record) => {
      const partyName = asText(record.partyName).toLowerCase();
      const challan = asText(record.challanNo).toLowerCase();
      const recordDate = asText(record.date).toLowerCase();
      return (
        partyName.includes(term) ||
        challan.includes(term) ||
        recordDate.includes(term)
      );
    });
  }, [returns, searchTerm]);

  const totals = useMemo(
    () => ({
      rolls: rows.reduce(
        (sum, row) => sum + (Number.parseFloat(row.returnRolls) || 0),
        0
      ),
      weight: rows.reduce(
        (sum, row) => sum + (Number.parseFloat(row.returnWeight) || 0),
        0
      ),
      amount: rows.reduce(
        (sum, row) => sum + (Number.parseFloat(row.amount) || 0),
        0
      ),
    }),
    [rows]
  );

  return (
    <Dashboard>
      <div className="min-h-screen bg-gray-100 p-4 md:p-6">
        <div className="rounded-lg bg-white p-4 shadow-md md:p-6">
          <h2 className="mb-6 text-center text-2xl font-bold">
            Material Purchase Return
          </h2>

          <div className="mb-6 grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
            <div>
              <label className="mb-1 block font-semibold">Dated</label>
              <input
                type="date"
                value={date}
                onChange={(event) => setDate(event.target.value)}
                className="w-full rounded border p-2"
              />
            </div>

            <div>
              <label className="mb-1 block font-semibold">Party Name</label>
              <select
                value={partyId}
                onChange={(event) => handlePartyChange(event.target.value)}
                className="w-full rounded border p-2"
              >
                <option value="">Select Party</option>
                {parties.map((party) => (
                  <option key={party.id} value={party.id}>
                    {party.partyName}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block font-semibold">Received Party</label>
              <select
                value={receivedPartyId}
                onChange={(event) => setReceivedPartyId(event.target.value)}
                className="w-full rounded border p-2"
              >
                <option value="">Select Received Party</option>
                {parties.map((party) => (
                  <option key={party.id} value={party.id}>
                    {party.partyName}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block font-semibold">Challan No.</label>
              <input
                type="text"
                value={challanNo}
                onChange={(event) => setChallanNo(event.target.value)}
                className="w-full rounded border p-2"
                placeholder="Enter Challan No."
              />
            </div>
          </div>

          {loadingItems && (
            <div className="mb-3 text-sm font-medium text-blue-600">
              Loading Purchase Order and Purchase Entry items...
            </div>
          )}

          <div className="overflow-x-auto">
            <table className="w-full min-w-[1500px] border border-gray-300 text-sm">
              <thead className="bg-gray-200">
                <tr>
                  <th className="border p-2">Select</th>
                  <th className="border p-2">S No</th>
                  <th className="border p-2">Order No</th>
                  <th className="border p-2">Material Group</th>
                  <th className="border p-2">Material Item</th>
                  <th className="border p-2">Fabric Name</th>
                  <th className="border p-2">Unit</th>
                  <th className="border p-2">Shade Name</th>
                  <th className="border p-2">Received Rolls/Box</th>
                  <th className="border p-2">Received Weight</th>
                  <th className="border p-2">Return Rolls/Box</th>
                  <th className="border p-2">Quantity</th>
                  <th className="border p-2">Weight</th>
                  <th className="border p-2">Rate</th>
                  <th className="border p-2">Amount</th>
                </tr>
              </thead>

              <tbody>
                {rows.map((row, index) => (
                  <tr key={row.id}>
                    <td className="border p-2 text-center">
                      <input
                        type="checkbox"
                        checked={selectedRows.includes(row.id)}
                        onChange={(event) =>
                          handleSelectRow(row.id, event.target.checked)
                        }
                      />
                    </td>
                    <td className="border p-2 text-center">{index + 1}</td>
                    <td className="border p-1">
                      <input
                        value={row.orderNo}
                        onChange={(event) =>
                          handleChange(row.id, "orderNo", event.target.value)
                        }
                        className="w-full rounded border p-2"
                      />
                    </td>
                    <td className="border p-1">
                      <input
                        value={row.materialGroupName}
                        onChange={(event) =>
                          handleChange(
                            row.id,
                            "materialGroupName",
                            event.target.value
                          )
                        }
                        className="w-full rounded border p-2"
                      />
                    </td>
                    <td className="border p-1">
                      <input
                        value={row.materialName}
                        onChange={(event) =>
                          handleChange(
                            row.id,
                            "materialName",
                            event.target.value
                          )
                        }
                        className="w-full rounded border p-2"
                      />
                    </td>
                    <td className="border p-1">
                      <input
                        value={row.fabricName}
                        onChange={(event) =>
                          handleChange(row.id, "fabricName", event.target.value)
                        }
                        className="w-full rounded border p-2"
                      />
                    </td>
                    <td className="border p-1">
                      <input
                        value={row.unit}
                        onChange={(event) =>
                          handleChange(row.id, "unit", event.target.value)
                        }
                        className="w-full rounded border p-2"
                      />
                    </td>
                    <td className="border p-1">
                      <input
                        value={row.shadeName}
                        onChange={(event) =>
                          handleChange(row.id, "shadeName", event.target.value)
                        }
                        className="w-full rounded border p-2"
                      />
                    </td>
                    <td className="border p-1">
                      <input
                        value={row.receivedRolls}
                        readOnly
                        className="w-full rounded border bg-gray-50 p-2"
                      />
                    </td>
                    <td className="border p-1">
                      <input
                        value={row.receivedWeight}
                        readOnly
                        className="w-full rounded border bg-gray-50 p-2"
                      />
                    </td>
                    <td className="border p-1">
                      <input
                        value={row.returnRolls}
                        onChange={(event) =>
                          handleChange(
                            row.id,
                            "returnRolls",
                            event.target.value
                          )
                        }
                        className="w-full rounded border p-2"
                      />
                    </td>
                    <td className="border p-1">
                      <input
                        value={row.returnQuantity}
                        onChange={(event) =>
                          handleChange(
                            row.id,
                            "returnQuantity",
                            event.target.value
                          )
                        }
                        className="w-full rounded border p-2"
                      />
                    </td>
                    <td className="border p-1">
                      <input
                        value={row.returnWeight}
                        onChange={(event) =>
                          handleChange(
                            row.id,
                            "returnWeight",
                            event.target.value
                          )
                        }
                        className="w-full rounded border p-2"
                      />
                    </td>
                    <td className="border p-1">
                      <input
                        value={row.rate}
                        onChange={(event) =>
                          handleChange(row.id, "rate", event.target.value)
                        }
                        className="w-full rounded border p-2"
                      />
                    </td>
                    <td className="border p-1">
                      <input
                        value={row.amount}
                        onChange={(event) =>
                          handleChange(row.id, "amount", event.target.value)
                        }
                        className="w-full rounded border p-2"
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="mt-4 flex flex-col justify-between gap-4 md:flex-row">
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={handleAddRow}
                className="rounded bg-blue-500 px-5 py-2 text-white hover:bg-blue-600"
              >
                Add
              </button>
              <button
                type="button"
                onClick={handleSubmit}
                disabled={loading || loadingItems}
                className="rounded bg-green-600 px-5 py-2 text-white disabled:opacity-50"
              >
                {loading ? "Saving..." : selectedReturnId ? "Update" : "Save"}
              </button>
              <button
                type="button"
                onClick={() => handleDelete()}
                className="rounded bg-red-500 px-5 py-2 text-white hover:bg-red-600"
              >
                Delete
              </button>
              <button
                type="button"
                onClick={fetchReturns}
                className="rounded bg-indigo-600 px-5 py-2 text-white hover:bg-indigo-700"
              >
                Return List
              </button>
            </div>

            <div className="text-right">
              <p>Rolls: {totals.rolls}</p>
              <p>Weight: {totals.weight.toFixed(3)}</p>
              <p>Amount: {totals.amount.toFixed(2)}</p>
            </div>
          </div>

          {showReturnList && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3">
              <div className="max-h-[90vh] w-full max-w-6xl overflow-y-auto rounded-lg bg-white p-5 shadow-xl">
                <div className="mb-4 flex items-center justify-between gap-3">
                  <h3 className="text-xl font-semibold text-blue-700">
                    Material Purchase Return List
                  </h3>
                  <button
                    type="button"
                    onClick={() => setShowReturnList(false)}
                    className="rounded bg-gray-600 px-4 py-2 text-white"
                  >
                    Close
                  </button>
                </div>

                <input
                  type="text"
                  placeholder="Search by Challan No, Party or Date"
                  value={searchTerm}
                  onChange={(event) => setSearchTerm(event.target.value)}
                  className="mb-4 w-full rounded border p-2"
                />

                <div className="overflow-x-auto">
                  <table className="w-full min-w-[850px] border text-sm">
                    <thead className="bg-blue-100">
                      <tr>
                        <th className="border p-2">#</th>
                        <th className="border p-2">Date</th>
                        <th className="border p-2">Challan No.</th>
                        <th className="border p-2">Party</th>
                        <th className="border p-2">Order No.</th>
                        <th className="border p-2">Items</th>
                        <th className="border p-2">Amount</th>
                        <th className="border p-2">Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredReturns.length === 0 ? (
                        <tr>
                          <td
                            colSpan={8}
                            className="border p-4 text-center text-gray-500"
                          >
                            No Returns Found
                          </td>
                        </tr>
                      ) : (
                        filteredReturns.map((record, index) => (
                          <tr key={record.id}>
                            <td className="border p-2 text-center">
                              {index + 1}
                            </td>
                            <td className="border p-2">{record.date}</td>
                            <td className="border p-2">{record.challanNo}</td>
                            <td className="border p-2">{record.partyName}</td>
                            <td className="border p-2">
                              {(record.items || [])
                                .map((item: any) => item.orderNo)
                                .filter(Boolean)
                                .join(", ")}
                            </td>
                            <td className="border p-2">
                              {(record.items || [])
                                .map((item: any) => item.itemName || item.materialName)
                                .filter(Boolean)
                                .join(", ")}
                            </td>
                            <td className="border p-2 text-right">
                              {(record.items || [])
                                .reduce(
                                  (sum: number, item: any) =>
                                    sum + (Number(item.amount) || 0),
                                  0
                                )
                                .toFixed(2)}
                            </td>
                            <td className="whitespace-nowrap border p-2 text-center">
                              <button
                                type="button"
                                onClick={() => handleEditReturn(record)}
                                className="mr-2 rounded bg-green-600 px-3 py-1 text-white"
                              >
                                Edit
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDelete(record.id)}
                                className="rounded bg-red-600 px-3 py-1 text-white"
                              >
                                Delete
                              </button>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </Dashboard>
  );
};

export default PurchaseReturn;
