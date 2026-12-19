/* eslint-disable jsx-a11y/alt-text -- Image de react-pdf : pas d'attribut alt */
import { Document, Font, Image, Page, StyleSheet, Text, View } from '@react-pdf/renderer';
import type { Style } from '@react-pdf/types';
import { buildPdfModel, type PdfExtras, type PdfModel, type PdfParty } from '@/lib/pdfModel';
import { getTemplate, type InvoiceTemplate } from '@/lib/templates';
import type { DocumentLineRow, DocumentRow, SettingsRow } from '@/lib/types';

/* ================================================================== */
/* Briques communes                                                    */
/* ================================================================== */

// Pas de césure automatique (« Ré-gion », « ex-port ») : seuls les mots
// très longs (adresse e-mail, référence sans espace) peuvent être coupés
// pour ne jamais déborder de leur colonne.
Font.registerHyphenationCallback((word) => {
  if (word.length <= 22) return [word];
  const parts: string[] = [];
  for (let i = 0; i < word.length; i += 12) parts.push(word.slice(i, i + 12));
  return parts;
});

interface LayoutProps {
  m: PdfModel;
  t: InvoiceTemplate;
}

const RULE = '#D9D5CC';

/** Largeurs (pt) des colonnes chiffrées : assez pour « 2 999 999,97 € ». */
const COL = { qty: 58, unitPrice: 78, vat: 42, discount: 42, total: 86 };

interface TableTheme {
  font: string;
  labelFont: string;
  bold: string;
  size: number;
  ink: string;
  muted: string;
  head: Style;
  headText: Style;
  row: Style;
}

/**
 * Tableau des prestations, partagé par les mises en page en colonnes.
 * En mode `compact` (colonne étroite), TVA et remise passent sous la
 * description au lieu d'occuper des colonnes.
 */
function ItemsTable({ m, th, compact = false }: { m: PdfModel; th: TableTheme; compact?: boolean }) {
  const L = m.L;
  const num = (w: number, align: 'center' | 'right' = 'right'): Style => ({ width: w, paddingLeft: 6, textAlign: align });
  const showVat = m.columns.vat && !compact;
  const showDiscount = m.columns.discount && !compact;
  const cols: Array<{ key: keyof typeof COL; label: string; style: Style }> = [
    { key: 'qty', label: L.qty, style: num(COL.qty, 'center') },
    { key: 'unitPrice', label: L.unitPrice, style: num(COL.unitPrice) },
    ...(showVat ? [{ key: 'vat' as const, label: L.vat, style: num(COL.vat, 'center') }] : []),
    ...(showDiscount ? [{ key: 'discount' as const, label: L.discount, style: num(COL.discount, 'center') }] : []),
    { key: 'total', label: L.amount, style: num(COL.total) },
  ];
  const extra = (r: PdfModel['rows'][number]) => compact ? [
    m.columns.vat ? `${L.vat} ${r.vat}` : '',
    r.discount ? `${L.discount} ${r.discount}` : '',
  ].filter(Boolean).join('  ·  ') : '';
  const desc: Style = { flexGrow: 1, flexBasis: 0, paddingRight: 4 };

  return (
    <View style={{ fontFamily: th.font, fontSize: th.size, color: th.ink }}>
      <View style={[{ flexDirection: 'row' }, th.head]} fixed>
        <Text style={[desc, th.headText]}>{L.description}</Text>
        {cols.map((c) => <Text key={c.key} style={[c.style, th.headText]}>{c.label}</Text>)}
      </View>
      {m.rows.map((r) => (
        <View key={r.key} style={[{ flexDirection: 'row' }, th.row]} wrap={false}>
          <View style={desc}>
            <Text style={{ fontFamily: th.labelFont }}>{r.label}</Text>
            {r.details ? <Text style={{ color: th.muted, fontSize: th.size - 1, marginTop: 2 }}>{r.details}</Text> : null}
            {extra(r) ? <Text style={{ color: th.muted, fontSize: th.size - 1, marginTop: 2 }}>{extra(r)}</Text> : null}
          </View>
          {cols.map((c) => <Text key={c.key} style={c.style}>{r[c.key]}</Text>)}
        </View>
      ))}
    </View>
  );
}

interface TotalsTheme {
  width: number;
  muted: string;
  ink: string;
  bold: string;
  size: number;
  grandRow: Style;
  grandText: Style;
  strongText?: Style;
}

