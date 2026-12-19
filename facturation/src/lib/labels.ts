// Libellés de l'interface (en français).
import type { DisplayStatusKey } from './finance';
import { formatDate } from './dates';
import type { DocumentType, PaymentMethod } from './types';

export const TYPE_LABELS: Record<DocumentType, string> = {
  facture: 'Facture',
  devis: 'Devis',
  avoir: 'Avoir',
};

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  virement: 'Virement',
  cheque: 'Chèque',
  carte: 'Carte',
  especes: 'Espèces',
  autre: 'Autre',
};

/** Classe CSS de la puce de statut. */
export function stampClass(key: DisplayStatusKey): string {
  return `stamp stamp-${key}`;
}

export function formatDateFr(iso: string | null | undefined): string {
  return formatDate(iso, 'fr');
}

export function documentName(d: { type: DocumentType; numero: string | null; issue_date: string }): string {
  const label = TYPE_LABELS[d.type] ?? 'Document';
  return d.numero ? `${label} ${d.numero}` : `${label} (brouillon du ${formatDateFr(d.issue_date)})`;
}
