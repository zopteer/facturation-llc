// Facture d'exemple : aperçu des réglages et vignettes des modèles.
import { addDays } from './dates';
import type { DocumentLineRow, DocumentRow, Lang, SettingsRow } from './types';

export function sampleDocument(settings: SettingsRow, template: string, lang: Lang, issue: string): {
  doc: DocumentRow; lines: DocumentLineRow[];
} {
  const doc: DocumentRow = {
    id: 'exemple', type: 'facture', numero: `${issue.slice(0, 4)}-001`, client_id: null,
    client_snapshot: lang === 'en'
      ? { company: 'Acme Corp', first_name: 'Jane', last_name: 'Doe', address: '500 Market Street', postal_code: 'CA 94105', city: 'San Francisco', country: 'USA', email: 'jane@acme.example' }
      : { company: 'Client Exemple SARL', first_name: 'Marie', last_name: 'Durand', address: '12 rue des Lilas', postal_code: '75011', city: 'Paris', country: 'France', email: 'marie@exemple.fr' },
    issue_date: issue, due_date: addDays(issue, settings.default_due_days || 30), due_on_receipt: false,
    currency: settings.default_currency, lang, vat_rate: settings.default_vat_rate, vat_na: settings.default_vat_rate === 0,
    discount_type: 'percent', discount_value: 0, status: 'envoyee', payment_cheque: false, payment_transfer: true,
    subject: lang === 'en' ? 'Website redesign' : 'Refonte du site internet', notes: '', footer: settings.footer_default,
    template, quote_id: null, invoice_id: null, payments: [], sent_at: null, paid_at: null, created_at: `${issue}T09:00:00Z`,
  };
  const line = (i: number, label: string, details: string, unit: string, quantity: number, price: number): DocumentLineRow => ({
    id: `l${i}`, document_id: doc.id, label, details, unit, quantity, unit_price_cents: price,
    vat_rate: settings.default_vat_rate, discount_percent: 0, position: i,
  });
  const lines = lang === 'en'
    ? [line(0, 'Design mockups', 'Home page and 4 inner pages', 'days', 3, 45000), line(1, 'Development', '', 'h', 12.5, 8000), line(2, 'Hosting', '', 'months', 12, 1500)]
    : [line(0, 'Maquettes graphiques', 'Accueil et 4 pages intérieures', 'jours', 3, 45000), line(1, 'Développement', '', 'h', 12.5, 8000), line(2, 'Hébergement', '', 'mois', 12, 1500)];
  return { doc, lines };
}
