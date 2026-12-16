/**
 * DispatchChallanListScreen.tsx
 *
 * Party-facing list of their own UNPAID dispatch challans.
 *
 * - By default (no dates chosen) the latest 5 unpaid challans are shown,
 *   newest first, and "Show more" loads 5 more each time.
 * - If the user picks a From and/or To date, only unpaid challans inside
 *   that range are shown (still newest first, 5 at a time).
 * - Tapping a card expands it in place to show the item-level rows.
 */

import React, { useContext, useEffect, useMemo, useState } from 'react';
import {
  View, Text, TouchableOpacity, StyleSheet, FlatList,
  RefreshControl, ActivityIndicator, Alert,
  Modal, TextInput,
} from 'react-native';
// npm install react-native-razorpay  (then pod install for iOS)
import { AppContext } from '../context/AppContext';
import RazorpayCheckout from 'react-native-razorpay';
import { useUnpaidChallans } from '../hooks/useUnpaidChallans';
import { challanPaymentApi } from '../api/api';
import { useDispatchChallans, DispatchChallan, dispatchChallanTotals } from '../hooks/DispatchChallanRow';
import CalendarModal, { toISODate, formatDisplay } from '../components/CalendarModal';

// Public identifier only — safe to ship inside the app.
// The key SECRET must live only on your backend (env var), never here.
const RAZORPAY_KEY_ID = 'rzp_test_RlsdeJP7YBOLHZ';

const input = { borderWidth: 1, borderColor: '#ddd', borderRadius: 8, padding: 10, color: '#111' };

const PAGE_SIZE = 5;

