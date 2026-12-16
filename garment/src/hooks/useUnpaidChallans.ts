import { useCallback, useEffect, useState } from 'react';
import { statementRawApi, challanPaymentApi, ChallanPayment } from '../api/api';
import { computePartyStatement, RawStatementData } from '../utils/statementCalculator';

const norm = (s: any) => String(s ?? '').trim().toLowerCase();

/** Returns challanId -> unpaid amount, or null until everything has loaded. */
function unpaidAmounts(raw: RawStatementData, party: string, linked: ChallanPayment[]) {
  // A CONFIRMED payment belongs to its own challan: take it off that challan
  // and off the receipts, so the statement rule does not apply it twice.
  const confirmed = linked.filter((p) => p.status === 'CONFIRMED');
  let toRemove = confirmed.reduce((s, p) => s + Number(p.amount), 0);
  const adjusted: RawStatementData = {
    ...raw,
    dispatchChallans: raw.dispatchChallans.map((c) => ({
      ...c,
      netAmt: Number(c.netAmt ?? 0) -
        confirmed.filter((p) => p.challanId === c.id).reduce((s, p) => s + Number(p.amount), 0),
    })),
    receipts: raw.receipts.map((r: any) => {
      if (String(r.receiptTo ?? r.paymentTo ?? '').trim() !== 'Party' || norm(r.partyName) !== norm(party)) return r;
      const used = Math.min(toRemove, Number(r.amount ?? 0));
      toRemove -= used;
      return { ...r, amount: Number(r.amount ?? 0) - used };
    }),
  };
  const today = new Date().toISOString().slice(0, 10);
  const result = computePartyStatement(adjusted, party, '2000-01-01', today, true);
  const map = new Map<number, number>();
  if (result.pendingSide === 'DEBIT') {
    result.rows.filter((r) => r.type === 'Dispatch' && r.pending > 0.5)
      .forEach((r) => map.set(r.id, r.pending));
  }
  // Payments awaiting verification are hidden from the unpaid list.
  linked.filter((p) => p.status === 'SUBMITTED').forEach((p) => {
    const left = (map.get(p.challanId) ?? 0) - Number(p.amount);
    left > 0.5 ? map.set(p.challanId, left) : map.delete(p.challanId);
  });
  return map;
}

export function useUnpaidChallans(party: string) {
  const [unpaid, setUnpaid] = useState<Map<number, number> | null>(null);
  const [error, setError] = useState('');

  const reload = useCallback(async () => {
    setError('');
    try {
      // No silent fallbacks here: a missing list would give wrong dues.
      const g = async (p: Promise<{ data: any }>) => (await p).data ?? [];
      const a = statementRawApi;
      const [parties, agents, dispatchChallans, dispatchReturnChallans, otherDispatchChallans,
        purchaseOrders, purchaseEntries, purchaseReturns, payments, jobOutwards, jobInwards,
        receipts, linked] = await Promise.all([
        g(a.getAllParties()), g(a.getAllAgents()), g(a.getDispatchChallans()), g(a.getDispatchReturnChallans()),
        g(a.getOtherDispatchChallans()), g(a.getPurchaseOrders()), g(a.getPurchaseEntries()),
        g(a.getPurchaseReturns()), g(a.getPayments()), g(a.getJobOutwardChallans()),
        g(a.getJobInwardChallans()), a.getReceipts(), g(challanPaymentApi.mine()),
      ]);
      setUnpaid(unpaidAmounts({ parties, agents, dispatchChallans, dispatchReturnChallans,
        otherDispatchChallans, purchaseOrders, purchaseEntries, purchaseReturns, payments,
        jobOutwards, jobInwards, receipts }, party, linked));
    } catch {
      setUnpaid(null);
      setError('Could not check payment status. Pull down to retry.');
    }
  }, [party]);

  useEffect(() => { reload(); }, [reload]);
  return { unpaid, error, reload };
}