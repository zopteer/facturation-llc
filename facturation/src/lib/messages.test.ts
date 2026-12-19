import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from './db';
import { mailtoUrl, reminderEmail, sendEmail } from './messages';
import type { DocumentRow } from './types';

const doc = (over: Partial<DocumentRow> = {}): DocumentRow => ({
  id: 'd', type: 'facture', numero: '2026-007', client_id: null,
  client_snapshot: { company: 'Acme', first_name: 'Marie', last_name: 'Durand', email: 'marie.durand@acme.fr' },
  issue_date: '2026-11-02', due_date: '2026-12-02', due_on_receipt: false, currency: 'EUR', lang: 'fr',
  vat_rate: 0, vat_na: false, discount_type: 'percent', discount_value: 0, status: 'envoyee',
  payment_cheque: false, payment_transfer: true, subject: '', notes: '', footer: '', template: 'moderne-noir',
  quote_id: null, invoice_id: null, payments: [], sent_at: null, paid_at: null, created_at: '', ...over,
});
const settings = { ...DEFAULT_SETTINGS, company_name: 'Wail Consulting LLC', iban: 'FR76 3000' };
const plain = (s: string) => s.replace(/\u00A0/g, ' ');

describe('e-mails', () => {
  it('envoi en français', () => {
    const e = sendEmail(doc(), 125000, settings);
    expect(e.subject).toBe('Facture 2026-007 — Wail Consulting LLC');
    expect(plain(e.body)).toContain('Bonjour Marie Durand,');
    expect(plain(e.body)).toContain('ci-joint la facture 2026-007 d’un montant de 1 250,00 €, à régler avant le 02/12/2026.');
  });

  it('envoi en anglais, en dollars', () => {
    const e = sendEmail(doc({ lang: 'en', currency: 'USD' }), 125000, settings);
    expect(e.subject).toBe('Invoice 2026-007 — Wail Consulting LLC');
    expect(e.body).toContain('attached invoice 2026-007 for $1,250.00, due by Dec 2, 2026.');
  });

  it('relance d’une facture « à réception » : vraie date, jamais « — »', () => {
    const e = reminderEmail(doc({ due_on_receipt: true, due_date: null }), 50000, settings, 47);
    expect(e.body).toContain('arrivée à échéance le 02/11/2026');
    expect(e.body).not.toContain('—,');
    const en = reminderEmail(doc({ lang: 'en', due_on_receipt: true, due_date: null }), 50000, settings, 47);
    expect(en.body).toContain('which was due on Nov 2, 2026');
  });

  it('lien mailto : adresse lisible, objet et texte encodés', () => {
    const url = mailtoUrl(sendEmail(doc(), 1000, settings));
    expect(url.startsWith('mailto:marie.durand@acme.fr?subject=')).toBe(true);
    expect(decodeURIComponent(url.split('body=')[1])).toContain('Bonjour Marie Durand,');
  });
});
