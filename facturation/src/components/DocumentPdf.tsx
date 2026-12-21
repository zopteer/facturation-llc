/* eslint-disable jsx-a11y/alt-text -- Image de react-pdf : pas d'attribut alt */
// Les 5 mises en page des PDF. Inspirées des factures des grandes
// entreprises tech (2025-2026) : fond blanc, Inter, montant dû mis en
// avant, filets fins, encadrés arrondis, une seule couleur d'accent.
// Tout le texte vient de lib/pdfModel.ts : ici, on ne fait que l'agencer.
import {
  Defs, Document, Image, LinearGradient, Page, Path, RadialGradient, Rect, Stop, Svg, Text, View,
} from '@react-pdf/renderer';
import type { Style } from '@react-pdf/types';
import QRCode from 'qrcode';
import { MONO, SANS, SERIF, registerPdfFonts } from '@/lib/pdfFonts';
import { buildPdfModel, type PdfExtras, type PdfModel, type PdfParty, type PdfRow } from '@/lib/pdfModel';
import { getTemplate, type InvoiceTemplate } from '@/lib/templates';
import type { DocumentLineRow, DocumentRow, SettingsRow } from '@/lib/types';

registerPdfFonts();

/* ================================================================== */
/* Couleurs neutres et briques communes                               */
/* ================================================================== */

/** Gris neutres (contraste ≥ 4,5:1 sur blanc pour tout ce qui est du texte). */
export const NEUTRAL = {
  ink: '#0B0B0F',
  ink2: '#3F3F46',
  muted: '#62626C',
  line: '#E4E4E7',
  lineSoft: '#EDEDF0',
  soft: '#F4F4F5',
  softer: '#FAFAFA',
  white: '#FFFFFF',
};
const N = NEUTRAL;

const A4_WIDTH = 595.28;

/** Mélange deux couleurs hexadécimales : t = 0 → a, t = 1 → b. */
export function mix(a: string, b: string, t: number): string {
  const p = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const [x, y] = [p(a), p(b)];
  return `#${x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, '0')).join('')}`;
}

/** Texte secondaire posé sur l'accent (bandeau du modèle Impact). */
export function bandSecondary(accent: string): string {
  return mix(N.white, accent, 0.08);
}

interface LayoutProps {
  m: PdfModel;
  t: InvoiceTemplate;
}

const eyebrow: Style = {
  fontFamily: SANS, fontWeight: 500, fontSize: 6.8, letterSpacing: 0.7, textTransform: 'uppercase', color: N.muted,
};

function Party({ p, label, labelStyle, nameStyle, lineStyle, showLabel = true }: {
  p: PdfParty; label?: string; labelStyle: Style; nameStyle: Style; lineStyle: Style; showLabel?: boolean;
}) {
  return (
    <View>
      {showLabel ? <Text style={[labelStyle, { marginBottom: 6 }]}>{label ?? p.title}</Text> : null}
      {p.name ? <Text style={nameStyle}>{p.name}</Text> : null}
      {p.lines.map((l, i) => <Text key={i} style={lineStyle}>{l}</Text>)}
    </View>
  );
}

function Logo({ src, height = 34, maxWidth = 170 }: { src: string; height?: number; maxWidth?: number }) {
  if (!src) return null;
  return <Image src={src} style={{ height, maxWidth, objectFit: 'contain' }} />;
}

/** Pastille d'état : « Payée » (vert) ou « Annulée » (gris). */
function Badge({ m }: { m: PdfModel }) {
  if (!m.badge) return null;
  const paid = m.badge === m.L.badgePaid;
  return (
    <View style={{ backgroundColor: paid ? '#DCFCE7' : N.soft, borderRadius: 10, paddingVertical: 3, paddingHorizontal: 8, alignSelf: 'flex-start' }}>
      <Text style={{ fontFamily: SANS, fontWeight: 600, fontSize: 7, letterSpacing: 0.5, textTransform: 'uppercase', color: paid ? '#166534' : N.ink2 }}>
        {m.badge}
      </Text>
    </View>
  );
}

/* ---------------------------- Tableau ----------------------------- */

/** Largeurs (pt) des colonnes chiffrées : assez pour « 2 999 999,97 € ». */
const COL = { qty: 48, unitPrice: 78, vat: 38, discount: 42, total: 84 };

