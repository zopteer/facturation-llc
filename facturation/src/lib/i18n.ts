// Libellés imprimés sur les PDF, en français et en anglais.
// (L'interface de l'appli reste en français.)
import type { DocumentType, Lang, PaymentMethod } from './types';

export interface PdfLabels {
  docTitle: Record<DocumentType, string>;
  numberPrefix: string;        // « Nº » / « No. »
  colon: string;               // « : » en français, «: » en anglais
  draftOf: string;             // « Brouillon du » / « Draft of »
  issueDate: string;
  dueDate: string;
  validUntil: string;
  onReceipt: string;
  from: string;
  billTo: string;
  quoteFor: string;
  subject: string;
  description: string;
  qty: string;
  unitPrice: string;
  vat: string;
  discount: string;
  amount: string;
  /** En-têtes quand il n'y a pas de TVA du tout. */
  unitPriceNoVat: string;
  amountNoVat: string;
  subtotal: string;
  globalDiscount: string;
  totalHT: string;
  vatRate: (rate: string) => string;
  totalTTC: string;
  total: string;
  alreadyPaid: string;
  credited: string;
  balanceDue: string;
  paymentInfo: string;
  terms: string;
  notes: string;
  iban: string;
  bic: string;
  cheque: string;
  payOnReceipt: string;
  payBefore: (date: string) => string;
  payToAgree: string;
  quoteValidity: (date: string) => string;
  vatNotApplicable: string;
  latePenalty: string;
  qrCaption: string;
  creditFor: (ref: string) => string;
  fromQuote: (ref: string) => string;
  page: (n: number, total: number) => string;
  vatNumber: string;
  paymentMethod: Record<PaymentMethod, string>;
  /* Encadré « montant à payer » des modèles modernes. */
  docNumber: Record<DocumentType, string>;   // « Nº de facture » / « Invoice number »
  draft: string;                              // « Brouillon » / « Draft »
  amountDue: string;
  quoteTotal: string;
  creditTotal: string;
  paidTotal: string;
  dueBy: (date: string) => string;
  dueOnReceipt: string;
  validUntilLong: (date: string) => string;
  paidOn: (date: string) => string;
  badgePaid: string;
  badgeVoid: string;
}

const FR: PdfLabels = {
  docTitle: { facture: 'Facture', devis: 'Devis', avoir: 'Avoir' },
  numberPrefix: 'Nº',
  colon: '\u00A0: ',
  draftOf: 'Brouillon du',
  issueDate: 'Date d’émission',
  dueDate: 'Échéance',
  validUntil: 'Valable jusqu’au',
  onReceipt: 'À réception',
  from: 'Émetteur',
  billTo: 'Facturé à',
  quoteFor: 'Destinataire',
  subject: 'Objet',
  description: 'Description',
  qty: 'Qté',
  unitPrice: 'Prix unit. HT',
  vat: 'TVA',
  discount: 'Remise',
  amount: 'Total HT',
  unitPriceNoVat: 'Prix unit.',
  amountNoVat: 'Montant',
  subtotal: 'Sous-total HT',
  globalDiscount: 'Remise',
  totalHT: 'Total HT',
  vatRate: (rate) => `TVA ${rate}`,
  totalTTC: 'Total TTC',
  total: 'Total',
  alreadyPaid: 'Déjà réglé',
  credited: 'Avoir',
  balanceDue: 'Reste à payer',
  paymentInfo: 'Informations de paiement',
  terms: 'Conditions',
  notes: 'Notes',
  iban: 'IBAN',
  bic: 'BIC',
  cheque: 'Chèque accepté',
  payOnReceipt: 'Paiement à réception de facture',
  payBefore: (date) => `Paiement avant le ${date}`,
  payToAgree: 'Paiement à 30 jours',
  quoteValidity: (date) => `Devis valable jusqu’au ${date}`,
  vatNotApplicable: 'TVA non applicable',
  latePenalty: 'En cas de retard de paiement : pénalités au taux de 3 fois le taux d’intérêt légal et indemnité forfaitaire de 40 € pour frais de recouvrement.',
  qrCaption: 'Scannez ce code avec votre appli bancaire : le virement se remplit tout seul.',
  creditFor: (ref) => `Avoir sur la facture ${ref}`,
  fromQuote: (ref) => `Selon devis ${ref}`,
  page: (n, total) => `Page ${n} / ${total}`,
  vatNumber: 'TVA',
  paymentMethod: { virement: 'Virement', cheque: 'Chèque', carte: 'Carte', especes: 'Espèces', autre: 'Autre' },
  docNumber: { facture: 'Nº de facture', devis: 'Nº de devis', avoir: 'Nº d’avoir' },
  draft: 'Brouillon',
  amountDue: 'Montant dû',
  quoteTotal: 'Total du devis',
  creditTotal: 'Montant de l’avoir',
  paidTotal: 'Montant réglé',
  dueBy: (date) => `à régler avant le ${date}`,
  dueOnReceipt: 'à régler à réception',
  validUntilLong: (date) => `valable jusqu’au ${date}`,
  paidOn: (date) => `réglée le ${date}`,
  badgePaid: 'Payée',
  badgeVoid: 'Annulée',
};