function TotalsBlock({ m, th }: { m: PdfModel; th: TotalsTheme }) {
  return (
    <View style={{ width: th.width, alignSelf: 'flex-end', marginTop: 16 }} wrap={false}>
      {m.totals.map((row, i) => {
        const grand = row.kind === 'grand';
        const strong = row.kind === 'strong';
        return (
          <View key={i} style={[
            { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 4, fontSize: th.size, color: th.muted },
            strong ? { color: th.ink, fontFamily: th.bold } : {},
            grand ? th.grandRow : {},
          ]}>
            <Text style={[{ flexShrink: 1, paddingRight: 10 }, grand ? th.grandText : strong ? th.strongText ?? {} : {}]}>{row.label}</Text>
            <Text style={[{ textAlign: 'right' }, grand ? th.grandText : strong ? th.strongText ?? {} : {}]}>{row.value}</Text>
          </View>
        );
      })}
    </View>
  );
}

function Party({ p, nameStyle, lineStyle, titleStyle, align = 'left', showTitle = true }: {
  p: PdfParty; nameStyle: Style; lineStyle: Style; titleStyle?: Style;
  align?: 'left' | 'right' | 'center'; showTitle?: boolean;
}) {
  return (
    <View style={{ textAlign: align }}>
      {showTitle && titleStyle ? <Text style={titleStyle}>{p.title}</Text> : null}
      {p.name ? <Text style={nameStyle}>{p.name}</Text> : null}
      {p.lines.map((l, i) => <Text key={i} style={lineStyle}>{l}</Text>)}
    </View>
  );
}

function Logo({ src, height = 46, align = 'flex-start' }: { src: string; height?: number; align?: Style['alignItems'] }) {
  if (!src) return null;
  return (
    <View style={{ alignItems: align, marginBottom: 10 }}>
      <Image src={src} style={{ height, maxWidth: 170, objectFit: 'contain' }} />
    </View>
  );
}

/** Notes, conditions, paiement, mentions : blocs qui suivent les totaux. */
function Mentions({ m, titleStyle, textStyle, columns = true, align = 'left' }: {
  m: PdfModel; titleStyle: Style; textStyle: Style; columns?: boolean; align?: 'left' | 'center';
}) {
  const L = m.L;
  const pay = m.payment.length ? (
    <View style={columns ? { width: '48%' } : { marginBottom: 8 }} wrap={false}>
      <Text style={titleStyle}>{L.paymentInfo}</Text>
      {m.payment.map((l, i) => <Text key={i} style={textStyle}>{l}</Text>)}
    </View>
  ) : null;
  const terms = m.conditions.length ? (
    <View style={columns ? { width: '48%' } : { marginBottom: 8 }} wrap={false}>
      <Text style={titleStyle}>{L.terms}</Text>
      {m.conditions.map((l, i) => <Text key={i} style={textStyle}>{l}</Text>)}
    </View>
  ) : null;

  return (
    <View style={{ marginTop: 22, textAlign: align }}>
      {m.notes ? (
        <View style={{ marginBottom: 12 }} wrap={false}>
          <Text style={titleStyle}>{L.notes}</Text>
          <Text style={textStyle}>{m.notes}</Text>
        </View>
      ) : null}
      {columns ? (
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          {pay ?? <View />}
          {terms}
        </View>
      ) : (<>{pay}{terms}</>)}
      {m.footer ? <Text style={[textStyle, { marginTop: 12, textAlign: 'center' }]}>{m.footer}</Text> : null}
      {m.legal ? <Text style={[textStyle, { marginTop: 6, fontSize: 7.5, textAlign: 'center' }]}>{m.legal}</Text> : null}
    </View>
  );
}

function PageNumber({ m, style }: { m: PdfModel; style: Style }) {
  return (
    <Text fixed style={[{ position: 'absolute', bottom: 22, fontSize: 8, textAlign: 'right' }, style]}
      render={({ pageNumber, totalPages }) => (totalPages > 1 ? m.L.page(pageNumber, totalPages) : '')} />
  );
}

/** Objet + référence (devis d'origine / facture concernée). */
function SubjectLine({ m, style, labelStyle }: { m: PdfModel; style: Style; labelStyle: Style }) {
  if (!m.subject && !m.reference) return null;
  return (
    <View style={{ marginTop: 18 }}>
      {m.subject ? <Text style={[style, labelStyle]}>{`${m.L.subject}${m.L.colon}${m.subject}`}</Text> : null}
      {m.reference ? <Text style={[style, { marginTop: 2 }]}>{m.reference}</Text> : null}
    </View>
  );
}