interface TableStyle {
  head: Style;
  headText: Style;
  row: Style;
  /** Fond une ligne sur deux. */
  zebra?: string;
  label: Style;
  detail: Style;
  num: Style;
  /** Numéro de ligne « 01 » en tête (modèle Tech). */
  index?: Style;
}

function ItemsTable({ m, ts }: { m: PdfModel; ts: TableStyle }) {
  const L = m.L;
  const num = (w: number): Style => ({ width: w, paddingLeft: 6, textAlign: 'right' });
  const cols: Array<{ key: keyof typeof COL; label: string; style: Style }> = [
    { key: 'qty', label: L.qty, style: num(COL.qty) },
    { key: 'unitPrice', label: L.unitPrice, style: num(COL.unitPrice) },
    ...(m.columns.vat ? [{ key: 'vat' as const, label: L.vat, style: num(COL.vat) }] : []),
    ...(m.columns.discount ? [{ key: 'discount' as const, label: L.discount, style: num(COL.discount) }] : []),
    { key: 'total', label: L.amount, style: num(COL.total) },
  ];
  const desc: Style = { flexGrow: 1, flexBasis: 0, paddingRight: 6 };
  const indexCol: Style = { width: 22 };

  return (
    <View>
      <View style={[{ flexDirection: 'row' }, ts.head]} fixed>
        {ts.index ? <Text style={[indexCol, ts.headText]}>#</Text> : null}
        <Text style={[desc, ts.headText]}>{L.description}</Text>
        {cols.map((c) => <Text key={c.key} style={[c.style, ts.headText]}>{c.label}</Text>)}
      </View>
      {m.rows.map((r: PdfRow, i) => (
        <View key={r.key} wrap={false} style={[
          { flexDirection: 'row' }, ts.row,
          ts.zebra && i % 2 === 1 ? { backgroundColor: ts.zebra, borderRadius: 4 } : {},
        ]}>
          {ts.index ? <Text style={[indexCol, ts.index]}>{String(i + 1).padStart(2, '0')}</Text> : null}
          <View style={desc}>
            <Text style={ts.label}>{r.label}</Text>
            {r.details ? <Text style={[ts.detail, { marginTop: 2 }]}>{r.details}</Text> : null}
          </View>
          {cols.map((c) => <Text key={c.key} style={[c.style, ts.num]}>{r[c.key]}</Text>)}
        </View>
      ))}
    </View>
  );
}

/* ---------------------------- Totaux ------------------------------ */

interface TotalsStyle {
  width: number;
  box?: Style;
  label: Style;
  value: Style;
  strong: Style;
  grandRow: Style;
  grandLabel: Style;
  grandValue: Style;
}

function TotalsBlock({ m, ts }: { m: PdfModel; ts: TotalsStyle }) {
  const totals = (
    <View style={[{ width: ts.width, alignSelf: 'flex-end', marginTop: m.qr ? 0 : 14 }, ts.box ?? {}]} wrap={false}>
      {m.totals.map((row, i) => {
        const grand = row.kind === 'grand';
        const strong = row.kind === 'strong';
        return (
          <View key={i} style={[
            { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end', paddingVertical: 3 },
            grand ? ts.grandRow : {},
            // Total seul dans un encadré : pas de filet au-dessus.
            grand && i === 0 && ts.box ? { borderTopWidth: 0, marginTop: 0, paddingTop: 3 } : {},
          ]}>
            <Text style={[{ flexShrink: 1, paddingRight: 12 }, ts.label, strong ? ts.strong : {}, grand ? ts.grandLabel : {}]}>{row.label}</Text>
            <Text style={[{ textAlign: 'right' }, ts.value, strong ? ts.strong : {}, grand ? ts.grandValue : {}]}>{row.value}</Text>
          </View>
        );
      })}
    </View>
  );
  if (!m.qr) return totals;
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end', marginTop: 14 }} wrap={false}>
      <PaymentQr qr={m.qr} />
      {totals}
    </View>
  );
}

/* ------------------------ QR code de paiement --------------------- */

/** Tracé SVG d'un QR code : une ligne par série de modules noirs, marge de 4 modules. */
export function qrPath(payload: string): { d: string; size: number } {
  const { modules } = QRCode.create(payload, { errorCorrectionLevel: 'M' });
  const n = modules.size;
  const q = 4;
  let d = '';
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (!modules.get(r, c)) continue;
      let len = 1;
      while (c + len < n && modules.get(r, c + len)) len++;
      d += `M${c + q} ${r + q}h${len}v1h-${len}z`;
      c += len - 1;
    }
  }
  return { d, size: n + 2 * q };
}

