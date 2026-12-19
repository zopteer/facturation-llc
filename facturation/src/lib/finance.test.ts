import { describe, expect, it } from 'vitest';
import { addDays, daysBetween, formatDate } from './dates';
import { balanceCents, displayStatus, effectiveDueDate, isPrintableLine } from './finance';
import type { DocumentRow } from './types';

const base: DocumentRow = {
  id: 'd', type: 'facture', numero: '2026-001', client_id: null, client_snapshot: {},
  issue_date: '2026-01-10', due_date: '2026-02-09', due_on_receipt: false, currency: 'EUR', lang: 'fr',
  vat_rate: 20, vat_na: false, discount_type: 'percent', discount_value: 0, status: 'envoyee',
  payment_cheque: false, payment_transfer: true, subject: '', notes: '', footer: '', template: 'moderne-noir',
  quote_id: null, invoice_id: null, payments: [], sent_at: null, paid_at: null, created_at: '',
};

describe('dates', () => {
  it('ajoute des jours et compte les écarts', () => {
    expect(addDays('2026-01-31', 1)).toBe('2026-02-01');
    expect(addDays('2026-12-19', 30)).toBe('2027-01-18');
    expect(daysBetween('2026-01-01', '2026-01-31')).toBe(30);
  });
  it('formate en français et en anglais', () => {
    expect(formatDate('2026-12-19')).toBe('19/12/2026');
    expect(formatDate('2026-12-19', 'en')).toBe('Dec 19, 2026');
    expect(formatDate(null)).toBe('—');
  });
});

describe('statut affiché', () => {
  it('envoyée puis en retard après l’échéance', () => {
    expect(displayStatus(base, { totalTTCCents: 1000, today: '2026-02-09' }).key).toBe('envoyee');
    expect(displayStatus(base, { totalTTCCents: 1000, today: '2026-02-10' }).key).toBe('retard');
  });
  it('paiement partiel', () => {
    const d = { ...base, payments: [{ id: 'p', date: '2026-01-15', amount_cents: 400, method: 'virement' as const, note: '' }] };
    expect(displayStatus(d, { totalTTCCents: 1000, today: '2026-01-20' }).key).toBe('partielle');
    expect(balanceCents(d, 1000)).toBe(600);
    expect(balanceCents(d, 1000, 600)).toBe(0);
  });
  it('sans échéance : 30 jours par défaut, ou à réception', () => {
    expect(effectiveDueDate({ ...base, due_date: null })).toBe('2026-02-09');
    expect(effectiveDueDate({ ...base, due_date: null, due_on_receipt: true })).toBe('2026-01-10');
  });
  it('devis expiré ou facturé', () => {
    const q = { ...base, type: 'devis' as const };
    expect(displayStatus(q, { totalTTCCents: 1000, today: '2026-03-01' }).key).toBe('expire');
    expect(displayStatus(q, { totalTTCCents: 1000, today: '2026-03-01', invoiced: true }).key).toBe('facture');
  });
});

describe('lignes imprimables', () => {
  it('ignore les lignes vides', () => {
    expect(isPrintableLine({ label: '', details: '', unit_price_cents: 0 })).toBe(false);
    expect(isPrintableLine({ label: '  ', details: '', unit_price_cents: 0 })).toBe(false);
    expect(isPrintableLine({ label: 'Conseil', details: '', unit_price_cents: 0 })).toBe(true);
    expect(isPrintableLine({ label: '', details: '', unit_price_cents: 500 })).toBe(true);
  });
});