/* ================================================================== */
/* MODERNE : grand titre à droite, tableau à bandeau                   */
/* ================================================================== */

function LayoutModerne({ m, t }: LayoutProps) {
  const k = t.colors;
  const s = StyleSheet.create({
    page: { paddingTop: 48, paddingBottom: 60, paddingHorizontal: 56, fontSize: 9.5, fontFamily: 'Helvetica', backgroundColor: k.page, color: k.ink },
    head: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
    title: { textAlign: 'right', fontSize: 30, fontFamily: 'Helvetica-Bold', letterSpacing: 1, textTransform: 'uppercase' },
    number: { textAlign: 'right', fontSize: 12, marginTop: 2, color: k.muted },
    parties: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 26 },
    col: { width: '47%' },
    name: { fontSize: 12, fontFamily: 'Helvetica-Bold', marginBottom: 6 },
    clientName: { fontSize: 10.5, fontFamily: 'Helvetica-Bold', marginBottom: 3, marginTop: 8 },
    line: { marginBottom: 2, color: k.muted },
    smallTitle: { fontSize: 8, textTransform: 'uppercase', letterSpacing: 1.2, color: k.muted, fontFamily: 'Helvetica-Bold' },
    subject: { color: k.ink },
    subjectLabel: { fontFamily: 'Helvetica-Bold' },
    mTitle: { fontFamily: 'Helvetica-Bold', marginBottom: 4 },
    mText: { marginBottom: 2, color: k.muted },
  });

  return (
    <Page size="A4" style={s.page}>
      <View style={s.head}>
        <View style={{ width: '45%' }}><Logo src={m.logo} /></View>
        <View>
          <Text style={s.title}>{m.title}</Text>
          <Text style={s.number}>{m.number}</Text>
        </View>
      </View>
      <View style={s.parties}>
        <View style={s.col}>
          <Party p={m.sender} nameStyle={s.name} lineStyle={s.line} showTitle={false} />
        </View>
        <View style={[s.col, { textAlign: 'right' }]}>
          {m.dates.map((d) => (
            <Text key={d.label} style={s.line}>{`${d.label}${m.L.colon}${d.value}`}</Text>
          ))}
          <Party p={m.client} nameStyle={s.clientName} lineStyle={s.line} titleStyle={{ ...s.smallTitle, marginTop: 10 }} align="right" />
        </View>
      </View>
      <SubjectLine m={m} style={s.subject} labelStyle={s.subjectLabel} />
      <View style={{ marginTop: 24 }}>
        <ItemsTable m={m} th={{
          font: 'Helvetica', labelFont: 'Times-Italic', bold: 'Helvetica-Bold', size: 9.5, ink: k.ink, muted: k.muted,
          head: { backgroundColor: k.accent, paddingVertical: 7, paddingHorizontal: 8 },
          headText: { color: k.bandText, fontSize: 8.5 },
          row: { paddingVertical: 10, paddingHorizontal: 8, borderBottomWidth: 0.5, borderColor: RULE },
        }} />
      </View>
      <TotalsBlock m={m} th={{
        width: 250, muted: k.muted, ink: k.ink, bold: 'Helvetica-Bold', size: 9.5,
        grandRow: { marginTop: 4, paddingTop: 6, borderTopWidth: 1, borderColor: k.accent },
        grandText: { fontFamily: 'Helvetica-Bold', fontSize: 12, color: k.ink },
      }} />
      <View style={{ borderBottomWidth: 1, borderColor: k.accent, marginTop: 26 }} />
      <Mentions m={m} titleStyle={s.mTitle} textStyle={s.mText} />
      <PageNumber m={m} style={{ right: 56, left: 56, color: k.muted }} />
    </Page>
  );
}

/* ================================================================== */
/* MINIMAL : centré, filets fins, sans bandeau                         */
/* ================================================================== */

