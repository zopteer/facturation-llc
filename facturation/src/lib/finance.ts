// Calculs « métier » purs (sans stockage) : totaux d'un document,
// sommes payées, reste à payer, statut affiché (en retard, partiel…).
import { addDays } from './dates';
import { computeTotals, type Totals } from './money';
import type { DocumentLineRow, DocumentRow, DocumentStatus } from './types';

export function docTotals(doc: Pick<DocumentRow, 'vat_na' | 'discount_type' | 'discount_value'>, lines: DocumentLineRow[]): Totals {
  return computeTotals(
    lines.map((l) => ({
      quantity: Number(l.quantity) || 0,
      unitPriceCents: Number(l.unit_price_cents) || 0,
      vatRate: Number(l.vat_rate) || 0,
      discountPercent: Number(l.discount_percent) || 0,
    })),
    { vatNa: doc.vat_na, discount: { type: doc.discount_type, value: Number(doc.discount_value) || 0 } },
  );
}

/** Une ligne totalement vide (ni texte ni prix) n'est pas imprimée. */
export function isPrintableLine(l: Pick<DocumentLineRow, 'label' | 'details' | 'unit_price_cents'>): boolean {
  return !!(l.label?.trim() || l.details?.trim() || Number(l.unit_price_cents));
}

export function paidCents(doc: Pick<DocumentRow, 'payments'>): number {
  return (doc.payments ?? []).reduce((sum, p) => sum + (Number(p.amount_cents) || 0), 0);
}

/** Date limite de paiement : échéance saisie, sinon à réception, sinon 30 jours. */
export function effectiveDueDate(doc: Pick<DocumentRow, 'due_date' | 'due_on_receipt' | 'issue_date'>): string {
  if (doc.due_date) return doc.due_date;
  return doc.due_on_receipt ? doc.issue_date : addDays(doc.issue_date, 30);
}

/** Reste à payer d'une facture (0 si payée ou annulée). */
export function balanceCents(
  doc: Pick<DocumentRow, 'type' | 'status' | 'payments'>,
  totalTTCCents: number,
  creditedCents = 0,
): number {
  if (doc.type !== 'facture') return 0;
  if (doc.status === 'payee' || doc.status === 'annulee' || doc.status === 'brouillon') return 0;
  return Math.max(0, totalTTCCents - paidCents(doc) - creditedCents);
}

export type DisplayStatusKey =
  | DocumentStatus | 'partielle' | 'retard' | 'expire' | 'facture' | 'emis';

export interface DisplayStatus {
  key: DisplayStatusKey;
  label: string;
}

const LABEL: Record<DisplayStatusKey, string> = {
  brouillon: 'Brouillon',
  envoyee: 'Envoyée',
  partielle: 'Paiement partiel',
  retard: 'En retard',
  payee: 'Payée',
  annulee: 'Annulée',
  acceptee: 'Accepté',
  refusee: 'Refusé',
  expire: 'Expiré',
  facture: 'Facturé',
  emis: 'Émis',
};

/**
 * Statut à afficher, calculé à partir du statut enregistré, des paiements
 * et de la date du jour.
 */
export function displayStatus(
  doc: DocumentRow,
  ctx: { totalTTCCents: number; creditedCents?: number; invoiced?: boolean; today: string },
): DisplayStatus {
  const make = (key: DisplayStatusKey, label = LABEL[key]) => ({ key, label });
  if (doc.status === 'brouillon') return make('brouillon');

  if (doc.type === 'avoir') return make('emis');

  if (doc.type === 'devis') {
    if (ctx.invoiced) return make('facture');
    if (doc.status === 'acceptee') return make('acceptee');
    if (doc.status === 'refusee') return make('refusee');
    if (doc.status === 'annulee') return make('annulee', 'Annulé');
    if (doc.due_date && ctx.today > doc.due_date) return make('expire');
    return make('envoyee', 'Envoyé');
  }

  // Facture
  if (doc.status === 'payee') return make('payee');
  if (doc.status === 'annulee') return make('annulee');
  const balance = balanceCents(doc, ctx.totalTTCCents, ctx.creditedCents ?? 0);
  if (balance <= 0) return make('payee');
  if (ctx.today > effectiveDueDate(doc)) return make('retard');
  if (paidCents(doc) > 0 || (ctx.creditedCents ?? 0) > 0) return make('partielle');
  return make('envoyee');
}