const EN: PdfLabels = {
  docTitle: { facture: 'Invoice', devis: 'Quote', avoir: 'Credit note' },
  numberPrefix: 'No.',
  colon: ': ',
  draftOf: 'Draft of',
  issueDate: 'Issue date',
  dueDate: 'Due date',
  validUntil: 'Valid until',
  onReceipt: 'On receipt',
  from: 'From',
  billTo: 'Bill to',
  quoteFor: 'Prepared for',
  subject: 'Subject',
  description: 'Description',
  qty: 'Qty',
  unitPrice: 'Unit price',
  vat: 'VAT',
  discount: 'Disc.',
  amount: 'Amount',
  unitPriceNoVat: 'Unit price',
  amountNoVat: 'Amount',
  subtotal: 'Subtotal',
  globalDiscount: 'Discount',
  totalHT: 'Total excl. VAT',
  vatRate: (rate) => `VAT ${rate}`,
  totalTTC: 'Total',
  total: 'Total',
  alreadyPaid: 'Amount paid',
  credited: 'Credit note',
  balanceDue: 'Balance due',
  paymentInfo: 'Payment information',
  terms: 'Terms',
  notes: 'Notes',
  iban: 'IBAN',
  bic: 'BIC / SWIFT',
  cheque: 'Checks accepted',
  payOnReceipt: 'Payment due upon receipt',
  payBefore: (date) => `Payment due by ${date}`,
  payToAgree: 'Payment due within 30 days',
  quoteValidity: (date) => `This quote is valid until ${date}`,
  vatNotApplicable: 'VAT not applicable',
  latePenalty: 'Late payments may be subject to interest charges and collection fees.',
  qrCaption: 'Scan this code with your banking app: the transfer fills in automatically.',
  creditFor: (ref) => `Credit note for invoice ${ref}`,
  fromQuote: (ref) => `As per quote ${ref}`,
  page: (n, total) => `Page ${n} of ${total}`,
  vatNumber: 'VAT',
  paymentMethod: { virement: 'Bank transfer', cheque: 'Check', carte: 'Card', especes: 'Cash', autre: 'Other' },
  docNumber: { facture: 'Invoice number', devis: 'Quote number', avoir: 'Credit note number' },
  draft: 'Draft',
  amountDue: 'Amount due',
  quoteTotal: 'Quote total',
  creditTotal: 'Credit amount',
  paidTotal: 'Amount paid',
  dueBy: (date) => `due ${date}`,
  dueOnReceipt: 'due on receipt',
  validUntilLong: (date) => `valid until ${date}`,
  paidOn: (date) => `paid on ${date}`,
  badgePaid: 'Paid',
  badgeVoid: 'Void',
};

export function pdfLabels(lang: Lang): PdfLabels {
  return lang === 'en' ? EN : FR;
}