function QrCode({ payload, size }: { payload: string; size: number }) {
  const { d, size: units } = qrPath(payload);
  return (
    <Svg width={size} height={size} viewBox={`0 0 ${units} ${units}`}>
      <Rect x={0} y={0} width={units} height={units} fill={N.white} />
      <Path d={d} fill={N.ink} />
    </Svg>
  );
}

/** QR + légende, à gauche des totaux (place libre dans toutes les mises en page). */
function PaymentQr({ qr }: { qr: NonNullable<PdfModel['qr']> }) {
  return (
    <View style={{ width: 200, flexDirection: 'row', alignItems: 'center' }}>
      <QrCode payload={qr.payload} size={74} />
      <Text style={{ flex: 1, marginLeft: 10, fontSize: 7.5, color: N.muted }}>{qr.caption}</Text>
    </View>
  );
}

/* ------------------------ Notes et mentions ----------------------- */

function Mentions({ m, label, text, payBox, topRule = true }: {
  m: PdfModel; label: Style; text: Style; payBox?: Style; topRule?: boolean;
}) {
  const L = m.L;
  const block = (title: string, lines: string[], style?: Style) => (
    <View style={[{ width: '48%' }, style ?? {}]} wrap={false}>
      <Text style={[label, { marginBottom: 5 }]}>{title}</Text>
      {lines.map((l, i) => <Text key={i} style={[text, { marginBottom: 2 }]}>{l}</Text>)}
    </View>
  );
  const hasColumns = m.payment.length > 0 || m.conditions.length > 0;
  return (
    <View style={[{ marginTop: 26 }, topRule ? { borderTopWidth: 0.75, borderColor: N.line, paddingTop: 16 } : {}]}>
      {m.notes ? (
        <View style={{ marginBottom: 14 }} wrap={false}>
          <Text style={[label, { marginBottom: 5 }]}>{L.notes}</Text>
          <Text style={text}>{m.notes}</Text>
        </View>
      ) : null}
      {hasColumns ? (
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          {m.payment.length ? block(L.paymentInfo, m.payment, payBox) : <View />}
          {m.conditions.length ? block(L.terms, m.conditions) : null}
        </View>
      ) : null}
      {m.footer ? <Text style={[text, { marginTop: 18, color: N.ink }]}>{m.footer}</Text> : null}
      {m.legal ? <Text style={[text, { marginTop: 6, fontSize: 7, color: N.muted }]}>{m.legal}</Text> : null}
    </View>
  );
}

/** Rappel en bas de chaque page (nº, montant, échéance) + numéro de page. */
function Footer({ m, x, style }: { m: PdfModel; x: number; style: Style }) {
  const summary = [`${m.title} ${m.numero}`, [m.hero.value, m.hero.note].filter(Boolean).join(' ')].join('  ·  ');
  return (
    <>
      <Text fixed style={[{ position: 'absolute', bottom: 26, left: x, width: 380, fontSize: 7 }, style]}>{summary}</Text>
      <Text fixed style={[{ position: 'absolute', bottom: 26, left: x, right: x, fontSize: 7, textAlign: 'right' }, style]}
        render={({ pageNumber, totalPages }) => (totalPages > 1 ? m.L.page(pageNumber, totalPages) : '')} />
    </>
  );
}

/** Objet + référence (devis d'origine / facture concernée). */
function Subject({ m, label, text, style }: { m: PdfModel; label: Style; text: Style; style?: Style }) {
  if (!m.subject && !m.reference) return null;
  return (
    <View style={style}>
      {m.subject ? (
        <>
          <Text style={[label, { marginBottom: 4 }]}>{m.L.subject}</Text>
          <Text style={text}>{m.subject}</Text>
        </>
      ) : null}
      {m.reference ? <Text style={[text, { marginTop: m.subject ? 3 : 0, color: N.ink2 }]}>{m.reference}</Text> : null}
    </View>
  );
}