function LayoutMinimal({ m, t }: LayoutProps) {
  const k = t.colors;
  const s = StyleSheet.create({
    page: { paddingTop: 56, paddingBottom: 60, paddingHorizontal: 64, fontSize: 9.5, fontFamily: 'Helvetica', backgroundColor: k.page, color: k.ink },
    title: { textAlign: 'center', fontSize: 13, letterSpacing: 5, textTransform: 'uppercase' },
    number: { textAlign: 'center', marginTop: 4, color: k.muted },
    titleRule: { borderBottomWidth: 1, borderColor: k.accent, width: 60, alignSelf: 'center', marginTop: 14, marginBottom: 26 },
    parties: { flexDirection: 'row', justifyContent: 'space-between' },
    col: { width: '46%' },
    partyTitle: { fontSize: 8, textTransform: 'uppercase', letterSpacing: 1.5, color: k.muted, marginBottom: 5 },
    strong: { fontFamily: 'Helvetica-Bold', marginBottom: 3 },
    line: { marginBottom: 2, color: k.muted },
    dates: { marginTop: 18, textAlign: 'center', color: k.muted },
    listTop: { marginTop: 22, borderTopWidth: 1, borderColor: k.accent },
    row: { flexDirection: 'row', alignItems: 'flex-start', borderBottomWidth: 0.5, borderColor: RULE, paddingVertical: 9 },
    rowDesc: { flexGrow: 1, flexBasis: 0, paddingRight: 14 },
    detail: { color: k.muted, fontSize: 8.5, marginTop: 2 },
    amount: { fontFamily: 'Helvetica-Bold', textAlign: 'right' },
    mTitle: { fontSize: 8, textTransform: 'uppercase', letterSpacing: 1.2, color: k.ink, marginBottom: 3 },
    mText: { marginBottom: 2, color: k.muted, fontSize: 8.5 },
  });

  return (
    <Page size="A4" style={s.page}>
      <Logo src={m.logo} align="center" height={40} />
      <Text style={s.title}>{m.title}</Text>
      <Text style={s.number}>{m.number}</Text>
      <View style={s.titleRule} />
      <View style={s.parties}>
        <View style={s.col}>
          <Party p={m.sender} nameStyle={s.strong} lineStyle={s.line} titleStyle={s.partyTitle} />
        </View>
        <View style={s.col}>
          <Party p={m.client} nameStyle={s.strong} lineStyle={s.line} titleStyle={s.partyTitle} align="right" />
        </View>
      </View>
      <Text style={s.dates}>{m.dates.map((d) => `${d.label}${m.L.colon}${d.value}`).join('   —   ')}</Text>
      <SubjectLine m={m} style={{ textAlign: 'center', color: k.ink }} labelStyle={{ fontFamily: 'Helvetica-Bold' }} />
      <View style={s.listTop}>
        {m.rows.map((r) => {
          const detail = [`${r.qty} × ${r.unitPrice}`, m.columns.vat ? `${m.L.vat} ${r.vat}` : '', r.discount].filter(Boolean).join('  ·  ');
          return (
            <View key={r.key} style={s.row} wrap={false}>
              <View style={s.rowDesc}>
                <Text>{r.label}</Text>
                {r.details ? <Text style={s.detail}>{r.details}</Text> : null}
                <Text style={s.detail}>{detail}</Text>
              </View>
              <Text style={s.amount}>{r.total}</Text>
            </View>
          );
        })}
      </View>
      <TotalsBlock m={m} th={{
        width: 230, muted: k.muted, ink: k.ink, bold: 'Helvetica-Bold', size: 9.5,
        grandRow: { borderTopWidth: 1, borderColor: k.accent, paddingTop: 7, marginTop: 3 },
        grandText: { fontFamily: 'Helvetica-Bold', fontSize: 12, color: k.ink },
      }} />
      <Mentions m={m} titleStyle={s.mTitle} textStyle={s.mText} columns={false} align="center" />
      <PageNumber m={m} style={{ right: 64, left: 64, color: k.muted, textAlign: 'center' }} />
    </Page>
  );
}

/* ================================================================== */
/* EN-TÊTE : bandeau de couleur pleine largeur en haut                 */
/* ================================================================== */

