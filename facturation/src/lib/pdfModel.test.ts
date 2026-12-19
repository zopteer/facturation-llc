import { describe, expect, it } from 'vitest';
import { buildPdfModel } from './pdfModel';
import { DEFAULT_SETTINGS } from './db';
import type { DocumentLineRow, DocumentRow } from './types';

const doc = (over: Partial<DocumentRow> = {}): DocumentRow => ({
  id: 'd', type: 'facture', numero: '2026-001', client_id: null, client_snapshot: { company: 'Globex Inc' },
  issue_date: '2026-12-19', due_date: '2027-01-18', due_on_receipt: false, currency: 'USD', lang: 'en',
  vat_rate: 0, vat_na: false, discount_type: 'percent', discount_value: 0, status: 'envoyee',
  payment_cheque: false, payment_transfer: true, subject: '', notes: '', footer: '', template: 'moderne-noir',
  quote_id: null, invoice_id: null, payments: [], sent_at: null, paid_at: null, created_at: '', ...over,
});
const line = (over: Partial<DocumentLineRow>): DocumentLineRow => ({
  id: 'l', document_id: 'd', label: 'Consulting', details: '', unit: '', quantity: 2,
  unit_price_cents: 123456, vat_rate: 0, discount_percent: 0, position: 0, ...over,
});
// Les montants utilisent des espaces insécables (jamais coupés en fin de ligne).
const labels = (m: ReturnType<typeof buildPdfModel>) => m.totals.map((t) => `${t.label}=${t.value}`.replace(/\u00A0/g, ' '));

describe('totaux du PDF', () => {
  it('sans TVA (LLC américaine) : un seul « Total », pas de « VAT 0% »', () => {
    const m = buildPdfModel(doc(), [line({})], DEFAULT_SETTINGS);
    expect(labels(m)).toEqual(['Total=$2,469.12']);
    expect(m.L.amount).toBe('Amount');
  });

  it('en français sans TVA : « Montant », « Prix unit. » et « Total »', () => {
    const m = buildPdfModel(doc({ lang: 'fr', currency: 'EUR' }), [line({})], DEFAULT_SETTINGS);
    expect(labels(m)).toEqual(['Total=2 469,12 €']);
    expect([m.L.unitPrice, m.L.amount]).toEqual(['Prix unit.', 'Montant']);
  });

  it('avec TVA : HT, TVA par taux, TTC', () => {
    const m = buildPdfModel(doc({ lang: 'fr', currency: 'EUR', vat_rate: 20 }), [line({ vat_rate: 20, unit_price_cents: 10000, quantity: 1 })], DEFAULT_SETTINGS);
    expect(labels(m)).toEqual(['Total HT=100,00 €', 'TVA 20 %=20,00 €', 'Total TTC=120,00 €']);
    expect(m.L.amount).toBe('Total HT');
  });

  it('acompte : déjà réglé puis reste à payer', () => {
    const m = buildPdfModel(doc({ payments: [{ id: 'p', date: '2026-12-20', amount_cents: 46912, method: 'virement', note: '' }] }), [line({})], DEFAULT_SETTINGS);
    expect(labels(m)).toEqual(['Total=$2,469.12', 'Amount paid=-$469.12', 'Balance due=$2,000.00']);
  });
});
