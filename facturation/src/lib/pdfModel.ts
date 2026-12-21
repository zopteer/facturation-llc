// Prépare tout le texte d'un PDF (déjà formaté dans la bonne langue).
// Les mises en page (components/DocumentPdf.tsx) ne font que l'agencer :
// un seul endroit pour les règles = moins de bugs d'un modèle à l'autre.
import { formatDate, formatDateLong } from './dates';
import { docTotals, isPrintableLine, paidCents } from './finance';
import { pdfLabels, type PdfLabels } from './i18n';
import { formatMoney, formatNumber, formatPercent, lineTotalCents, type Totals } from './money';
import { epcPayload } from './sepaQr';
import type { ClientRow, DocumentLineRow, DocumentRow, Lang, SettingsRow } from './types';

export interface PdfRow {
  key: string;
  label: string;
  details: string;
  qty: string;
  unitPrice: string;
  vat: string;
  discount: string;
  total: string;
}

export interface PdfTotalRow {
  label: string;
  value: string;
  /** strong : total intermédiaire en gras ; grand : montant final mis en avant. */
  kind: 'normal' | 'strong' | 'grand';
}

export interface PdfParty {
  title: string;
  name: string;
  lines: string[];
}

export interface PdfHero {
  label: string;               // « Montant dû », « Total du devis »…
  value: string;               // montant mis en avant
  note: string;                // « à régler avant le 18 janvier 2027 »…
}

export interface PdfModel {
  lang: Lang;
  L: PdfLabels;
  title: string;               // « Facture », « Invoice »…
  number: string;              // « Nº 2026-012 » ou « Brouillon du 19/12/2026 »
  /** Numéro seul (« 2026-012 ») ou « Brouillon ». */
  numero: string;
  dates: Array<{ label: string; value: string }>;
  /** Numéro + dates, pour les grilles d'en-tête. */
  meta: Array<{ label: string; value: string }>;
  hero: PdfHero;
  /** Pastille d'état : « Payée », « Annulée » ou vide. */
  badge: string;
  sender: PdfParty;
  client: PdfParty;
  logo: string;
  subject: string;
  reference: string;           // « Avoir sur la facture 2026-003 »…
  columns: { vat: boolean; discount: boolean };
  rows: PdfRow[];
  totals: PdfTotalRow[];
  payment: string[];
  /** QR code de paiement (virement SEPA pré-rempli), si la facture s'y prête. */
  qr: { payload: string; caption: string } | null;
  conditions: string[];
  notes: string;
  footer: string;
  legal: string;
  totalsRaw: Totals;
}

export interface PdfExtras {
  /** Total des paiements déjà reçus (facture). */
  paidCents?: number;
  /** Total des avoirs émis sur la facture. */
  creditedCents?: number;
  /** Numéro du devis d'origine (facture) ou de la facture concernée (avoir). */
  relatedNumero?: string | null;
}

function nonEmpty(lines: Array<string | null | undefined | false>): string[] {
  return lines.map((l) => (typeof l === 'string' ? l.trim() : '')).filter(Boolean);
}

function cityLine(postal?: string, city?: string): string {
  return [postal, city].filter((s) => s?.trim()).join(' ');
}