function LayoutBandeau({ m, t }: LayoutProps) {
  const k = t.colors;
  const PAD = 52;
  const s = StyleSheet.create({
    // Marges réelles sur toutes les pages ; le bandeau « déborde » grâce
    // à des marges négatives pour toucher les bords de la page 1.
    page: { paddingTop: 40, paddingBottom: 60, paddingHorizontal: PAD, fontSize: 9.5, fontFamily: 'Helvetica', backgroundColor: k.page, color: k.ink },
    band: { marginTop: -40, marginHorizontal: -PAD, backgroundColor: k.accent, color: k.bandText, paddingVertical: 28, paddingHorizontal: PAD, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
    bandTitle: { fontSize: 24, fontFamily: 'Helvetica-Bold', letterSpacing: 1, textTransform: 'uppercase' },
    bandNum: { marginTop: 3, fontSize: 10.5 },
    bandCompany: { fontSize: 12.5, fontFamily: 'Helvetica-Bold', textAlign: 'right', maxWidth: 260 },
    logoBox: { backgroundColor: '#FFFFFF', padding: 6, borderRadius: 3 },
    parties: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 24 },
    col: { width: '47%' },
    partyTitle: { fontSize: 8, textTransform: 'uppercase', letterSpacing: 1.5, color: k.accent, marginBottom: 5, fontFamily: 'Helvetica-Bold' },
    strong: { fontFamily: 'Helvetica-Bold', marginBottom: 3 },
    line: { marginBottom: 2, color: k.muted },
    mTitle: { fontFamily: 'Helvetica-Bold', color: k.accent, marginBottom: 3, fontSize: 8.5, textTransform: 'uppercase', letterSpacing: 1 },
    mText: { marginBottom: 2, color: k.muted },
  });

  return (
    <Page size="A4" style={s.page}>
      <View style={s.band}>
        <View>
          <Text style={s.bandTitle}>{m.title}</Text>
          <Text style={s.bandNum}>{m.number}</Text>
        </View>
        {m.logo ? (
          <View style={s.logoBox}><Image src={m.logo} style={{ height: 40, maxWidth: 160, objectFit: 'contain' }} /></View>
        ) : <Text style={s.bandCompany}>{m.sender.name}</Text>}
      </View>
      <View style={s.parties}>
        <View style={s.col}>
          <Party p={{ ...m.sender, name: m.logo ? m.sender.name : '' }} nameStyle={s.strong} lineStyle={s.line} titleStyle={s.partyTitle} />
        </View>
        <View style={s.col}>
          <Party p={m.client} nameStyle={s.strong} lineStyle={s.line} titleStyle={s.partyTitle} align="right" />
          <View style={{ marginTop: 6 }}>
            {m.dates.map((d) => <Text key={d.label} style={[s.line, { textAlign: 'right' }]}>{`${d.label}${m.L.colon}${d.value}`}</Text>)}
          </View>
        </View>
      </View>
      <SubjectLine m={m} style={{ color: k.ink }} labelStyle={{ fontFamily: 'Helvetica-Bold', color: k.accent }} />
      <View style={{ marginTop: 22 }}>
        <ItemsTable m={m} th={{
          font: 'Helvetica', labelFont: 'Helvetica', bold: 'Helvetica-Bold', size: 9.5, ink: k.ink, muted: k.muted,
          head: { borderBottomWidth: 1.5, borderColor: k.accent, paddingBottom: 6 },
          headText: { fontSize: 8.5, color: k.accent, fontFamily: 'Helvetica-Bold' },
          row: { paddingVertical: 9, borderBottomWidth: 0.5, borderColor: RULE },
        }} />
      </View>
      <TotalsBlock m={m} th={{
        width: 250, muted: k.muted, ink: k.ink, bold: 'Helvetica-Bold', size: 9.5,
        grandRow: { backgroundColor: k.accent, paddingVertical: 7, paddingHorizontal: 8, marginTop: 4 },
        grandText: { fontFamily: 'Helvetica-Bold', fontSize: 11.5, color: k.bandText },
      }} />
      <Mentions m={m} titleStyle={s.mTitle} textStyle={s.mText} />
      <PageNumber m={m} style={{ right: PAD, left: PAD, color: k.muted }} />
    </Page>
  );
}

/* ================================================================== */
/* BANDE LATÉRALE : colonne de couleur à gauche                        */
/* ================================================================== */

