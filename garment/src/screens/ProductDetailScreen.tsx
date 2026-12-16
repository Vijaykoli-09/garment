import React, { useState, useContext, useCallback, useMemo } from 'react';
import {
  View, Text, StyleSheet, TouchableOpacity, ScrollView,
  Alert, StatusBar, Modal, Dimensions, Image,
} from 'react-native';
import { AppContext } from '../context/AppContext';
import { ShadeInfo } from './ProductListScreen';

const { width } = Dimensions.get('window');
const GST = 0.18;

function getMyPrice(pricing: any, type?: string | null): number {
  if (type === 'Wholesaler')      return pricing?.wholeSeller     ?? 0;
  if (type === 'Semi_Wholesaler') return pricing?.semiWholeSeller ?? 0;
  return pricing?.retailer ?? 0;
}

function getVisiblePrices(pricing: any, type?: string | null) {
  const tiers = [];
  if (type === 'Wholesaler') {
    tiers.push({ label: 'Wholesaler',      price: pricing?.wholeSeller     ?? 0 });
    tiers.push({ label: 'Semi Wholesaler', price: pricing?.semiWholeSeller ?? 0 });
    tiers.push({ label: 'Retailer',        price: pricing?.retailer        ?? 0 });
  } else if (type === 'Semi_Wholesaler') {
    tiers.push({ label: 'Semi Wholesaler', price: pricing?.semiWholeSeller ?? 0 });
    tiers.push({ label: 'Retailer',        price: pricing?.retailer        ?? 0 });
  } else {
    tiers.push({ label: 'Retailer', price: pricing?.retailer ?? 0 });
  }
  return tiers;
}

function getMyMinBox(minBox: any, type?: string | null): number {
  if (type === 'Wholesaler')      return minBox?.wholeSeller     ?? 10;
  if (type === 'Semi_Wholesaler') return minBox?.semiWholeSeller ?? 8;
  return minBox?.retailer ?? 5;
}

// Simple heuristic color for shade swatches
function getSwatchColor(name: string): string {
  const n = (name ?? '').toLowerCase();
  if (n.includes('red'))    return '#ef4444';
  if (n.includes('blue'))   return '#3b82f6';
  if (n.includes('green'))  return '#22c55e';
  if (n.includes('yellow')) return '#eab308';
  if (n.includes('black'))  return '#111827';
  if (n.includes('white'))  return '#e5e7eb';
  if (n.includes('grey') || n.includes('gray')) return '#9ca3af';
  if (n.includes('pink'))   return '#ec4899';
  if (n.includes('orange')) return '#f97316';
  if (n.includes('purple')) return '#a855f7';
  if (n.includes('brown'))  return '#92400e';
  if (n.includes('navy'))   return '#1e3a8a';
  if (n.includes('maroon')) return '#881337';
  return '#94a3b8';
}

// One table row = one size + shade combination
interface OrderRow {
  key:   string;
  size:  string;
  shade: ShadeInfo | null;
}

