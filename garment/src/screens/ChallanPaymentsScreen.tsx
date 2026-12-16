/**
 * ChallanPaymentsScreen.tsx
 *
 * Party-facing payments page (dashboard > Payments).
 *
 * - "Unpaid Challans": latest 5 unpaid challans first (newest first).
 *   "Show more" REPLACES them with the next 5 ("Show previous" goes back).
 *   Each card has a Pay button.
 * - "Payment History": the party's confirmed payments, latest first,
 *   5 per page with the same Show more / Show previous buttons.
 * - The top summary shows total due and total paid.
 */

import React, { useContext, useMemo, useState } from 'react';
import {
  View, Text, TouchableOpacity, StyleSheet, ScrollView,
  RefreshControl, ActivityIndicator, Alert, Modal, TextInput,
} from 'react-native';
// npm install react-native-razorpay  (then pod install for iOS)
import RazorpayCheckout from 'react-native-razorpay';
import { AppContext } from '../context/AppContext';
import { useUnpaidChallans } from '../hooks/useUnpaidChallans';
import { useDispatchChallans, DispatchChallan } from '../hooks/DispatchChallanRow';
import { challanPaymentApi, ChallanPayment } from '../api/api';
import { formatDisplay } from '../components/CalendarModal';

const PAGE_SIZE = 5;
const inr = (n: any) => `₹${Number(n ?? 0).toLocaleString('en-IN')}`;
const input = { borderWidth: 1, borderColor: '#ddd', borderRadius: 8, padding: 10, color: '#111' };

const METHOD_LABEL: Record<string, string> = {
  RAZORPAY: 'Razorpay', UPI: 'UPI', BANK_TRANSFER: 'Bank Transfer', CHEQUE: 'Cheque',
};

const safeDate = (v?: string) => {
  const d = new Date(v || '');
  return isNaN(d.getTime()) ? null : d;
};

// "Show previous" / "Show more" — swaps the 5 entries on screen for the previous / next 5.
function Pager({ page, hasNext, onChange }: { page: number; hasNext: boolean; onChange: (p: number) => void }) {
  if (page === 0 && !hasNext) return null;
  return (
    <View style={s.pager}>
      {page > 0 ? (
        <TouchableOpacity style={s.moreBtn} onPress={() => onChange(page - 1)}>
          <Text style={s.moreTxt}>‹ Show previous</Text>
        </TouchableOpacity>
      ) : <View style={{ width: 100 }} />}
      <Text style={s.pageTxt}>Page {page + 1}</Text>
      {hasNext ? (
        <TouchableOpacity style={s.moreBtn} onPress={() => onChange(page + 1)}>
          <Text style={s.moreTxt}>Show more ›</Text>
        </TouchableOpacity>
      ) : <View style={{ width: 100 }} />}
    </View>
  );
}