// Pas d'interligne sur la page : il y fait disparaître les numéros de page,
// et hérité par le texte il fausse la hauteur des paragraphes (défauts du
// moteur PDF, couverts par les tests). L'interligne naturel d'Inter suffit.
const basePage = (pad: { top: number; x: number }): Style => ({
  paddingTop: pad.top, paddingBottom: 64, paddingHorizontal: pad.x,
  fontFamily: SANS, fontSize: 8.8, color: N.ink, backgroundColor: N.white,
});


const partyName: Style = { fontWeight: 600, fontSize: 9.5, marginBottom: 2 };
const partyLine: Style = { color: N.ink2, marginBottom: 1.6 };
const rowLabel: Style = { fontWeight: 500, color: N.ink };
const rowDetail: Style = { fontSize: 8, color: N.muted };

/* ================================================================== */
/* ESSENTIEL : sobre, le montant dû en une phrase                      */
/* ================================================================== */

function LayoutEssentiel({ m, t }: LayoutProps) {
  const a = t.color.accent;
  const X = 52;
  return (
    <Page size="A4" style={basePage({ top: 50, x: X })}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <Text style={{ fontSize: 26, fontWeight: 600, letterSpacing: -0.8, lineHeight: 1.15 }}>{m.title}</Text>
          {m.badge ? <View style={{ marginLeft: 10 }}><Badge m={m} /></View> : null}
        </View>
        <View style={{ alignItems: 'flex-end', maxWidth: 220 }}>
          {m.logo ? <Logo src={m.logo} /> : <Text style={{ fontSize: 12, fontWeight: 600, textAlign: 'right' }}>{m.sender.name}</Text>}
        </View>
      </View>

      <View style={{ marginTop: 16 }}>
        {m.meta.map((r) => (
          <View key={r.label} style={{ flexDirection: 'row', marginBottom: 2.5 }}>
            <Text style={{ width: 110, color: N.muted }}>{r.label}</Text>
            <Text style={{ fontWeight: 500 }}>{r.value}</Text>
          </View>
        ))}
      </View>

      <View style={{ flexDirection: 'row', marginTop: 28 }}>
        <View style={{ width: '50%', paddingRight: 18 }}>
          <Party p={m.sender} label={m.L.from} labelStyle={eyebrow} nameStyle={partyName} lineStyle={partyLine} />
        </View>
        <View style={{ width: '50%' }}>
          <Party p={m.client} labelStyle={eyebrow} nameStyle={partyName} lineStyle={partyLine} />
        </View>
      </View>

      <View style={{ marginTop: 32 }} wrap={false}>
        <Text style={{ fontSize: 18, fontWeight: 600, letterSpacing: -0.4, lineHeight: 1.25 }}>
          <Text style={{ color: a }}>{m.hero.value}</Text>
          {m.hero.note ? <Text>{` ${m.hero.note}`}</Text> : null}
        </Text>
      </View>
      <Subject m={m} label={eyebrow} text={{ color: N.ink }} style={{ marginTop: 14 }} />

      <View style={{ marginTop: 24 }}>
        <ItemsTable m={m} ts={{
          head: { borderBottomWidth: 0.75, borderColor: N.ink, paddingBottom: 6 },
          headText: eyebrow,
          row: { paddingVertical: 9, borderBottomWidth: 0.5, borderColor: N.line },
          label: rowLabel, detail: rowDetail, num: {},
        }} />
      </View>
      <TotalsBlock m={m} ts={{
        width: 250,
        label: { color: N.ink2 }, value: { color: N.ink }, strong: { color: N.ink, fontWeight: 600 },
        grandRow: { borderTopWidth: 0.75, borderColor: N.ink, marginTop: 5, paddingTop: 8 },
        grandLabel: { fontWeight: 600, fontSize: 10.5, color: N.ink },
        grandValue: { fontWeight: 600, fontSize: 10.5, color: N.ink },
      }} />
      <Mentions m={m} label={eyebrow} text={{ color: N.ink2 }} />
      <Footer m={m} x={X} style={{ color: N.muted }} />
    </Page>
  );
}

/* ================================================================== */
/* CARTE : résumé en encadré arrondi, façon appli bancaire             */
/* ================================================================== */

