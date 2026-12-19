// Vue d'ensemble des documents : totaux, reste à payer, statut affiché,
// statistiques et export CSV. Fonctions pures (testables).
import { daysBetween } from './dates';
import { balanceCents, displayStatus, docTotals, effectiveDueDate, paidCents, type DisplayStatus } from './finance';
import type { Currency, Totals } from './money';
import type { DocumentLineRow, DocumentRow } from './types';

export interface DocSummary {
  doc: DocumentRow;
  totals: Totals;
  paidCents: number;
  creditedCents: number;
  balanceCents: number;
  status: DisplayStatus;
  clientName: string;
  /** Jours de retard (> 0 si échue et non soldée). */
  daysLate: number;
}

function clientName(doc: DocumentRow): string {
  const c = doc.client_snapshot ?? {};
  return c.company?.trim() || [c.first_name, c.last_name].filter((s) => s?.trim()).join(' ');
}

export function summarize(docs: DocumentRow[], lines: Map<string, DocumentLineRow[]>, today: string): DocSummary[] {
  const totalsById = new Map(docs.map((d) => [d.id, docTotals(d, lines.get(d.id) ?? [])]));
  const credited = new Map<string, number>();
  const invoicedQuotes = new Set<string>();
  for (const d of docs) {
    if (d.type === 'avoir' && d.invoice_id && d.status !== 'brouillon' && d.status !== 'annulee') {
      credited.set(d.invoice_id, (credited.get(d.invoice_id) ?? 0) + (totalsById.get(d.id)?.totalTTCCents ?? 0));
    }
    if (d.type === 'facture' && d.quote_id && d.status !== 'annulee') invoicedQuotes.add(d.quote_id);
  }
  return docs.map((doc) => {
    const totals = totalsById.get(doc.id)!;
    const cr = credited.get(doc.id) ?? 0;
    const balance = balanceCents(doc, totals.totalTTCCents, cr);
    const status = displayStatus(doc, { totalTTCCents: totals.totalTTCCents, creditedCents: cr, invoiced: invoicedQuotes.has(doc.id), today });
    const late = status.key === 'retard' ? Math.max(0, daysBetween(effectiveDueDate(doc), today)) : 0;
    return { doc, totals, paidCents: paidCents(doc), creditedCents: cr, balanceCents: balance, status, clientName: clientName(doc), daysLate: late };
  });
}

export type ByCurrency = Record<Currency, number>;
const zero = (): ByCurrency => ({ EUR: 0, USD: 0 });

export interface Overview {
  outstanding: ByCurrency;      // reste à encaisser (factures envoyées)
  overdue: ByCurrency;          // dont en retard
  overdueCount: number;
  collectedThisMonth: ByCurrency;
  collectedThisYear: ByCurrency;
  invoicedThisYear: ByCurrency; // HT facturé (avoirs déduits)
  pendingQuotes: number;
  pendingQuotesAmount: ByCurrency;
}

export function overview(rows: DocSummary[], today: string): Overview {
  const o: Overview = {
    outstanding: zero(), overdue: zero(), overdueCount: 0, collectedThisMonth: zero(),
    collectedThisYear: zero(), invoicedThisYear: zero(), pendingQuotes: 0, pendingQuotesAmount: zero(),
  };
  const month = today.slice(0, 7);
  const year = today.slice(0, 4);
  for (const r of rows) {
    const { doc } = r;
    if (doc.type === 'facture' && doc.status !== 'brouillon' && doc.status !== 'annulee') {
      o.outstanding[doc.currency] += r.balanceCents;
      if (r.status.key === 'retard') { o.overdue[doc.currency] += r.balanceCents; o.overdueCount++; }
      if (doc.issue_date.startsWith(year)) o.invoicedThisYear[doc.currency] += r.totals.totalHTCents;
      for (const p of doc.payments) {
        if (p.date.startsWith(month)) o.collectedThisMonth[doc.currency] += p.amount_cents;
        if (p.date.startsWith(year)) o.collectedThisYear[doc.currency] += p.amount_cents;
      }
      // Ancienne facture marquée payée sans détail de paiement.
      if (doc.status === 'payee' && doc.payments.length === 0) {
        const date = doc.paid_at ?? doc.issue_date;
        if (date.startsWith(month)) o.collectedThisMonth[doc.currency] += r.totals.totalTTCCents - r.creditedCents;
        if (date.startsWith(year)) o.collectedThisYear[doc.currency] += r.totals.totalTTCCents - r.creditedCents;
      }
    }
    if (doc.type === 'avoir' && doc.status !== 'brouillon' && doc.issue_date.startsWith(year)) {
      o.invoicedThisYear[doc.currency] -= r.totals.totalHTCents;
    }
    if (doc.type === 'devis' && (r.status.key === 'envoyee' || r.status.key === 'acceptee')) {
      o.pendingQuotes++;
      o.pendingQuotesAmount[doc.currency] += r.totals.totalHTCents;
    }
  }
  return o;
}

