/**
 * DispatchChallanListScreen.tsx
 *
 * Party-facing, VIEW-ONLY list of their own dispatch challans.
 *
 * - By default (no dates chosen) the latest 5 challans are shown,
 *   newest first. "Show more" REPLACES them with the next 5 (and
 *   "Show previous" goes back) — entries do not pile up.
 * - If the user picks a From and/or To date, only challans inside
 *   that range are shown (still newest first, 5 at a time).
 * - Tapping a card expands it in place to show the item-level rows.
 * - Payments are NOT made here — see ChallanPaymentsScreen (dashboard > Payments).
 */

import React, { useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  View, Text, TouchableOpacity, StyleSheet, FlatList,
  RefreshControl, ActivityIndicator, Alert,
} from 'react-native';
import { AppContext } from '../context/AppContext';
import { useDispatchChallans, DispatchChallan, dispatchChallanTotals } from '../hooks/DispatchChallanRow';
import CalendarModal, { toISODate, formatDisplay } from '../components/CalendarModal';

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
  const [page, setPage] = useState(0);
  const listRef = useRef<FlatList<DispatchChallan>>(null);

  const hasRange = fromDate !== null || toDate !== null;

  // No dates chosen  -> all of this party's challans (already newest first)
  // Dates chosen     -> only challans inside that range (newest first)
  const filtered = useMemo(() => {
    if (!hasRange) return challans;
    const from = fromDate ? toISODate(fromDate) : '1900-01-01';
    const to   = toDate   ? toISODate(toDate)   : toISODate(new Date());
    return filterByRange(from, to);
  }, [hasRange, challans, filterByRange, fromDate, toDate]);

  const displayed = filtered.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE);
  const hasNext = filtered.length > (page + 1) * PAGE_SIZE;

  const goToPage = (p: number) => {
    setPage(p);
    setExpandedId(null);
    listRef.current?.scrollToOffset({ offset: 0, animated: false });
  };

  // Start again from the first 5 whenever the date range changes
  useEffect(() => setPage(0), [fromDate, toDate]);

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
            <Text style={[s.chevron, expanded && s.chevronUp]}>›</Text>
          </View>
        </View>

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

      {loading ? (
        <View style={s.center}><ActivityIndicator size="large" color="#d97706" /></View>
      ) : error ? (
        <View style={s.center}>
          <Text style={s.errorTxt}>{error}</Text>
          <TouchableOpacity style={s.retryBtn} onPress={retry}>
            <Text style={s.retryTxt}>Retry</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <FlatList
          ref={listRef}
          data={displayed}
          keyExtractor={(item) => String(item.id)}
          renderItem={renderItem}
          contentContainerStyle={{ padding: 16, paddingBottom: 32 }}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor="#d97706" colors={['#d97706']} />
          }
          ListFooterComponent={
            page > 0 || hasNext ? (
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 10 }}>
                {page > 0 ? (
                  <TouchableOpacity style={{ padding: 10 }} onPress={() => goToPage(page - 1)}>
                    <Text style={{ color: '#d97706', fontWeight: '700' }}>‹ Show previous</Text>
                  </TouchableOpacity>
                ) : <View style={{ width: 100 }} />}
                <Text style={{ color: '#94A3B8', fontSize: 12 }}>Page {page + 1}</Text>
                {hasNext ? (
                  <TouchableOpacity style={{ padding: 10 }} onPress={() => goToPage(page + 1)}>
                    <Text style={{ color: '#d97706', fontWeight: '700' }}>Show more ›</Text>
                  </TouchableOpacity>
                ) : <View style={{ width: 100 }} />}
              </View>
            ) : null
          }
          ListEmptyComponent={
            <View style={s.center}>
              <Text style={s.emptyTxt}>
                {hasRange ? 'No challans in this date range.' : 'No dispatch challans yet.'}
              </Text>
            </View>
          }
        />
      )}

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