function LayoutCarte({ m, t }: LayoutProps) {
  const { accent: a, tint } = t.color;
  const X = 48;
  const cell: Style = { flexGrow: 1, flexBasis: 0, paddingLeft: 14, marginLeft: 14, borderLeftWidth: 0.75, borderColor: N.line };
  return (
    <Page size="A4" style={basePage({ top: 44, x: X })}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <View style={{ maxWidth: 250 }}>
          {m.logo ? <Logo src={m.logo} height={32} /> : <Text style={{ fontSize: 13, fontWeight: 600, letterSpacing: -0.2 }}>{m.sender.name}</Text>}
        </View>
        <View style={{ alignItems: 'flex-end' }}>
          <View style={{ flexDirection: 'row' }}>
            {m.badge ? <View style={{ marginRight: 6 }}><Badge m={m} /></View> : null}
            <View style={{ backgroundColor: tint, borderRadius: 10, paddingVertical: 3, paddingHorizontal: 9 }}>
              <Text style={{ fontWeight: 600, fontSize: 7.5, letterSpacing: 0.6, textTransform: 'uppercase', color: a }}>{m.title}</Text>
            </View>
          </View>
          <Text style={{ fontWeight: 600, fontSize: 11.5, marginTop: 6 }}>{m.numero}</Text>
        </View>
      </View>

      <View style={{ marginTop: 22, backgroundColor: N.soft, borderRadius: 12, padding: 18, flexDirection: 'row' }} wrap={false}>
        <View style={{ flexGrow: 1.6, flexBasis: 0 }}>
          <Text style={eyebrow}>{m.hero.label}</Text>
          <Text style={{ fontSize: 22, fontWeight: 600, letterSpacing: -0.6, marginTop: 5, lineHeight: 1.15 }}>{m.hero.value}</Text>
          {m.hero.note ? <Text style={{ color: N.ink2, marginTop: 3 }}>{m.hero.note}</Text> : null}
        </View>
        {m.dates.map((d) => (
          <View key={d.label} style={cell}>
            <Text style={eyebrow}>{d.label}</Text>
            <Text style={{ fontWeight: 500, fontSize: 10, marginTop: 5 }}>{d.value}</Text>
          </View>
        ))}
      </View>

      <View style={{ flexDirection: 'row', marginTop: 24 }}>
        <View style={{ width: '50%', paddingRight: 18 }}>
          <Party p={m.sender} label={m.L.from} labelStyle={eyebrow} nameStyle={partyName} lineStyle={partyLine} />
        </View>
        <View style={{ width: '50%' }}>
          <Party p={m.client} labelStyle={eyebrow} nameStyle={partyName} lineStyle={partyLine} />
        </View>
      </View>
      <Subject m={m} label={eyebrow} text={{ color: N.ink }} style={{ marginTop: 18 }} />

      <View style={{ marginTop: 22 }}>
        <ItemsTable m={m} ts={{
          head: { backgroundColor: N.soft, borderRadius: 6, paddingVertical: 6, paddingHorizontal: 10 },
          headText: eyebrow,
          row: { paddingVertical: 9, paddingHorizontal: 10, borderBottomWidth: 0.5, borderColor: N.lineSoft },
          label: rowLabel, detail: rowDetail, num: {},
        }} />
      </View>
      <TotalsBlock m={m} ts={{
        width: 260,
        box: { backgroundColor: N.soft, borderRadius: 12, paddingVertical: 10, paddingHorizontal: 14 },
        label: { color: N.ink2 }, value: { color: N.ink }, strong: { color: N.ink, fontWeight: 600 },
        grandRow: { borderTopWidth: 0.75, borderColor: N.line, marginTop: 5, paddingTop: 8 },
        grandLabel: { fontWeight: 600, fontSize: 10, color: N.ink },
        grandValue: { fontWeight: 600, fontSize: 13, color: a },
      }} />
      <Mentions m={m} topRule={false}
        label={{ ...eyebrow, color: N.muted }} text={{ color: N.ink2 }}
        payBox={{ backgroundColor: tint, borderRadius: 10, padding: 12 }} />
      <Footer m={m} x={X} style={{ color: N.muted }} />
    </Page>
  );
}

/* ================================================================== */
/* IMPACT : bandeau en dégradé, montant en très gros                   */
/* ================================================================== */