export interface MonthPoint { month: string; invoiced: number; collected: number }

/** Chiffre d'affaires HT facturé et montants encaissés, mois par mois (12 derniers mois). */
export function monthlySeries(rows: DocSummary[], currency: Currency, today: string, months = 12): MonthPoint[] {
  const keys: string[] = [];
  const [y, m] = today.split('-').map(Number);
  for (let i = months - 1; i >= 0; i--) {
    const d = new Date(y, m - 1 - i, 1);
    keys.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
  }
  const map = new Map(keys.map((k) => [k, { month: k, invoiced: 0, collected: 0 }]));
  for (const r of rows) {
    const { doc } = r;
    if (doc.currency !== currency || doc.status === 'brouillon') continue;
    if (doc.type === 'facture' && doc.status !== 'annulee') {
      const pt = map.get(doc.issue_date.slice(0, 7));
      if (pt) pt.invoiced += r.totals.totalHTCents;
      for (const p of doc.payments) {
        const pp = map.get(p.date.slice(0, 7));
        if (pp) pp.collected += p.amount_cents;
      }
      if (doc.status === 'payee' && doc.payments.length === 0) {
        const pp = map.get((doc.paid_at ?? doc.issue_date).slice(0, 7));
        if (pp) pp.collected += r.totals.totalTTCCents - r.creditedCents;
      }
    }
    if (doc.type === 'avoir') {
      const pt = map.get(doc.issue_date.slice(0, 7));
      if (pt) pt.invoiced -= r.totals.totalHTCents;
    }
  }
  return keys.map((k) => map.get(k)!);
}

export interface ClientRank { name: string; invoiced: number; outstanding: number; count: number }

/** Meilleurs clients par CA HT facturé (une devise). */
export function topClients(rows: DocSummary[], currency: Currency, year?: string): ClientRank[] {
  const map = new Map<string, ClientRank>();
  for (const r of rows) {
    const { doc } = r;
    if (doc.currency !== currency || doc.status === 'brouillon' || doc.status === 'annulee') continue;
    if (doc.type === 'devis') continue;
    if (year && !doc.issue_date.startsWith(year)) continue;
    const key = r.clientName || 'Sans client';
    const entry = map.get(key) ?? { name: key, invoiced: 0, outstanding: 0, count: 0 };
    if (doc.type === 'facture') {
      entry.invoiced += r.totals.totalHTCents;
      entry.outstanding += r.balanceCents;
      entry.count++;
    } else {
      entry.invoiced -= r.totals.totalHTCents;
    }
    map.set(key, entry);
  }
  return [...map.values()].sort((a, b) => b.invoiced - a.invoiced);
}

/* ------------------------------------------------------------------ */
/* Export CSV (ouvrable dans Excel, séparateur « ; »)                  */
/* ------------------------------------------------------------------ */

function csvCell(v: string | number): string {
  const s = String(v);
  return /[;"\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

const euros = (cents: number) => (cents / 100).toFixed(2).replace('.', ',');

export function documentsCsv(rows: DocSummary[]): string {
  const header = ['Type', 'Numéro', 'Date', 'Échéance', 'Client', 'Objet', 'Devise', 'Total HT', 'TVA', 'Total TTC', 'Payé', 'Avoirs', 'Reste à payer', 'Statut'];
  const typeLabel = { facture: 'Facture', devis: 'Devis', avoir: 'Avoir' } as const;
  const body = rows.map((r) => [
    typeLabel[r.doc.type], r.doc.numero ?? 'brouillon', r.doc.issue_date, r.doc.due_date ?? '',
    r.clientName, r.doc.subject, r.doc.currency,
    euros(r.totals.totalHTCents), euros(r.totals.totalTVACents), euros(r.totals.totalTTCCents),
    euros(r.paidCents), euros(r.creditedCents), euros(r.balanceCents), r.status.label,
  ].map(csvCell).join(';'));
  // BOM : Excel reconnaît les accents.
  return '\uFEFF' + [header.join(';'), ...body].join('\r\n');
}