export default function ChallanPaymentsScreen({ navigation }: any) {
  const { user } = useContext(AppContext);
  const partyName = user?.name ?? '';

  const { loading, refreshing, error, challans, refresh, retry } = useDispatchChallans(partyName);
  const { unpaid, error: dueError, reload } = useUnpaidChallans(partyName);

  const [history, setHistory] = useState<ChallanPayment[] | null>(null);
  const [historyError, setHistoryError] = useState('');
  const [unpaidPage, setUnpaidPage] = useState(0);
  const [historyPage, setHistoryPage] = useState(0);
  const [payFor, setPayFor] = useState<DispatchChallan | null>(null);
  const [amount, setAmount] = useState('');
  const [saving, setSaving] = useState(false);

  const loadHistory = React.useCallback(async () => {
    setHistoryError('');
    try {
      const res = await challanPaymentApi.mine();
      setHistory(Array.isArray(res.data) ? res.data : []);
    } catch {
      setHistoryError('Could not load payment history.');
    }
  }, []);

  React.useEffect(() => { loadHistory(); }, [loadHistory]);

  // challans are already newest first; keep only the ones with a balance due
  const unpaidList = useMemo(
    () => challans.filter((c) => unpaid?.has(c.id)),
    [challans, unpaid],
  );

  const paidList = useMemo(
    () => (history ?? [])
      .filter((p) => p.status === 'CONFIRMED')
      .sort((a, b) => (safeDate(b.createdAt)?.getTime() ?? 0) - (safeDate(a.createdAt)?.getTime() ?? 0)
        || (b.id ?? 0) - (a.id ?? 0)),
    [history],
  );

  const totalDue = useMemo(
    () => Array.from(unpaid?.values() ?? []).reduce((s, v) => s + v, 0),
    [unpaid],
  );
  const totalPaid = useMemo(
    () => paidList.reduce((s, p) => s + Number(p.amount ?? 0), 0),
    [paidList],
  );

  const reloadAll = () => { refresh(); reload(); loadHistory(); };

  const openPay = (item: DispatchChallan) => {
    setPayFor(item);
    setAmount(String(unpaid?.get(item.id) ?? ''));
  };

  const startPayment = async () => {
    if (!payFor) return;
    const challan = payFor;
    setSaving(true);
    try {
      const { data: order } = await challanPaymentApi.createOrder({ challanId: challan.id, amount: Number(amount) });
      setPayFor(null); // close our modal before Razorpay opens
      const result: any = await RazorpayCheckout.open({
        key: order.keyId,
        order_id: order.orderId,
        amount: order.amount,
        currency: 'INR',
        name: 'Dispatch Challan Payment',
        description: `Challan No. ${challan.challanNo ?? challan.id}`,
        prefill: { name: partyName },
        theme: { color: '#10B981' },
      });
      try {
        await challanPaymentApi.verify({
          orderId: result.razorpay_order_id,
          paymentId: result.razorpay_payment_id,
          signature: result.razorpay_signature,
        });
        Alert.alert('Payment successful', 'Your account has been updated.');
      } catch {
        Alert.alert('Payment not yet recorded',
          `Do not pay again. Contact us with payment ID ${result.razorpay_payment_id}.`);
      }
      reloadAll();
    } catch (e: any) {
      // Also reached when the user closes Razorpay.
      Alert.alert('Payment not completed', e?.response?.data?.error ?? e?.description ?? 'Please try again.');
    } finally {
      setSaving(false);
    }
  };

  const ready = !loading && unpaid !== null && history !== null;
  const failed = error || dueError || historyError;

  return (
    <View style={s.container}>
      <View style={s.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={s.backBtn}>
          <Text style={s.backTxt}>‹</Text>
        </TouchableOpacity>
        <Text style={s.headerTitle}>Payments</Text>
        <View style={{ width: 36 }} />
      </View>

      {failed && !ready ? (
        <View style={s.center}>
          <Text style={s.errorTxt}>{error || dueError || historyError}</Text>
          <TouchableOpacity style={s.retryBtn} onPress={() => { retry(); reload(); loadHistory(); }}>
            <Text style={s.retryTxt}>Retry</Text>
          </TouchableOpacity>
        </View>
      ) : !ready ? (
        <View style={s.center}><ActivityIndicator size="large" color="#10B981" /></View>
      ) : (
        <ScrollView
          contentContainerStyle={{ padding: 16, paddingBottom: 32 }}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={reloadAll} tintColor="#10B981" colors={['#10B981']} />
          }
        >
          {/* Summary */}
          <View style={s.summaryRow}>
            <View style={[s.summaryCard, { backgroundColor: '#FEF3C7' }]}>
              <Text style={s.summaryLabel}>Total Due</Text>
              <Text style={[s.summaryValue, { color: '#b45309' }]}>{inr(totalDue)}</Text>
            </View>
            <View style={[s.summaryCard, { backgroundColor: '#DCFCE7' }]}>
              <Text style={s.summaryLabel}>Total Paid</Text>
              <Text style={[s.summaryValue, { color: '#15803D' }]}>{inr(totalPaid)}</Text>
            </View>
          </View>

          {/* Unpaid challans */}
          <Text style={s.sectionTitle}>Unpaid Challans</Text>
          {unpaidList.length === 0 ? (
            <Text style={s.emptyTxt}>No unpaid challans. You're all caught up ✅</Text>
          ) : (
            unpaidList.slice(unpaidPage * PAGE_SIZE, (unpaidPage + 1) * PAGE_SIZE).map((item) => (
              <View key={item.id} style={s.card}>
                <View style={s.cardRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={s.cardTitle}>Challan No. {item.challanNo || '—'}</Text>
                    <Text style={s.cardSub}>
                      {(() => { const d = safeDate(item.date || item.dated); return d ? formatDisplay(d) : '—'; })()}
                    </Text>
                    <Text style={s.cardMeta}>Net Amt: {inr(item.netAmt)}</Text>
                  </View>
                  <View style={[s.badge, { backgroundColor: '#FEF3C7' }]}>
                    <Text style={[s.badgeTxt, { color: '#b45309' }]}>DUE {inr(unpaid?.get(item.id))}</Text>
                  </View>
                </View>
                <TouchableOpacity style={s.payBtn} onPress={() => openPay(item)}>
                  <Text style={s.payBtnTxt}>Pay</Text>
                </TouchableOpacity>
              </View>
            ))
          )}
          <Pager
            page={unpaidPage}
            hasNext={unpaidList.length > (unpaidPage + 1) * PAGE_SIZE}
            onChange={setUnpaidPage}
          />

          {/* Payment history */}
          <Text style={[s.sectionTitle, { marginTop: 24 }]}>Payment History</Text>
          {paidList.length === 0 ? (
            <Text style={s.emptyTxt}>No payments made yet.</Text>
          ) : (
            paidList.slice(historyPage * PAGE_SIZE, (historyPage + 1) * PAGE_SIZE).map((p, idx) => {
              const d = safeDate(p.createdAt);
              return (
                <View key={p.id ?? idx} style={s.card}>
                  <View style={s.cardRow}>
                    <View style={{ flex: 1 }}>
                      <Text style={s.cardTitle}>Challan No. {p.challanNo || p.challanId}</Text>
                      <Text style={s.cardSub}>{d ? formatDisplay(d) : '—'}</Text>
                      <Text style={s.cardMeta}>
                        {METHOD_LABEL[p.method ?? ''] ?? p.method ?? '—'}
                        {p.reference ? ` · Ref: ${p.reference}` : ''}
                      </Text>
                    </View>
                    <View style={{ alignItems: 'flex-end' }}>
                      <Text style={s.cardAmt}>{inr(p.amount)}</Text>
                      <View style={[s.badge, { backgroundColor: '#DCFCE7' }]}>
                        <Text style={[s.badgeTxt, { color: '#15803D' }]}>PAID</Text>
                      </View>
                    </View>
                  </View>
                </View>
              );
            })
          )}
          <Pager
            page={historyPage}
            hasNext={paidList.length > (historyPage + 1) * PAGE_SIZE}
            onChange={setHistoryPage}
          />
        </ScrollView>
      )}

      <Modal visible={payFor !== null} transparent animationType="slide" onRequestClose={() => setPayFor(null)}>
        <View style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.4)' }}>
          <View style={{ backgroundColor: '#fff', padding: 20, gap: 10 }}>
            <Text style={s.cardTitle}>Pay Challan No. {payFor?.challanNo}</Text>
            <TextInput style={input} value={amount} onChangeText={setAmount} keyboardType="decimal-pad"
              placeholder="Amount to pay" placeholderTextColor="#9ca3af" />
            <TouchableOpacity style={s.payBtn} disabled={saving} onPress={startPayment}>
              <Text style={s.payBtnTxt}>{saving ? 'Please wait…' : 'Pay with Razorpay'}</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={() => setPayFor(null)} style={{ alignSelf: 'center', padding: 8 }}>
              <Text style={{ color: '#6b7280' }}>Cancel</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F8FAFC' },

  header: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: 12, paddingTop: 54, paddingBottom: 14,
    backgroundColor: '#FFFFFF', borderBottomWidth: 1, borderBottomColor: '#E2E8F0',
  },
  backBtn: { width: 36, height: 36, justifyContent: 'center', alignItems: 'center' },
  backTxt: { fontSize: 26, fontWeight: '800', color: '#10B981' },
  headerTitle: { fontSize: 17, fontWeight: '800', color: '#0F172A' },

  summaryRow: { flexDirection: 'row', gap: 12, marginBottom: 20 },
  summaryCard: { flex: 1, borderRadius: 14, padding: 14 },
  summaryLabel: { fontSize: 11, fontWeight: '700', color: '#475569', marginBottom: 4 },
  summaryValue: { fontSize: 18, fontWeight: '800' },

  sectionTitle: { fontSize: 15, fontWeight: '800', color: '#0F172A', marginBottom: 10 },

  card: {
    backgroundColor: '#FFFFFF', borderRadius: 14, padding: 14, marginBottom: 12,
    borderWidth: 1, borderColor: '#E2E8F0',
    shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.05, shadowRadius: 6, elevation: 2,
  },
  cardRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  cardTitle: { fontSize: 15, fontWeight: '800', color: '#0F172A' },
  cardSub: { fontSize: 12, color: '#64748B', marginTop: 2 },
  cardMeta: { fontSize: 12, color: '#94A3B8', marginTop: 4 },
  cardAmt: { fontSize: 15, fontWeight: '800', color: '#059669' },

  badge: { marginTop: 4, paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999 },
  badgeTxt: { fontSize: 10, fontWeight: '800', letterSpacing: 0.3 },

  payBtn: {
    marginTop: 12, backgroundColor: '#10B981', borderRadius: 10, paddingVertical: 10,
    alignItems: 'center', justifyContent: 'center',
  },
  payBtnTxt: { color: '#fff', fontWeight: '800', fontSize: 13 },

  pager: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 4 },
  pageTxt: { color: '#94A3B8', fontSize: 12 },
  moreBtn: { padding: 10 },
  moreTxt: { color: '#10B981', fontWeight: '700' },

  center: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingTop: 60, paddingHorizontal: 24 },
  errorTxt: { fontSize: 14, color: '#DC2626', textAlign: 'center', marginBottom: 12 },
  retryBtn: { backgroundColor: '#10B981', borderRadius: 10, paddingVertical: 10, paddingHorizontal: 20 },
  retryTxt: { color: '#fff', fontWeight: '700' },
  emptyTxt: { fontSize: 13, color: '#94A3B8', textAlign: 'center', paddingVertical: 12 },
});