function LayoutImpact({ m, t }: LayoutProps) {
  const { accent: a, accent2: a2 } = t.color;
  const X = 48;
  const TOP = 40;
  const BAND = 236;
  /** Texte secondaire sur le bandeau : blanc à peine teinté (contraste ≥ 4,5:1, testé). */
  const onBand = bandSecondary(a);
  const label: Style = { ...eyebrow, color: a, fontWeight: 600 };
  return (
    <Page size="A4" style={basePage({ top: TOP, x: X })}>
      <View style={{ marginTop: -TOP, marginHorizontal: -X, height: BAND, paddingTop: 36, paddingBottom: 30, paddingHorizontal: X, justifyContent: 'space-between' }}>
        <Svg width={A4_WIDTH} height={BAND} style={{ position: 'absolute', top: 0, left: 0 }}>
          <Defs>
            <LinearGradient id="band" x1="0" y1="0" x2="1" y2="1">
              <Stop offset="0" stopColor={a} />
              <Stop offset="1" stopColor={a2} />
            </LinearGradient>
            {/* Ombre douce en bas à droite : de la profondeur, sans éclaircir sous le texte. */}
            <RadialGradient id="glow" cx="0.85" cy="1" r="0.6">
              <Stop offset="0" stopColor="#000000" stopOpacity={0.22} />
              <Stop offset="1" stopColor="#000000" stopOpacity={0} />
            </RadialGradient>
          </Defs>
          <Rect x="0" y="0" width={A4_WIDTH} height={BAND} fill="url(#band)" />
          <Rect x="0" y="0" width={A4_WIDTH} height={BAND} fill="url(#glow)" />
        </Svg>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' }}>
          <View style={{ maxWidth: 260 }}>
            {m.logo ? (
              <View style={{ backgroundColor: N.white, borderRadius: 8, padding: 6, alignSelf: 'flex-start' }}>
                <Logo src={m.logo} height={28} maxWidth={150} />
              </View>
            ) : <Text style={{ fontSize: 13, fontWeight: 600, color: N.white, letterSpacing: -0.2 }}>{m.sender.name}</Text>}
          </View>
          <View style={{ alignItems: 'flex-end' }}>
            <Text style={{ ...eyebrow, color: onBand }}>{m.title}</Text>
            <Text style={{ fontSize: 11, fontWeight: 600, color: N.white, marginTop: 3 }}>{m.numero}</Text>
            {m.badge ? <View style={{ marginTop: 6 }}><Badge m={m} /></View> : null}
          </View>
        </View>
        <View>
          <Text style={{ ...eyebrow, color: onBand }}>{m.hero.label}</Text>
          <Text style={{ fontSize: 36, fontWeight: 700, letterSpacing: -1.2, color: N.white, marginTop: 4, lineHeight: 1.1 }}>{m.hero.value}</Text>
          {m.hero.note ? <Text style={{ fontSize: 10, color: onBand, marginTop: 2 }}>{m.hero.note}</Text> : null}
        </View>
      </View>

      <View style={{ flexDirection: 'row', marginTop: 26 }}>
        <View style={{ width: '36%', paddingRight: 14 }}>
          <Party p={m.sender} label={m.L.from} labelStyle={label} nameStyle={partyName} lineStyle={partyLine} />
        </View>
        <View style={{ width: '36%', paddingRight: 14 }}>
          <Party p={m.client} labelStyle={label} nameStyle={partyName} lineStyle={partyLine} />
        </View>
        <View style={{ width: '28%' }}>
          {m.dates.map((d) => (
            <View key={d.label} style={{ marginBottom: 8 }}>
              <Text style={[label, { marginBottom: 3 }]}>{d.label}</Text>
              <Text style={{ fontWeight: 500 }}>{d.value}</Text>
            </View>
          ))}
        </View>
      </View>
      <Subject m={m} label={label} text={{ color: N.ink }} style={{ marginTop: 16 }} />

      <View style={{ marginTop: 22 }}>
        <ItemsTable m={m} ts={{
          head: { borderBottomWidth: 1.5, borderColor: a, paddingBottom: 6, paddingHorizontal: 8 },
          headText: label,
          row: { paddingVertical: 9, paddingHorizontal: 8 },
          zebra: N.softer,
          label: rowLabel, detail: rowDetail, num: {},
        }} />
      </View>
      <View style={{ borderTopWidth: 0.75, borderColor: N.line }} />
      <TotalsBlock m={m} ts={{
        width: 260,
        label: { color: N.ink2 }, value: { color: N.ink }, strong: { color: N.ink, fontWeight: 600 },
        grandRow: { backgroundColor: a, borderRadius: 8, marginTop: 6, paddingVertical: 9, paddingHorizontal: 12 },
        grandLabel: { fontWeight: 600, fontSize: 10, color: N.white },
        grandValue: { fontWeight: 700, fontSize: 12, color: N.white },
      }} />
      <Mentions m={m} label={label} text={{ color: N.ink2 }} />
      <Footer m={m} x={X} style={{ color: N.muted }} />
    </Page>
  );
}