export function buildPdfModel(
  doc: DocumentRow,
  lines: DocumentLineRow[],
  settings: SettingsRow,
  extras: PdfExtras = {},
): PdfModel {
  const lang = doc.lang === 'en' ? 'en' : 'fr';
  const base = pdfLabels(lang);
  const money = (cents: number) => formatMoney(cents, doc.currency, lang);
  const totals = docTotals(doc, lines);
  // Aucune TVA (franchise, ou LLC américaine à 0 %) : pas de « HT / TVA 0 % / TTC »,
  // juste « Total ».
  const noVat = doc.vat_na || totals.vatGroups.every((g) => g.rate === 0);
  const L = noVat
    ? { ...base, unitPrice: base.unitPriceNoVat, amount: base.amountNoVat, subtotal: base.subtotal.replace(/ HT$/, '') }
    : base;

  const printable = lines.filter(isPrintableLine);
  const distinctRates = new Set(printable.map((l) => Number(l.vat_rate) || 0));
  const columns = {
    vat: !doc.vat_na && distinctRates.size > 1,
    discount: printable.some((l) => Number(l.discount_percent) > 0),
  };

  const rows: PdfRow[] = printable.map((l) => ({
    key: l.id,
    label: l.label.trim(),
    details: l.details.trim(),
    qty: `${formatNumber(Number(l.quantity) || 0, lang)}${l.unit.trim() ? ` ${l.unit.trim()}` : ''}`,
    unitPrice: money(l.unit_price_cents),
    vat: formatPercent(doc.vat_na ? 0 : Number(l.vat_rate) || 0, lang),
    discount: Number(l.discount_percent) > 0 ? `-${formatPercent(Number(l.discount_percent), lang)}` : '',
    total: money(lineTotalCents({
      quantity: Number(l.quantity) || 0,
      unitPriceCents: l.unit_price_cents,
      discountPercent: Number(l.discount_percent) || 0,
    })),
  }));

  /* --- Totaux --- */
  const out: PdfTotalRow[] = [];
  if (totals.discountCents > 0) {
    out.push({ label: L.subtotal, value: money(totals.subtotalCents), kind: 'normal' });
    const pct = doc.discount_type === 'percent' ? ` (${formatPercent(doc.discount_value, lang)})` : '';
    out.push({ label: `${L.globalDiscount}${pct}`, value: `-${money(totals.discountCents)}`, kind: 'normal' });
  }
  const paid = extras.paidCents ?? paidCents(doc);
  const credited = extras.creditedCents ?? 0;
  const showBalance = doc.type === 'facture' && doc.status !== 'brouillon' && (paid > 0 || credited > 0);

  if (noVat) {
    out.push({ label: L.total, value: money(totals.totalTTCCents), kind: showBalance ? 'strong' : 'grand' });
  } else {
    out.push({ label: L.totalHT, value: money(totals.totalHTCents), kind: 'normal' });
    const groups = totals.vatGroups.length ? totals.vatGroups : [{ rate: doc.vat_rate, baseCents: 0, vatCents: 0 }];
    for (const g of groups) {
      const base = groups.length > 1 ? ` (${money(g.baseCents)})` : '';
      out.push({ label: `${L.vatRate(formatPercent(g.rate, lang))}${base}`, value: money(g.vatCents), kind: 'normal' });
    }
    out.push({ label: L.totalTTC, value: money(totals.totalTTCCents), kind: showBalance ? 'strong' : 'grand' });
  }
  if (showBalance) {
    if (paid > 0) out.push({ label: L.alreadyPaid, value: `-${money(paid)}`, kind: 'normal' });
    if (credited > 0) out.push({ label: L.credited, value: `-${money(credited)}`, kind: 'normal' });
    out.push({ label: L.balanceDue, value: money(Math.max(0, totals.totalTTCCents - paid - credited)), kind: 'grand' });
  }

  /* --- Parties --- */
  const c: Partial<ClientRow> = doc.client_snapshot ?? {};
  const person = [c.first_name, c.last_name].filter((s) => s?.trim()).join(' ');
  const clientName = c.company?.trim() || person;
  const client: PdfParty = {
    title: doc.type === 'devis' ? L.quoteFor : L.billTo,
    name: clientName,
    lines: nonEmpty([
      c.company?.trim() && person ? person : '',
      c.company_id,
      c.vat_number ? `${L.vatNumber}${L.colon}${c.vat_number}` : '',
      c.address,
      cityLine(c.postal_code, c.city),
      c.country,
      c.email,
      c.phone,
    ]),
  };
  const sender: PdfParty = {
    title: L.from,
    name: settings.company_name.trim(),
    lines: nonEmpty([
      settings.company_id,
      settings.vat_number ? `${L.vatNumber}${L.colon}${settings.vat_number}` : '',
      settings.address,
      cityLine(settings.postal_code, settings.city),
      settings.country,
      settings.email,
      settings.phone,
      settings.website,
    ]),
  };

  /* --- Dates --- */
  const dates = [{ label: L.issueDate, value: formatDate(doc.issue_date, lang) }];
  if (doc.type === 'facture') {
    if (doc.due_on_receipt) dates.push({ label: L.dueDate, value: L.onReceipt });
    else if (doc.due_date) dates.push({ label: L.dueDate, value: formatDate(doc.due_date, lang) });
  } else if (doc.type === 'devis' && doc.due_date) {
    dates.push({ label: L.validUntil, value: formatDate(doc.due_date, lang) });
  }

  /* --- Paiement & conditions --- */
  const payment = doc.type === 'facture' ? nonEmpty([
    doc.payment_transfer && settings.iban ? `${L.iban}${L.colon}${settings.iban}` : '',
    doc.payment_transfer && settings.bic ? `${L.bic}${L.colon}${settings.bic}` : '',
    doc.payment_cheque ? L.cheque : '',
    ...settings.payment_other.split('\n'),
  ]) : [];

  // QR code : facture finalisée, en euros, payable par virement, avec un reste à payer.
  const dueCents = Math.max(0, totals.totalTTCCents - paid - credited);
  const qrPayload = settings.payment_qr && doc.type === 'facture' && doc.numero && doc.currency === 'EUR'
    && doc.payment_transfer && (doc.status === 'envoyee') && dueCents > 0
    ? epcPayload({
      name: settings.company_name, iban: settings.iban, bic: settings.bic, amountCents: dueCents,
      reference: `${L.docTitle.facture} ${doc.numero}`,
    })
    : null;
  const qr = qrPayload ? { payload: qrPayload, caption: L.qrCaption } : null;

  const conditions: string[] = [];
  if (doc.type === 'facture') {
    conditions.push(doc.due_on_receipt ? L.payOnReceipt
      : doc.due_date ? L.payBefore(formatDate(doc.due_date, lang)) : L.payToAgree);
    if (settings.late_penalty_enabled) conditions.push(L.latePenalty);
  } else if (doc.type === 'devis' && doc.due_date) {
    conditions.push(L.quoteValidity(formatDate(doc.due_date, lang)));
  }
  if (doc.vat_na) conditions.push(L.vatNotApplicable);

  const reference = extras.relatedNumero
    ? (doc.type === 'avoir' ? L.creditFor(extras.relatedNumero)
      : doc.type === 'facture' && doc.quote_id ? L.fromQuote(extras.relatedNumero) : '')
    : '';

  /* --- Montant mis en avant --- */
  const long = (iso: string | null) => formatDateLong(iso, lang);
  const finalRow = out[out.length - 1];
  let hero: PdfHero;
  if (doc.type === 'devis') {
    hero = { label: L.quoteTotal, value: finalRow.value, note: doc.due_date ? L.validUntilLong(long(doc.due_date)) : '' };
  } else if (doc.type === 'avoir') {
    hero = { label: L.creditTotal, value: finalRow.value, note: reference };
  } else if (doc.status === 'payee') {
    hero = { label: L.paidTotal, value: money(totals.totalTTCCents), note: doc.paid_at ? L.paidOn(long(doc.paid_at)) : '' };
  } else {
    hero = {
      label: showBalance ? L.balanceDue : L.amountDue,
      value: finalRow.value,
      note: doc.due_on_receipt ? L.dueOnReceipt : doc.due_date ? L.dueBy(long(doc.due_date)) : '',
    };
  }
  const badge = doc.type === 'facture' && doc.status === 'payee' ? L.badgePaid
    : doc.type === 'facture' && doc.status === 'annulee' ? L.badgeVoid : '';
  const numero = doc.numero ?? L.draft;

  return {
    lang,
    L,
    title: L.docTitle[doc.type],
    number: doc.numero ? `${L.numberPrefix}\u00A0${doc.numero}` : `${L.draftOf} ${formatDate(doc.issue_date, lang)}`,
    numero,
    dates,
    meta: [{ label: L.docNumber[doc.type], value: numero }, ...dates],
    hero,
    badge,
    sender,
    client,
    logo: settings.logo?.startsWith('data:image/') ? settings.logo : '',
    subject: doc.subject.trim(),
    reference,
    columns,
    rows,
    totals: out,
    payment,
    qr,
    conditions,
    notes: doc.notes.trim(),
    footer: (doc.footer || settings.footer_default).trim(),
    legal: settings.legal_mentions.trim(),
    totalsRaw: totals,
  };
}