function LayoutLaterale({ m, t }: LayoutProps) {
  const k = t.colors;
  const SIDE = 168;
  const s = StyleSheet.create({
    page: { paddingTop: 44, paddingBottom: 60, paddingLeft: SIDE + 26, paddingRight: 30, fontSize: 9, fontFamily: 'Helvetica', backgroundColor: k.page, color: k.ink },
    band: { position: 'absolute', top: 0, bottom: 0, left: 0, width: SIDE, backgroundColor: k.accent },
    side: { position: 'absolute', top: 44, left: 22, width: SIDE - 44, color: k.bandText },
    sideTitle: { fontSize: 17, fontFamily: 'Helvetica-Bold', letterSpacing: 1, textTransform: 'uppercase' },
    sideNum: { marginTop: 3, fontSize: 9.5 },
    sideLabel: { fontSize: 7.5, textTransform: 'uppercase', letterSpacing: 1.5, marginBottom: 5, marginTop: 24, fontFamily: 'Helvetica-Bold' },
    sideName: { fontFamily: 'Helvetica-Bold', marginBottom: 3, fontSize: 10 },
    sideLine: { marginBottom: 2, fontSize: 8.5 },
    partyTitle: { fontSize: 8, textTransform: 'uppercase', letterSpacing: 1.5, color: k.accent, marginBottom: 5, fontFamily: 'Helvetica-Bold' },
    strong: { fontFamily: 'Helvetica-Bold', marginBottom: 3, fontSize: 10 },
    line: { marginBottom: 2, color: k.muted },
    mTitle: { fontFamily: 'Helvetica-Bold', color: k.accent, marginBottom: 3, fontSize: 8, textTransform: 'uppercase', letterSpacing: 1 },
    mText: { marginBottom: 2, color: k.muted },
  });

  return (
    <Page size="A4" style={s.page}>
      <View style={s.band} fixed />
      <View style={s.side}>
        {m.logo ? (
          <View style={{ backgroundColor: '#FFFFFF', padding: 6, borderRadius: 3, marginBottom: 14, alignSelf: 'flex-start' }}>
            <Image src={m.logo} style={{ height: 34, maxWidth: SIDE - 56, objectFit: 'contain' }} />
          </View>
        ) : null}
        <Text style={s.sideTitle}>{m.title}</Text>
        <Text style={s.sideNum}>{m.number}</Text>
        <Text style={s.sideLabel}>{m.L.from}</Text>
        <Party p={m.sender} nameStyle={s.sideName} lineStyle={s.sideLine} showTitle={false} />
        {m.payment.length ? (
          <>
            <Text style={s.sideLabel}>{m.L.paymentInfo}</Text>
            {m.payment.map((l, i) => <Text key={i} style={s.sideLine}>{l}</Text>)}
          </>
        ) : null}
      </View>

      <Party p={m.client} nameStyle={s.strong} lineStyle={s.line} titleStyle={s.partyTitle} />
      <View style={{ marginTop: 14 }}>
        {m.dates.map((d) => <Text key={d.label} style={s.line}>{`${d.label}${m.L.colon}${d.value}`}</Text>)}
      </View>
      <SubjectLine m={m} style={{ color: k.ink }} labelStyle={{ fontFamily: 'Helvetica-Bold' }} />
      <View style={{ marginTop: 20 }}>
        <ItemsTable m={m} compact th={{
          font: 'Helvetica', labelFont: 'Helvetica', bold: 'Helvetica-Bold', size: 9, ink: k.ink, muted: k.muted,
          head: { borderBottomWidth: 1.5, borderColor: k.accent, paddingBottom: 6 },
          headText: { fontSize: 8, color: k.accent, fontFamily: 'Helvetica-Bold' },
          row: { paddingVertical: 8, borderBottomWidth: 0.5, borderColor: RULE },
        }} />
      </View>
      <TotalsBlock m={m} th={{
        width: 230, muted: k.muted, ink: k.ink, bold: 'Helvetica-Bold', size: 9,
        grandRow: { borderTopWidth: 1, borderColor: k.accent, paddingTop: 7, marginTop: 3 },
        grandText: { fontFamily: 'Helvetica-Bold', fontSize: 11.5, color: k.ink },
      }} />
      <Mentions m={{ ...m, payment: [] }} titleStyle={s.mTitle} textStyle={s.mText} columns={false} />
      <PageNumber m={m} style={{ right: 30, left: SIDE + 26, color: k.muted }} />
    </Page>
  );
}

/* ================================================================== */
/* ÉLÉGANT : typographie serif, très aéré                              */
/* ================================================================== */