/* ================================================================== */
/* TECH : grille fine, chiffres à chasse fixe                          */
/* ================================================================== */

function LayoutTech({ m, t }: LayoutProps) {
  const a = t.color.accent;
  const X = 48;
  const mono: Style = { fontFamily: MONO, fontWeight: 400 };
  const label: Style = { ...mono, fontSize: 6.5, letterSpacing: 0.6, textTransform: 'uppercase', color: N.muted };
  const grid = [...m.meta, { label: m.hero.label, value: m.hero.value }];
  return (
    <Page size="A4" style={basePage({ top: 44, x: X })}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <View style={{ maxWidth: 260 }}>
          {m.logo ? <Logo src={m.logo} height={28} /> : <Text style={{ fontSize: 11, fontWeight: 600 }}>{m.sender.name}</Text>}
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          {m.badge ? <View style={{ marginRight: 8 }}><Badge m={m} /></View> : null}
          <View style={{ width: 6, height: 6, backgroundColor: a, marginRight: 6 }} />
          <Text style={{ ...mono, fontSize: 7.5, letterSpacing: 0.8, textTransform: 'uppercase', color: N.ink }}>{m.title}</Text>
        </View>
      </View>

      <Text style={{ fontSize: 44, fontWeight: 600, letterSpacing: -2, lineHeight: 1.05, marginTop: 30 }}>{m.title}</Text>
      {m.hero.note ? <Text style={{ ...mono, fontSize: 8, color: N.ink2, marginTop: 4 }}>{`→ ${m.hero.note}`}</Text> : null}

      <View style={{ flexDirection: 'row', marginTop: 18, borderTopWidth: 0.75, borderBottomWidth: 0.75, borderColor: N.ink }} wrap={false}>
        {grid.map((g, i) => (
          <View key={g.label} style={{ flexGrow: 1, flexBasis: 0, paddingVertical: 9, paddingHorizontal: 10, borderLeftWidth: i ? 0.5 : 0, borderColor: N.line }}>
            <Text style={label}>{g.label}</Text>
            <Text style={{ ...mono, fontWeight: 500, fontSize: 9.5, marginTop: 4, color: i === grid.length - 1 ? a : N.ink }}>{g.value}</Text>
          </View>
        ))}
      </View>

      <View style={{ flexDirection: 'row', marginTop: 24 }}>
        <View style={{ width: '50%', paddingRight: 18 }}>
          <Party p={m.sender} label={m.L.from} labelStyle={label} nameStyle={partyName} lineStyle={partyLine} />
        </View>
        <View style={{ width: '50%' }}>
          <Party p={m.client} labelStyle={label} nameStyle={partyName} lineStyle={partyLine} />
        </View>
      </View>
      <Subject m={m} label={label} text={{ color: N.ink }} style={{ marginTop: 18 }} />

      <View style={{ marginTop: 22 }}>
        <ItemsTable m={m} ts={{
          head: { borderBottomWidth: 0.75, borderColor: N.ink, paddingBottom: 6 },
          headText: label,
          row: { paddingVertical: 9, borderBottomWidth: 0.5, borderColor: N.line, borderStyle: 'dashed' },
          label: rowLabel, detail: rowDetail,
          num: { ...mono, fontSize: 8.4 },
          index: { ...mono, fontSize: 8, color: N.muted },
        }} />
      </View>
      <TotalsBlock m={m} ts={{
        width: 260,
        label: { ...mono, fontSize: 7.5, textTransform: 'uppercase', letterSpacing: 0.4, color: N.ink2 },
        value: { ...mono, fontSize: 8.6, color: N.ink },
        strong: { fontWeight: 500, color: N.ink },
        grandRow: { borderTopWidth: 0.75, borderColor: N.ink, marginTop: 5, paddingTop: 8 },
        grandLabel: { fontWeight: 500, color: N.ink },
        grandValue: { fontWeight: 500, fontSize: 14, color: a },
      }} />
      <Mentions m={m} label={label} text={{ color: N.ink2 }} />
      <Footer m={m} x={X} style={{ ...mono, color: N.muted }} />
    </Page>
  );
}