export default function ProductDetailScreen({ route, navigation }: any) {
  const { product } = route.params;
  const { addToCart, user } = useContext(AppContext);

  const pricePerBox = getMyPrice(product.pricing, user?.type);
  const minBoxes    = getMyMinBox(product.minBox, user?.type);
  const pcsPerBox   = product.boxQuantity ?? 12;
  const shades: ShadeInfo[] = product.shades ?? [];
  const sizes: string[]     = product.sizes  ?? [];

  const [activeImg, setActiveImg]   = useState(0);
  const [fullScreen, setFullScreen] = useState(false);

  // boxes per row, keyed by `${size}|${shadeCode}` — every row starts at 0
  const [qty, setQty] = useState<Record<string, number>>({});

  // Build every size × shade combination (shade-wise grouping)
  const rows: OrderRow[] = useMemo(() => {
    const shadeList: (ShadeInfo | null)[] = shades.length > 0 ? shades : [null];
    const sizeList = sizes.length > 0 ? sizes : [''];
    const out: OrderRow[] = [];
    for (const sh of shadeList) {
      for (const sz of sizeList) {
        out.push({ key: `${sz}|${sh?.shadeCode ?? ''}`, size: sz, shade: sh });
      }
    }
    return out;
  }, [product]);

  const getQty = (key: string) => qty[key] ?? 0;

  // First "+" jumps straight to the minimum box count, then +1 each tap
  const increment = (key: string) =>
    setQty(prev => {
      const cur = prev[key] ?? 0;
      return { ...prev, [key]: cur === 0 ? minBoxes : cur + 1 };
    });

  // "−" goes down 1 at a time; from the minimum it drops back to 0
  const decrement = (key: string) =>
    setQty(prev => {
      const cur = prev[key] ?? 0;
      if (cur <= 0) return prev;
      return { ...prev, [key]: cur <= minBoxes ? 0 : cur - 1 };
    });

  const visiblePrices = getVisiblePrices(product.pricing, user?.type);
  const pricePerPc    = pcsPerBox > 0 ? (pricePerBox / pcsPerBox) : 0;
  const typeLabel     = user?.type?.replace('_', ' ') ?? 'Retailer';

  // Totals across all rows
  const selectedRows = rows.filter(r => getQty(r.key) > 0);
  const totalBoxes   = selectedRows.reduce((sum, r) => sum + getQty(r.key), 0);
  const totalPcs     = totalBoxes * pcsPerBox;
  const subtotal     = totalBoxes * pricePerBox;
  const gstAmt       = subtotal * GST;
  const total        = subtotal + gstAmt;

  const canAfford    = true; // credit limit no longer applies to orders
  const canAddToCart = totalBoxes > 0 && canAfford;

  const handleAddToCart = useCallback(() => {
    if (totalBoxes === 0) {
      Alert.alert('Add Quantity', 'Please add boxes for at least one size.');
      return;
    }

    selectedRows.forEach(r => {
      const shade = r.shade ?? { shadeName: '', shadeCode: '' };
      addToCart(
        { ...product, selectedSize: r.size },
        getQty(r.key),
        pcsPerBox,
        pricePerBox,
        shade,
      );
    });

    const lines = selectedRows
      .map(r => `${r.size}${r.shade ? ` · ${r.shade.shadeName}` : ''}: ${getQty(r.key)} box${getQty(r.key) > 1 ? 'es' : ''}`)
      .join('\n');

    setQty({}); // reset table after adding

    Alert.alert(
      '✅ Added to Cart',
      `${product.name}\n${lines}\n\nTotal: ${totalBoxes} boxes · ${totalPcs} pcs`,
      [
        { text: 'Continue Shopping', style: 'cancel' },
        { text: 'View Cart →', onPress: () => navigation.navigate('Cart') },
      ]
    );
  }, [qty, totalBoxes, totalPcs, pcsPerBox, pricePerBox, selectedRows]);

  return (
    <>
      <StatusBar backgroundColor="#fff" barStyle="dark-content" />

      {/* Full-screen image modal */}
      <Modal visible={fullScreen} transparent animationType="fade"
        onRequestClose={() => setFullScreen(false)}>
        <View style={s.fsOverlay}>
          <TouchableOpacity style={s.fsClose} onPress={() => setFullScreen(false)}>
            <Text style={s.fsCloseTxt}>✕</Text>
          </TouchableOpacity>
          {product.images?.length > 0
            ? <Image source={{ uri: product.images[activeImg] }}
                style={{ width, height: width }} resizeMode="contain" />
            : <Text style={{ fontSize: 80, color: '#fff' }}>👕</Text>
          }
        </View>
      </Modal>

      <ScrollView style={s.container} showsVerticalScrollIndicator={false}>

        {/* Product image */}
        <TouchableOpacity onPress={() => product.images?.length > 0 && setFullScreen(true)}>
          {product.images?.length > 0
            ? <Image source={{ uri: product.images[activeImg] }} style={s.mainImg} resizeMode="cover" />
            : <View style={s.imgPh}><Text style={{ fontSize: 80 }}>👕</Text></View>
          }
          {product.images?.length > 0 && (
            <View style={s.zoomHint}><Text style={s.zoomTxt}>🔍 Tap to enlarge</Text></View>
          )}
        </TouchableOpacity>

        {/* Thumbnail strip */}
        {product.images?.length > 1 && (
          <View style={s.thumbRow}>
            {product.images.map((uri: string, i: number) => (
              <TouchableOpacity key={i} onPress={() => setActiveImg(i)}>
                <Image source={{ uri }}
                  style={[s.thumb, { borderColor: i === activeImg ? '#2563EB' : 'transparent' }]} />
              </TouchableOpacity>
            ))}
          </View>
        )}

        <View style={s.content}>

          <Text style={s.name}>{product.name}</Text>
          <Text style={s.desc}>{product.description}</Text>

          {/* Price banner (customer type) */}
          <View style={s.myPriceCard}>
            <View style={s.myPriceLeft}>
              <Text style={s.myPriceTier}>Your Price ({typeLabel})</Text>
              <Text style={s.myPriceBox}>
                ₹{pricePerPc.toFixed(2)}
                <Text style={s.myPriceUnit}> / piece</Text>
              </Text>
              <Text style={s.myPricePc}>
                ₹{pricePerBox.toLocaleString()} per box  ·  {pcsPerBox} pcs per box
              </Text>
              {visiblePrices.length > 1 && (
                <View style={s.otherTiers}>
                  {visiblePrices.slice(1).map(tier => (
                    <Text key={tier.label} style={s.otherTierTxt}>
                      {tier.label}: ₹{(tier.price / pcsPerBox).toFixed(2)}/pc
                      {'  '}(₹{tier.price.toLocaleString()}/box)
                    </Text>
                  ))}
                </View>
              )}
            </View>
          </View>

          {/* ── Order table: all sizes / shades, boxes start at 0 ── */}
          <View style={s.orderCard}>

            <View style={s.orderTitleRow}>
              <Text style={s.orderTitle}>Select Quantity</Text>
              <Text style={s.orderSub}>Min {minBoxes} boxes per row</Text>
            </View>

            {/* Table header */}
            <View style={s.tableHeader}>
              <Text style={[s.tableHdrCell, { flex: 1.5 }]}>SIZE / SHADE</Text>
              <Text style={[s.tableHdrCell, { flex: 2.2, textAlign: 'center' }]}>BOXES</Text>
              <Text style={[s.tableHdrCell, { flex: 1.5, textAlign: 'center' }]}>PCS</Text>
              <Text style={[s.tableHdrCell, { flex: 2, textAlign: 'right' }]}>AMOUNT</Text>
            </View>

            {/* Rows */}
            {rows.map(r => {
              const boxes  = getQty(r.key);
              const active = boxes > 0;
              const pcs    = boxes * pcsPerBox;
              const amount = boxes * pricePerBox;
              const swatch = r.shade ? getSwatchColor(r.shade.shadeName) : null;

              return (
                <View key={r.key} style={[s.sizeRow, active && s.sizeRowActive]}>
                  {/* Size + shade */}
                  <View style={s.sizeShadeCol}>
                    <View style={[s.tblSizeChip, active && s.tblSizeChipActive]}>
                      <Text style={[s.tblSizeChipTxt, active && s.tblSizeChipTxtActive]}>
                        {r.size || '—'}
                      </Text>
                    </View>
                    {r.shade ? (
                      <View style={s.shadeLine}>
                        <View style={[
                          s.shadeDot,
                          { backgroundColor: swatch ?? '#94a3b8' },
                          swatch === '#e5e7eb' && { borderWidth: 1, borderColor: '#d1d5db' },
                        ]} />
                        <Text style={s.shadeLabel} numberOfLines={1}>{r.shade.shadeName}</Text>
                      </View>
                    ) : null}
                  </View>

                  {/* Boxes stepper */}
                  <View style={s.stepper}>
                    <TouchableOpacity
                      style={[s.stepBtn, boxes === 0 && s.stepBtnDim]}
                      onPress={() => decrement(r.key)}
                      disabled={boxes === 0}
                    >
                      <Text style={s.stepBtnTxt}>−</Text>
                    </TouchableOpacity>
                    <Text style={[s.stepVal, boxes === 0 && { color: '#94A3B8' }]}>{boxes}</Text>
                    <TouchableOpacity style={s.stepBtn} onPress={() => increment(r.key)}>
                      <Text style={s.stepBtnTxt}>+</Text>
                    </TouchableOpacity>
                  </View>

                  {/* Pcs */}
                  <Text style={[s.pcsCell, !active && { color: '#CBD5E1' }]}>{pcs} pcs</Text>

                  {/* Amount */}
                  <Text style={[s.subtotalCell, !active && { color: '#CBD5E1' }]}>
                    ₹{amount.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
                  </Text>
                </View>
              );
            })}

            {/* Minimum order hint */}
            <View style={s.minHint}>
              <Text style={s.minHintTxt}>
                ⚡ First tap on <Text style={{ fontWeight: '800' }}>+</Text> adds{' '}
                <Text style={{ fontWeight: '800' }}>{minBoxes} boxes</Text> ({minBoxes * pcsPerBox} pcs), then 1 box at a time
              </Text>
            </View>

            {/* Summary */}
            <View style={s.productSummary}>
              <View style={s.summaryLine}>
                <Text style={s.summaryLbl}>
                  {totalBoxes} box{totalBoxes !== 1 ? 'es' : ''}  ·  {totalPcs} pcs
                </Text>
              </View>
              <View style={s.summaryLine}>
                <Text style={s.summaryLbl}>Subtotal</Text>
                <Text style={s.summaryVal}>
                  ₹{subtotal.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
                </Text>
              </View>
              <View style={s.summaryLine}>
                <Text style={s.summaryLbl}>GST (18%)</Text>
                <Text style={s.summaryVal}>
                  ₹{gstAmt.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
                </Text>
              </View>
              <View style={[s.summaryLine, s.summaryTotalLine]}>
                <Text style={s.summaryTotalLbl}>Total</Text>
                <Text style={s.summaryTotalVal}>
                  ₹{total.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
                </Text>
              </View>
            </View>
          </View>

        </View>
        <View style={{ height: 100 }} />
      </ScrollView>

      {/* Sticky bottom bar */}
      <View style={s.sticky}>
        <View style={s.stickyLeft}>
          <Text style={s.stickyTotal}>
            ₹{total.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
          </Text>
          <Text style={s.stickyPcs}>{totalBoxes} boxes · {totalPcs} pcs</Text>
        </View>
        <TouchableOpacity
          style={[s.cartBtn, !canAddToCart && s.cartBtnOff]}
          onPress={handleAddToCart}
          disabled={!canAddToCart}
        >
          <Text style={s.cartBtnTxt}>
            {totalBoxes === 0 ? '📦  Add Boxes' : '🛒  Add to Cart'}
          </Text>
        </TouchableOpacity>
      </View>
    </>
  );
}

const s = StyleSheet.create({
  container:      { flex: 1, backgroundColor: '#F8FAFC' },
  mainImg:        { width, height: 280 },
  imgPh:          { width, height: 280, backgroundColor: '#F3F4F6', justifyContent: 'center', alignItems: 'center' },
  zoomHint:       { position: 'absolute', bottom: 12, right: 12, backgroundColor: 'rgba(0,0,0,0.45)', borderRadius: 20, paddingHorizontal: 10, paddingVertical: 5 },
  zoomTxt:        { color: '#fff', fontSize: 11 },
  thumbRow:       { flexDirection: 'row', gap: 8, padding: 12, backgroundColor: '#fff', borderBottomWidth: 1, borderBottomColor: '#E5E7EB' },
  thumb:          { width: 58, height: 58, borderRadius: 8, borderWidth: 2.5 },
  content:        { padding: 16 },
  name:           { fontSize: 22, fontWeight: '800', color: '#111827', marginBottom: 6 },
  desc:           { fontSize: 14, color: '#6B7280', lineHeight: 20, marginBottom: 14 },

  // Price banner
  myPriceCard:    { flexDirection: 'row', backgroundColor: '#1e3a8a', borderRadius: 14, padding: 16, marginBottom: 16, alignItems: 'center', shadowColor: '#1e3a8a', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.35, shadowRadius: 10, elevation: 6 },
  myPriceLeft:    { flex: 1 },
  myPriceTier:    { fontSize: 11, fontWeight: '700', color: 'rgba(255,255,255,0.65)', textTransform: 'uppercase', letterSpacing: 0.6, marginBottom: 4 },
  myPriceBox:     { fontSize: 30, fontWeight: '900', color: '#fff' },
  myPriceUnit:    { fontSize: 15, fontWeight: '400', color: 'rgba(255,255,255,0.65)' },
  myPricePc:      { fontSize: 12, color: 'rgba(255,255,255,0.55)', marginTop: 4 },
  otherTiers:     { marginTop: 10, backgroundColor: 'rgba(255,255,255,0.12)', borderRadius: 8, padding: 8 },
  otherTierTxt:   { fontSize: 11, color: 'rgba(255,255,255,0.75)', marginBottom: 3 },

  // Order table (matches Cart screen)
  orderCard:      { backgroundColor: '#fff', borderRadius: 16, marginBottom: 12, overflow: 'hidden', borderWidth: 1, borderColor: '#E2E8F0', shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.07, shadowRadius: 8, elevation: 3 },
  orderTitleRow:  { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 12, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: '#F1F5F9' },
  orderTitle:     { fontSize: 14, fontWeight: '800', color: '#0F172A' },
  orderSub:       { fontSize: 11, fontWeight: '600', color: '#92400E', backgroundColor: '#FFF7ED', borderRadius: 6, paddingHorizontal: 8, paddingVertical: 3, overflow: 'hidden' },
  tableHeader:    { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, paddingVertical: 7, backgroundColor: '#F8FAFC', borderBottomWidth: 1, borderBottomColor: '#E2E8F0' },
  tableHdrCell:   { fontSize: 10, fontWeight: '800', color: '#94A3B8', letterSpacing: 0.6 },
  sizeRow:        { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: '#F1F5F9' },
  sizeRowActive:  { backgroundColor: '#F5F9FF' },
  sizeShadeCol:   { flex: 1.5, gap: 3 },
  tblSizeChip:    { backgroundColor: '#F1F5F9', borderRadius: 6, paddingHorizontal: 8, paddingVertical: 4, alignSelf: 'flex-start', alignItems: 'center' },
  tblSizeChipActive:    { backgroundColor: '#EFF6FF' },
  tblSizeChipTxt: { fontSize: 13, fontWeight: '800', color: '#64748B' },
  tblSizeChipTxtActive: { color: '#2563EB' },
  shadeLine:      { flexDirection: 'row', alignItems: 'center', gap: 4, paddingLeft: 2 },
  shadeDot:       { width: 10, height: 10, borderRadius: 5 },
  shadeLabel:     { fontSize: 10, color: '#7C3AED', fontWeight: '600', flexShrink: 1 },
  stepper:        { flex: 2.2, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  stepBtn:        { width: 28, height: 28, borderRadius: 7, backgroundColor: '#2563EB', justifyContent: 'center', alignItems: 'center' },
  stepBtnDim:     { backgroundColor: '#CBD5E1' },
  stepBtnTxt:     { color: '#fff', fontSize: 14, fontWeight: '800', lineHeight: 18 },
  stepVal:        { fontSize: 15, fontWeight: '800', color: '#0F172A', minWidth: 22, textAlign: 'center' },
  pcsCell:        { flex: 1.5, fontSize: 12, color: '#475569', textAlign: 'center' },
  subtotalCell:   { flex: 2, fontSize: 13, fontWeight: '700', color: '#0F172A', textAlign: 'right' },
  minHint:        { marginHorizontal: 12, marginTop: 10, backgroundColor: '#FFF7ED', borderRadius: 8, padding: 8, borderWidth: 1, borderColor: '#FED7AA' },
  minHintTxt:     { fontSize: 12, color: '#92400E' },
  productSummary: { marginHorizontal: 12, marginTop: 10, marginBottom: 12, backgroundColor: '#F8FAFC', borderRadius: 10, padding: 10, borderWidth: 1, borderColor: '#E2E8F0' },
  summaryLine:    { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 4 },
  summaryLbl:     { fontSize: 12, color: '#64748B' },
  summaryVal:     { fontSize: 12, fontWeight: '600', color: '#374151' },
  summaryTotalLine:{ borderTopWidth: 1, borderTopColor: '#E2E8F0', marginTop: 4, paddingTop: 8 },
  summaryTotalLbl:{ fontSize: 13, fontWeight: '700', color: '#0F172A' },
  summaryTotalVal:{ fontSize: 15, fontWeight: '800', color: '#2563EB' },

  // Sticky bottom
  sticky:         { position: 'absolute', bottom: 0, left: 0, right: 0, backgroundColor: '#fff', paddingHorizontal: 16, paddingVertical: 12, flexDirection: 'row', alignItems: 'center', gap: 12, borderTopWidth: 1, borderTopColor: '#E5E7EB', shadowColor: '#000', shadowOffset: { width: 0, height: -3 }, shadowOpacity: 0.1, shadowRadius: 6, elevation: 8 },
  stickyLeft:     { flex: 1 },
  stickyTotal:    { fontSize: 20, fontWeight: '800', color: '#111827' },
  stickyPcs:      { fontSize: 12, color: '#6B7280', marginTop: 1 },
  cartBtn:        { backgroundColor: '#2563EB', borderRadius: 12, paddingVertical: 14, paddingHorizontal: 22, alignItems: 'center' },
  cartBtnOff:     { backgroundColor: '#CBD5E1' },
  cartBtnTxt:     { color: '#fff', fontSize: 14, fontWeight: '800' },

  // Full-screen image
  fsOverlay:      { flex: 1, backgroundColor: '#000', justifyContent: 'center', alignItems: 'center' },
  fsClose:        { position: 'absolute', top: 44, right: 20, zIndex: 10, backgroundColor: 'rgba(255,255,255,0.2)', width: 44, height: 44, borderRadius: 22, justifyContent: 'center', alignItems: 'center' },
  fsCloseTxt:     { color: '#fff', fontSize: 20, fontWeight: '700' },
});