function LayoutElegant({ m, t }: LayoutProps) {
  const k = t.colors;
  const s = StyleSheet.create({
    page: { paddingTop: 56, paddingBottom: 60, paddingHorizontal: 64, fontSize: 10, fontFamily: 'Times-Roman', backgroundColor: k.page, color: k.ink },
    wordmark: { textAlign: 'center', fontSize: 20, fontFamily: 'Times-Bold', letterSpacing: 2 },
    tagline: { textAlign: 'center', marginTop: 4, color: k.muted, fontSize: 9 },
    ruleTop: { borderBottomWidth: 1, borderColor: k.accent, marginTop: 14 },
    ruleBottom: { borderBottomWidth: 1, borderColor: k.accent, marginTop: 2, marginBottom: 24 },
    head: { flexDirection: 'row', justifyContent: 'space-between' },
    docLabel: { fontSize: 16, fontFamily: 'Times-Bold' },
    docNum: { marginTop: 2, color: k.muted },
    right: { textAlign: 'right', color: k.muted, width: '50%' },
    partyTitle: { fontSize: 8, textTransform: 'uppercase', letterSpacing: 2, color: k.muted, marginBottom: 5, marginTop: 20, fontFamily: 'Times-Bold' },
    strong: { fontFamily: 'Times-Bold', marginBottom: 3 },
    line: { marginBottom: 2, color: k.muted },
    mTitle: { fontFamily: 'Times-Bold', marginBottom: 3, fontSize: 9, color: k.ink },
    mText: { marginBottom: 2, color: k.muted, fontSize: 9, fontFamily: 'Times-Italic' },
  });
  const senderInfo = [...m.sender.lines];

  return (
    <Page size="A4" style={s.page}>
      <Logo src={m.logo} align="center" height={42} />
      <Text style={s.wordmark}>{m.sender.name}</Text>
      {senderInfo.length ? <Text style={s.tagline}>{senderInfo.join('  ·  ')}</Text> : null}
      <View style={s.ruleTop} />
      <View style={s.ruleBottom} />
      <View style={s.head}>
        <View>
          <Text style={s.docLabel}>{m.title}</Text>
          <Text style={s.docNum}>{m.number}</Text>
        </View>
        <View style={s.right}>
          {m.dates.map((d) => <Text key={d.label}>{`${d.label}${m.L.colon}${d.value}`}</Text>)}
        </View>
      </View>
      <Party p={m.client} nameStyle={s.strong} lineStyle={s.line} titleStyle={s.partyTitle} />
      <SubjectLine m={m} style={{ color: k.ink }} labelStyle={{ fontFamily: 'Times-Bold' }} />
      <View style={{ marginTop: 24 }}>
        <ItemsTable m={m} th={{
          font: 'Times-Roman', labelFont: 'Times-Roman', bold: 'Times-Bold', size: 10, ink: k.ink, muted: k.muted,
          head: { borderBottomWidth: 1, borderColor: k.accent, paddingBottom: 6 },
          headText: { fontSize: 8, textTransform: 'uppercase', letterSpacing: 1.2, color: k.muted },
          row: { paddingVertical: 9, borderBottomWidth: 0.5, borderColor: RULE },
        }} />
      </View>
      <TotalsBlock m={m} th={{
        width: 240, muted: k.muted, ink: k.ink, bold: 'Times-Bold', size: 10,
        grandRow: { borderTopWidth: 1, borderColor: k.accent, paddingTop: 7, marginTop: 3 },
        grandText: { fontFamily: 'Times-Bold', fontSize: 12.5, color: k.ink },
      }} />
      <Mentions m={m} titleStyle={s.mTitle} textStyle={s.mText} columns={false} align="center" />
      <PageNumber m={m} style={{ right: 64, left: 64, color: k.muted, textAlign: 'center', fontFamily: 'Times-Italic' }} />
    </Page>
  );
}

/* ================================================================== */

export function DocumentPdf({ doc, lines, settings, extras }: {
  doc: DocumentRow; lines: DocumentLineRow[]; settings: SettingsRow; extras?: PdfExtras;
}) {
  const t = getTemplate(doc.template);
  const m = buildPdfModel(doc, lines, settings, extras);
  const props = { m, t };

  return (
    <Document title={`${m.title} ${doc.numero ?? ''}`.trim()} author={settings.company_name} language={m.lang}>
      {t.layout === 'minimal' ? <LayoutMinimal {...props} />
        : t.layout === 'bandeau' ? <LayoutBandeau {...props} />
        : t.layout === 'laterale' ? <LayoutLaterale {...props} />
        : t.layout === 'elegant' ? <LayoutElegant {...props} />
        : <LayoutModerne {...props} />}
    </Document>
  );
}