/* ================================================================== */
/* SIGNATURE : grand titre à empattements, style magazine              */
/* ================================================================== */

function LayoutSignature({ m, t }: LayoutProps) {
  const a = t.color.accent;
  const X = 54;
  return (
    <Page size="A4" style={basePage({ top: 48, x: X })}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <View style={{ maxWidth: 280 }}>
          {m.logo ? <Logo src={m.logo} height={30} /> : <Text style={{ fontSize: 11, fontWeight: 600 }}>{m.sender.name}</Text>}
        </View>
        <Badge m={m} />
      </View>

      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end', marginTop: 30 }}>
        <Text style={{ fontFamily: SERIF, fontSize: 60, letterSpacing: -1.2, lineHeight: 1 }}>{m.title}</Text>
        <Text style={{ fontWeight: 500, fontSize: 10, color: N.ink2, paddingBottom: 8 }}>{m.number}</Text>
      </View>
      <View style={{ borderTopWidth: 0.75, borderColor: N.ink, marginTop: 12 }} />

      <View style={{ flexDirection: 'row', marginTop: 18 }}>
        <View style={{ width: '36%', paddingRight: 14 }}>
          <Party p={m.client} labelStyle={eyebrow} nameStyle={partyName} lineStyle={partyLine} />
        </View>
        <View style={{ width: '36%', paddingRight: 14 }}>
          <Party p={m.sender} label={m.L.from} labelStyle={eyebrow} nameStyle={partyName} lineStyle={partyLine} />
        </View>
        <View style={{ width: '28%' }}>
          {m.dates.map((d) => (
            <View key={d.label} style={{ marginBottom: 8 }}>
              <Text style={[eyebrow, { marginBottom: 3 }]}>{d.label}</Text>
              <Text style={{ fontWeight: 500 }}>{d.value}</Text>
            </View>
          ))}
        </View>
      </View>

      <View style={{ marginTop: 26 }} wrap={false}>
        <Text style={eyebrow}>{m.hero.label}</Text>
        <Text style={{ fontFamily: SERIF, fontSize: 40, color: a, letterSpacing: -0.6, lineHeight: 1.1, marginTop: 2 }}>{m.hero.value}</Text>
        {m.hero.note ? <Text style={{ color: N.ink2, marginTop: 5 }}>{m.hero.note}</Text> : null}
      </View>
      <Subject m={m} label={eyebrow} text={{ color: N.ink }} style={{ marginTop: 16 }} />

      <View style={{ marginTop: 22 }}>
        <ItemsTable m={m} ts={{
          head: { borderBottomWidth: 0.75, borderColor: N.ink, paddingBottom: 6 },
          headText: eyebrow,
          row: { paddingVertical: 10, borderBottomWidth: 0.5, borderColor: N.line },
          label: rowLabel, detail: rowDetail, num: {},
        }} />
      </View>
      <TotalsBlock m={m} ts={{
        width: 250,
        label: { color: N.ink2 }, value: { color: N.ink }, strong: { color: N.ink, fontWeight: 600 },
        grandRow: { borderTopWidth: 0.75, borderColor: N.ink, marginTop: 6, paddingTop: 6 },
        grandLabel: { fontWeight: 600, color: N.ink, paddingBottom: 3 },
        grandValue: { fontFamily: SERIF, fontSize: 22, color: a, lineHeight: 1.1 },
      }} />
      <Mentions m={m} label={eyebrow} text={{ color: N.ink2 }} />
      <Footer m={m} x={X} style={{ color: N.muted }} />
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
      {t.layout === 'carte' ? <LayoutCarte {...props} />
        : t.layout === 'impact' ? <LayoutImpact {...props} />
        : t.layout === 'tech' ? <LayoutTech {...props} />
        : t.layout === 'signature' ? <LayoutSignature {...props} />
        : <LayoutEssentiel {...props} />}
    </Document>
  );
}
