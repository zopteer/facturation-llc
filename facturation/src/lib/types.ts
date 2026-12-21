import type { Currency, DiscountType, Lang } from './money';

export type { Currency, DiscountType, Lang };

/** facture, devis, ou avoir (note de crédit qui annule tout ou partie d'une facture). */
export type DocumentType = 'facture' | 'devis' | 'avoir';

/**
 * Statut enregistré. Les états « en retard » et « partiellement payée »
 * ne sont pas stockés : ils sont calculés (voir lib/finance.ts).
 * - facture : brouillon → envoyee → payee | annulee
 * - devis   : brouillon → envoyee → acceptee | refusee
 * - avoir   : brouillon → envoyee (émis)
 */
export type DocumentStatus =
  | 'brouillon' | 'envoyee' | 'payee' | 'annulee' | 'acceptee' | 'refusee';

export type PaymentMethod = 'virement' | 'cheque' | 'carte' | 'especes' | 'autre';

export interface Payment {
  id: string;
  date: string;               // 'YYYY-MM-DD'
  amount_cents: number;
  method: PaymentMethod;
  note: string;
}

export interface ClientRow {
  id: string;
  company: string;
  company_id: string;          // SIRET / SIREN / EIN
  vat_number: string;          // n° de TVA intracommunautaire
  first_name: string;
  last_name: string;
  address: string;
  postal_code: string;
  city: string;
  country: string;
  email: string;
  phone: string;
  /** Devise et langue proposées par défaut pour ce client ('' = réglages). */
  default_currency: Currency | '';
  default_lang: Lang | '';
}

export interface DocumentRow {
  id: string;
  type: DocumentType;
  numero: string | null;
  client_id: string | null;
  client_snapshot: Partial<ClientRow>;
  issue_date: string;          // 'YYYY-MM-DD'
  /** Facture : date d'échéance. Devis : date de fin de validité. */
  due_date: string | null;
  due_on_receipt: boolean;
  currency: Currency;
  lang: Lang;
  /** Taux de TVA proposé pour les nouvelles lignes. */
  vat_rate: number;
  vat_na: boolean;             // TVA non applicable
  discount_type: DiscountType;
  discount_value: number;      // % ou centimes selon discount_type
  status: DocumentStatus;
  payment_cheque: boolean;
  payment_transfer: boolean;
  subject: string;             // objet (ex. « Refonte du site »)
  notes: string;               // note libre imprimée sur le PDF
  footer: string;
  template: string;            // id de modèle PDF (voir lib/templates.ts)
  quote_id: string | null;     // facture créée depuis ce devis
  invoice_id: string | null;   // avoir : facture concernée
  payments: Payment[];
  sent_at: string | null;
  paid_at: string | null;
  created_at: string;
}

export interface DocumentLineRow {
  id: string;
  document_id: string;
  label: string;
  details: string;             // description complémentaire (sous le libellé)
  unit: string;                // ex. « h », « jour », « pièce »
  quantity: number;
  unit_price_cents: number;
  vat_rate: number;            // %
  discount_percent: number;    // %
  position: number;
}

export interface CatalogItem {
  id: string;
  label: string;
  details: string;
  unit: string;
  unit_price_cents: number;
  vat_rate: number;
}

export interface SettingsRow {
  company_name: string;
  company_id: string;          // SIRET / EIN
  vat_number: string;
  address: string;
  postal_code: string;
  city: string;
  country: string;
  email: string;
  phone: string;
  website: string;
  logo: string;                // image en data URL ('' = pas de logo)
  iban: string;
  bic: string;
  payment_other: string;       // autres moyens : PayPal, Zelle, ACH…
  payment_qr: boolean;         // QR code de paiement (virement SEPA pré-rempli) sur les factures en euros
  footer_default: string;
  legal_mentions: string;      // ex. « TVA non applicable, art. 293 B du CGI »
  late_penalty_enabled: boolean;
  default_currency: Currency;
  default_lang: Lang;
  default_vat_rate: number;
  default_due_days: number;    // délai de paiement en jours
  default_quote_days: number;  // durée de validité des devis
  default_template: string;
  last_backup_at: string | null;
}