export default function DispatchChallanListScreen({ navigation }: any) {
  const { user } = useContext(AppContext);
  const partyName = user?.name ?? '';

  const { loading, refreshing, error, challans, filterByRange, refresh, retry } =
    useDispatchChallans(partyName);

  // No default dates — null means "not chosen" (placeholder is shown)
  const [fromDate, setFromDate] = useState<Date | null>(null);
  const [toDate, setToDate] = useState<Date | null>(null);
  const [pickerFor, setPickerFor] = useState<'from' | 'to' | null>(null);
  const [expandedId, setExpandedId] = useState<number | null>(null);
  const [visible, setVisible] = useState(PAGE_SIZE);
  const [payFor, setPayFor] = useState<DispatchChallan | null>(null);
  const [amount, setAmount] = useState('');
  const [saving, setSaving] = useState(false);
  const { unpaid, error: dueError, reload } = useUnpaidChallans(partyName);

  const hasRange = fromDate !== null || toDate !== null;

  // No dates chosen  -> all of this party's challans (already newest first)
  // Dates chosen     -> only challans inside that range (newest first)
  const filtered = useMemo(() => {
    if (!hasRange) return challans;
    const from = fromDate ? toISODate(fromDate) : '1900-01-01';
    const to   = toDate   ? toISODate(toDate)   : toISODate(new Date());
    return filterByRange(from, to);
  }, [hasRange, challans, filterByRange, fromDate, toDate]);

  const unpaidList = useMemo(
    () => filtered.filter((c) => unpaid?.has(c.id)),
    [filtered, unpaid],
  );
  const displayed = unpaidList.slice(0, visible);

  // Start again from the first 5 whenever the date range changes
  useEffect(() => setVisible(PAGE_SIZE), [fromDate, toDate]);

  const handleSelectDate = (d: Date) => {
    if (pickerFor === 'from') {
      if (toDate && d > toDate) {
        Alert.alert('Invalid range', 'From date cannot be after To date.');
        return;
      }
      setFromDate(d);
    } else if (pickerFor === 'to') {
      if (fromDate && d < fromDate) {
        Alert.alert('Invalid range', 'To date cannot be before From date.');
        return;
      }
      setToDate(d);
    }
  };

  const clearDates = () => {
    setFromDate(null);
    setToDate(null);
  };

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
        theme: { color: '#d97706' },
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
      refresh();
      reload();
    } catch (e: any) {
      // Also reached when the user closes Razorpay.
      Alert.alert('Payment not completed', e?.response?.data?.error ?? e?.description ?? 'Please try again.');
    } finally {
      setSaving(false);
    }
  };

  const renderItem = ({ item }: { item: DispatchChallan }) => {
    const { totalBoxes, totalPcs } = dispatchChallanTotals(item);
    const expanded = expandedId === item.id;
    const rows = Array.isArray(item.rows) ? item.rows : [];

    return (
      <TouchableOpacity
        style={s.card}
        activeOpacity={0.85}
        onPress={() => setExpandedId(expanded ? null : item.id)}
      >
        <View style={s.cardRow}>
          <View style={{ flex: 1 }}>
            <Text style={s.cardTitle}>Challan No. {item.challanNo || '—'}</Text>
            <Text style={s.cardSub}>{formatDisplay(new Date(item.date || item.dated || ''))}</Text>
            <Text style={s.cardMeta}>
              {item.station || item.destination || '—'} · {totalBoxes} box · {totalPcs} pcs
            </Text>
          </View>
          <View style={{ alignItems: 'flex-end' }}>
            <Text style={s.cardAmt}>₹{Number(item.netAmt ?? 0).toLocaleString('en-IN')}</Text>
            <View style={[s.statusBadge, s.statusBadgePending]}>
              <Text style={[s.statusBadgeTxt, s.statusBadgeTxtPending]}>
                DUE ₹{Number(unpaid?.get(item.id) ?? 0).toLocaleString('en-IN')}
              </Text>
            </View>
            <Text style={[s.chevron, expanded && s.chevronUp]}>›</Text>
          </View>
        </View>

        <TouchableOpacity style={s.payBtn} onPress={() => openPay(item)}>
          <Text style={s.payBtnTxt}>Pay</Text>
        </TouchableOpacity>

        {expanded && (
          <View style={s.detail}>
            {item.brokerName ? <Text style={s.detailLine}>BY A/C: {item.brokerName}</Text> : null}
            {item.transportName ? <Text style={s.detailLine}>Transport: {item.transportName}</Text> : null}
            {item.serialNo ? <Text style={s.detailLine}>Serial No: {item.serialNo}</Text> : null}

            <View style={s.rowHeaderLine}>
              <Text style={[s.rowHeaderTxt, { flex: 2 }]}>Art / Desc</Text>
              <Text style={[s.rowHeaderTxt, s.rowNumTxt]}>Size</Text>
              <Text style={[s.rowHeaderTxt, s.rowNumTxt]}>Box</Text>
              <Text style={[s.rowHeaderTxt, s.rowNumTxt]}>Pcs</Text>
              <Text style={[s.rowHeaderTxt, s.rowNumTxt]}>Amt</Text>
            </View>

            {rows.length === 0 ? (
              <Text style={s.detailLine}>No item rows on this challan.</Text>
            ) : (
              rows.map((r, idx) => (
                <View key={idx} style={s.rowLine}>
                  <Text style={[s.rowTxt, { flex: 2 }]} numberOfLines={1}>
                    {r.artNo || '—'}{r.description ? ` · ${r.description}` : ''}
                  </Text>
                  <Text style={[s.rowTxt, s.rowNumTxt]}>{r.size || '—'}</Text>
                  <Text style={[s.rowTxt, s.rowNumTxt]}>{r.box ?? '—'}</Text>
                  <Text style={[s.rowTxt, s.rowNumTxt]}>{r.pcs ?? '—'}</Text>
                  <Text style={[s.rowTxt, s.rowNumTxt]}>{r.amt ?? '—'}</Text>
                </View>
              ))
            )}

            <View style={s.totalsLine}>
              <Text style={s.totalsTxt}>Total: {totalBoxes} box · {totalPcs} pcs</Text>
              <Text style={s.totalsTxt}>Net Amt: ₹{Number(item.netAmt ?? 0).toLocaleString('en-IN')}</Text>
            </View>
          </View>
        )}
      </TouchableOpacity>
    );
  };

  return (
    <View style={s.container}>
      <View style={s.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={s.backBtn}>
          <Text style={s.backTxt}>‹</Text>
        </TouchableOpacity>
        <Text style={s.headerTitle}>Dispatch Challans</Text>
        <View style={{ width: 36 }} />
      </View>

      <View style={s.filterRow}>
        <TouchableOpacity style={s.dateChip} onPress={() => setPickerFor('from')}>
          <Text style={s.dateChipLabel}>From</Text>
          <Text style={[s.dateChipValue, !fromDate && s.dateChipPlaceholder]}>
            {fromDate ? formatDisplay(fromDate) : 'Select date'}
          </Text>
        </TouchableOpacity>
        <Text style={s.dateSep}>→</Text>
        <TouchableOpacity style={s.dateChip} onPress={() => setPickerFor('to')}>
          <Text style={s.dateChipLabel}>To</Text>
          <Text style={[s.dateChipValue, !toDate && s.dateChipPlaceholder]}>
            {toDate ? formatDisplay(toDate) : 'Select date'}
          </Text>
        </TouchableOpacity>
        {hasRange && (
          <TouchableOpacity style={s.clearBtn} onPress={clearDates}>
            <Text style={s.clearBtnTxt}>Clear</Text>
          </TouchableOpacity>
        )}
      </View>

      {loading || (!unpaid && !dueError) ? (
        <View style={s.center}><ActivityIndicator size="large" color="#d97706" /></View>
      ) : error || dueError ? (
        <View style={s.center}>
          <Text style={s.errorTxt}>{error || dueError}</Text>
          <TouchableOpacity style={s.retryBtn} onPress={() => { retry(); reload(); }}>
            <Text style={s.retryTxt}>Retry</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <FlatList
          data={displayed}
          keyExtractor={(item) => String(item.id)}
          renderItem={renderItem}
          contentContainerStyle={{ padding: 16, paddingBottom: 32 }}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={() => { refresh(); reload(); }} tintColor="#d97706" colors={['#d97706']} />
          }
          ListFooterComponent={
            unpaidList.length > visible ? (
              <TouchableOpacity style={{ alignSelf: 'center', padding: 10 }} onPress={() => setVisible((v) => v + PAGE_SIZE)}>
                <Text style={{ color: '#d97706', fontWeight: '700' }}>Show more</Text>
              </TouchableOpacity>
            ) : null
          }
          ListEmptyComponent={
            <View style={s.center}>
              <Text style={s.emptyTxt}>
                {hasRange ? 'No unpaid challans in this date range.' : 'No unpaid challans.'}
              </Text>
            </View>
          }
        />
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

      <CalendarModal
        visible={pickerFor !== null}
        initialDate={(pickerFor === 'from' ? fromDate : toDate) ?? new Date()}
        maxDate={new Date()}
        onSelect={handleSelectDate}
        onClose={() => setPickerFor(null)}
      />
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
  backTxt: { fontSize: 26, fontWeight: '800', color: '#d97706' },
  headerTitle: { fontSize: 17, fontWeight: '800', color: '#0F172A' },

  filterRow: {
    flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 12,
    backgroundColor: '#FFFFFF', borderBottomWidth: 1, borderBottomColor: '#E2E8F0', gap: 8,
  },
  dateChip: {
    flex: 1, backgroundColor: '#FFF7ED', borderRadius: 12, paddingVertical: 8, paddingHorizontal: 12,
    borderWidth: 1, borderColor: '#FED7AA',
  },
  dateChipLabel: { fontSize: 10, fontWeight: '700', color: '#c2410c', marginBottom: 2 },
  dateChipValue: { fontSize: 13, fontWeight: '700', color: '#1f2937' },
  dateChipPlaceholder: { color: '#9ca3af', fontWeight: '500' },
  dateSep: { fontSize: 14, color: '#9ca3af', fontWeight: '700' },
  clearBtn: { paddingHorizontal: 6, paddingVertical: 8 },
  clearBtnTxt: { fontSize: 12, fontWeight: '700', color: '#DC2626' },

  pendingFilterRow: {
    flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 10,
    backgroundColor: '#FFFFFF', borderBottomWidth: 1, borderBottomColor: '#E2E8F0', gap: 8,
  },
  checkbox: {
    width: 18, height: 18, borderRadius: 4, borderWidth: 1.5, borderColor: '#CBD5E1',
    alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFFFFF',
  },
  checkboxChecked: { backgroundColor: '#d97706', borderColor: '#d97706' },
  checkboxTick: { color: '#fff', fontSize: 12, fontWeight: '900' },
  pendingFilterTxt: { fontSize: 13, fontWeight: '600', color: '#334155' },

  statusBadge: {
    marginTop: 4, paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999,
  },
  statusBadgePaid: { backgroundColor: '#DCFCE7' },
  statusBadgePending: { backgroundColor: '#FEF3C7' },
  statusBadgeTxt: { fontSize: 10, fontWeight: '800', letterSpacing: 0.3 },
  statusBadgeTxtPaid: { color: '#15803D' },
  statusBadgeTxtPending: { color: '#b45309' },

  payBtn: {
    marginTop: 12, backgroundColor: '#d97706', borderRadius: 10, paddingVertical: 10,
    alignItems: 'center', justifyContent: 'center',
  },
  payBtnTxt: { color: '#fff', fontWeight: '800', fontSize: 13 },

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
  chevron: { fontSize: 20, color: '#CBD5E1', fontWeight: '800', marginTop: 2, transform: [{ rotate: '90deg' }] },
  chevronUp: { transform: [{ rotate: '-90deg' }] },

  detail: {
    marginTop: 12, paddingTop: 12, borderTopWidth: 1, borderTopColor: '#F1F5F9',
  },
  detailLine: { fontSize: 12, color: '#475569', marginBottom: 3 },

  rowHeaderLine: {
    flexDirection: 'row', marginTop: 8, marginBottom: 4, paddingBottom: 4,
    borderBottomWidth: 1, borderBottomColor: '#E2E8F0',
  },
  rowHeaderTxt: { fontSize: 10, fontWeight: '800', color: '#94A3B8', textTransform: 'uppercase' },
  rowLine: { flexDirection: 'row', paddingVertical: 4 },
  rowTxt: { fontSize: 12, color: '#334155' },
  rowNumTxt: { flex: 1, textAlign: 'right' },

  totalsLine: {
    flexDirection: 'row', justifyContent: 'space-between', marginTop: 10, paddingTop: 8,
    borderTopWidth: 1, borderTopColor: '#E2E8F0',
  },
  totalsTxt: { fontSize: 12, fontWeight: '800', color: '#0F172A' },

  center: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingTop: 60, paddingHorizontal: 24 },
  errorTxt: { fontSize: 14, color: '#DC2626', textAlign: 'center', marginBottom: 12 },
  retryBtn: { backgroundColor: '#d97706', borderRadius: 10, paddingVertical: 10, paddingHorizontal: 20 },
  retryTxt: { color: '#fff', fontWeight: '700' },
  emptyTxt: { fontSize: 14, color: '#94A3B8', textAlign: 'center' },
});