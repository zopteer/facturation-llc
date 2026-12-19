// Tests du stockage : migration des anciennes données, numérotation,
// paiements, avoirs, devis → facture, sauvegarde / import.
import { beforeEach, describe, expect, it } from 'vitest';

class MemoryStorage {
  data = new Map<string, string>();
  quota = Infinity;
  get length() { return this.data.size; }
  key(i: number) { return [...this.data.keys()][i] ?? null; }
  getItem(k: string) { return this.data.get(k) ?? null; }
  setItem(k: string, v: string) {
    if (v.length > this.quota) throw new DOMException('quota', 'QuotaExceededError');
    this.data.set(k, String(v));
  }
  removeItem(k: string) { this.data.delete(k); }
  clear() { this.data.clear(); }
}

const storage = new MemoryStorage();
const g = globalThis as unknown as Record<string, unknown>;
g.localStorage = storage;
g.window = Object.assign(globalThis, { addEventListener() {}, removeEventListener() {} });

const db = await import('./db');
const { todayISO, addDays } = await import('./dates');

function seedV1() {
  // Données telles que la toute première version de l'appli les enregistrait.
  storage.setItem('fact_settings_v1', JSON.stringify({
    company_name: 'Ma LLC', company_id: '12-3456789', address: '1 Main St', postal_code: '10001',
    city: 'New York', country: 'USA', iban: 'FR76', bic: 'BIC', footer_default: 'Merci', late_penalty_enabled: true,
  }));
  storage.setItem('fact_clients_v1', JSON.stringify([
    { id: 'c1', company: '', company_id: '', first_name: 'Jean', last_name: 'Dupont', address: '', postal_code: '', city: 'Lyon', country: 'France', email: 'j@d.fr' },
  ]));
  storage.setItem('fact_documents_v1', JSON.stringify([
    { id: 'd1', type: 'facture', numero: '2026-001', client_id: 'c1', client_snapshot: { first_name: 'Jean', last_name: 'Dupont' },
      issue_date: '2026-01-10', due_date: '2026-02-09', due_on_receipt: false, currency: 'EUR', vat_rate: 20, vat_na: false,
      status: 'impayee', payment_cheque: false, payment_transfer: true, footer: '', template: 'moderne-noir', quote_id: null, created_at: '2026-01-10T10:00:00Z' },
  ]));
  storage.setItem('fact_lines_v1', JSON.stringify([
    { id: 'l1', document_id: 'd1', label: 'Site', quantity: 1, unit_price_cents: 100000, position: 0 },
  ]));
}

beforeEach(() => {
  storage.clear();
  storage.quota = Infinity;
});

describe('migration des anciennes données', () => {
  it('complète les documents, lignes et clients sans rien perdre', () => {
    seedV1();
    const doc = db.getDocument('d1')!;
    expect(doc.status).toBe('envoyee'); // « impayee » n'existe plus : le retard est calculé
    expect(doc.lang).toBe('fr');
    expect(doc.payments).toEqual([]);
    expect(doc.discount_value).toBe(0);
    expect(doc.template).toBe('essentiel-noir'); // ancien modèle « moderne-noir » converti
    const [line] = db.getLines('d1');
    expect(line.vat_rate).toBe(20); // la ligne prend le taux du document
    expect(line.discount_percent).toBe(0);
    expect(db.documentTotal(doc)).toBe(120000);
    expect(db.documentBalance(doc)).toBe(120000);
    const client = db.getClient('c1')!;
    expect(client.phone).toBe('');
    expect(db.clientDisplayName(client)).toBe('Jean Dupont'); // particulier : pas « Sans client »
    const s = db.getSettings();
    expect(s.company_name).toBe('Ma LLC');
    expect(s.default_currency).toBe('EUR');
    expect(s.default_due_days).toBe(30);
  });

  it('ignore les données corrompues au lieu de planter', () => {
    storage.setItem('fact_documents_v1', '{pas du json');
    expect(db.listDocuments()).toEqual([]);
    storage.setItem('fact_documents_v1', JSON.stringify([{ id: 'x', type: '???', status: '???', issue_date: 'hier', currency: 'XYZ' }]));
    const [d] = db.listDocuments();
    expect(d.type).toBe('facture');
    expect(d.status).toBe('brouillon');
    expect(d.currency).toBe('EUR');
    expect(d.issue_date).toBe(todayISO());
  });
});

describe('brouillons et numérotation', () => {
  it('crée un brouillon avec les réglages par défaut et la devise du client', () => {
    db.saveSettings({ ...db.DEFAULT_SETTINGS, default_due_days: 15, default_vat_rate: 20, default_lang: 'en' });
    const client = db.saveClient({ ...db.EMPTY_CLIENT, company: 'Acme', default_currency: 'USD' });
    const id = db.createDraft('facture', { clientId: client.id });
    const doc = db.getDocument(id)!;
    expect(doc.status).toBe('brouillon');
    expect(doc.numero).toBeNull();
    expect(doc.currency).toBe('USD');
    expect(doc.lang).toBe('en');
    expect(doc.due_date).toBe(addDays(todayISO(), 15));
    expect(doc.client_snapshot.company).toBe('Acme');
    expect(db.getLines(id)).toHaveLength(1);
    expect(db.getLines(id)[0].vat_rate).toBe(20);
  });

  it('« à réception » quand le délai par défaut est 0', () => {
    db.saveSettings({ ...db.DEFAULT_SETTINGS, default_due_days: 0 });
    const doc = db.getDocument(db.createDraft('facture'))!;
    expect(doc.due_on_receipt).toBe(true);
    expect(doc.due_date).toBeNull();
  });

  it('numérote à la finalisation, par type et par année, sans trou', () => {
    const a = db.createDraft('facture');
    const b = db.createDraft('facture');
    const q = db.createDraft('devis');
    db.updateDocument(b, { issue_date: '2025-12-31' });
    db.sendDocument(a);
    db.sendDocument(b);
    db.sendDocument(q);
    const year = todayISO().slice(0, 4);
    expect(db.getDocument(a)!.numero).toBe(`${year}-001`);
    expect(db.getDocument(b)!.numero).toBe('2025-001');
    expect(db.getDocument(q)!.numero).toBe(`${year}-001`); // suite séparée pour les devis
    const c = db.createDraft('facture');
    db.sendDocument(c);
    expect(db.getDocument(c)!.numero).toBe(`${year}-002`);
  });

  it('garde son numéro quand on corrige puis refinalise', () => {
    const id = db.createDraft('facture');
    db.sendDocument(id);
    const numero = db.getDocument(id)!.numero;
    expect(db.reopenDocument(id)).toBe(true);
    expect(db.canDelete(db.getDocument(id)!)).toBe(false); // numéroté : on ne supprime plus
    db.sendDocument(id);
    expect(db.getDocument(id)!.numero).toBe(numero);
  });

  it('ne supprime qu’un brouillon jamais numéroté', () => {
    const id = db.createDraft('facture');
    expect(db.canDelete(db.getDocument(id)!)).toBe(true);
    db.deleteDocument(id);
    expect(db.getDocument(id)).toBeNull();
    expect(db.getLines(id)).toEqual([]);
  });
});

describe('lignes', () => {
  it('ajoute, déplace et supprime des lignes', () => {
    const id = db.createDraft('facture');
    const [first] = db.getLines(id);
    db.updateLine(first.id, { label: 'A' });
    const second = db.addLine(id, { label: 'B' });
    db.addLine(id, { label: 'C' });
    expect(db.getLines(id).map((l) => l.label)).toEqual(['A', 'B', 'C']);
    db.moveLine(second.id, -1);
    expect(db.getLines(id).map((l) => l.label)).toEqual(['B', 'A', 'C']);
    db.deleteLine(first.id);
    expect(db.getLines(id).map((l) => l.label)).toEqual(['B', 'C']);
    db.setAllLinesVat(id, 5.5);
    expect(db.getLines(id).every((l) => l.vat_rate === 5.5)).toBe(true);
  });
});

function invoice(totalCents: number) {
  const id = db.createDraft('facture');
  const [line] = db.getLines(id);
  db.updateLine(line.id, { label: 'Prestation', unit_price_cents: totalCents, vat_rate: 0 });
  db.sendDocument(id);
  return id;
}

describe('paiements', () => {
  it('acompte puis solde : partiel → payée', () => {
    const id = invoice(100000);
    db.addPayment(id, { date: '2026-03-01', amount_cents: 30000, method: 'virement', note: 'Acompte' });
    let doc = db.getDocument(id)!;
    expect(doc.status).toBe('envoyee');
    expect(db.documentBalance(doc)).toBe(70000);
    expect(db.reopenDocument(id)).toBe(false); // déjà un paiement : plus modifiable
    db.markPaid(id, '2026-03-15');
    doc = db.getDocument(id)!;
    expect(doc.status).toBe('payee');
    expect(doc.paid_at).toBe('2026-03-15');
    expect(doc.payments.map((p) => p.amount_cents)).toEqual([30000, 70000]);
    expect(db.documentBalance(doc)).toBe(0);
  });

  it('retirer un paiement rouvre la facture', () => {
    const id = invoice(5000);
    db.markPaid(id, '2026-04-01');
    const p = db.getDocument(id)!.payments[0];
    db.removePayment(id, p.id);
    const doc = db.getDocument(id)!;
    expect(doc.status).toBe('envoyee');
    expect(doc.paid_at).toBeNull();
    expect(db.documentBalance(doc)).toBe(5000);
  });

  it('refuse un paiement sur un brouillon', () => {
    const id = db.createDraft('facture');
    db.addPayment(id, { date: '2026-01-01', amount_cents: 100, method: 'virement', note: '' });
    expect(db.getDocument(id)!.payments).toEqual([]);
  });
});

describe('avoirs', () => {
  it('un avoir total sur une facture impayée l’annule', () => {
    const id = invoice(20000);
    const credit = db.createCreditNote(id);
    const note = db.getDocument(credit)!;
    expect(note.type).toBe('avoir');
    expect(note.invoice_id).toBe(id);
    expect(db.getLines(credit)[0].unit_price_cents).toBe(20000);
    db.sendDocument(credit);
    expect(db.getDocument(id)!.status).toBe('annulee');
    expect(db.creditedCents(id)).toBe(20000);
  });

  it('un avoir partiel réduit le reste à payer', () => {
    const id = invoice(20000);
    const credit = db.createCreditNote(id);
    db.updateLine(db.getLines(credit)[0].id, { unit_price_cents: 5000 });
    db.sendDocument(credit);
    const doc = db.getDocument(id)!;
    expect(doc.status).toBe('envoyee');
    expect(db.documentBalance(doc)).toBe(15000);
    db.markPaid(id, '2026-05-01');
    expect(db.getDocument(id)!.payments[0].amount_cents).toBe(15000);
    expect(db.getDocument(id)!.status).toBe('payee');
  });
});

describe('corrections après finalisation', () => {
  it('rouvrir un avoir remet la facture qu’il avait annulée à « envoyée »', () => {
    const id = invoice(20000);
    const credit = db.createCreditNote(id);
    db.sendDocument(credit);
    expect(db.getDocument(id)!.status).toBe('annulee');
    expect(db.reopenDocument(credit)).toBe(true);
    const doc = db.getDocument(id)!;
    expect(doc.status).toBe('envoyee');
    expect(db.documentBalance(doc)).toBe(20000);
    db.sendDocument(credit); // refinalisé : la facture est de nouveau annulée
    expect(db.getDocument(id)!.status).toBe('annulee');
  });

  it('rouvrir un avoir qui soldait une facture partiellement payée la rouvre', () => {
    const id = invoice(20000);
    db.addPayment(id, { date: '2026-03-01', amount_cents: 15000, method: 'virement', note: '' });
    const credit = db.createCreditNote(id);
    db.updateLine(db.getLines(credit)[0].id, { unit_price_cents: 5000 });
    db.sendDocument(credit);
    expect(db.getDocument(id)!.status).toBe('payee');
    db.reopenDocument(credit);
    const doc = db.getDocument(id)!;
    expect(doc.status).toBe('envoyee');
    expect(doc.paid_at).toBeNull();
    expect(db.documentBalance(doc)).toBe(5000);
  });

  it('une facture payée ne se déverrouille pas (même sans détail de paiement)', () => {
    seedV1();
    db.updateDocument('d1', { status: 'payee', paid_at: '2026-02-01' }); // ancienne facture payée
    expect(db.reopenDocument('d1')).toBe(false);
    expect(db.getDocument('d1')!.status).toBe('payee');
  });
});

describe('devis', () => {
  it('devis accepté → facture avec les mêmes lignes', () => {
    const q = db.createDraft('devis');
    const [line] = db.getLines(q);
    db.updateLine(line.id, { label: 'Audit', quantity: 2, unit_price_cents: 45000, unit: 'jour' });
    db.updateDocument(q, { subject: 'Audit SEO' });
    db.sendDocument(q);
    const inv = db.convertQuote(q);
    expect(db.getDocument(q)!.status).toBe('acceptee');
    const doc = db.getDocument(inv)!;
    expect(doc.type).toBe('facture');
    expect(doc.status).toBe('brouillon');
    expect(doc.quote_id).toBe(q);
    expect(doc.subject).toBe('Audit SEO');
    expect(db.getLines(inv).map((l) => [l.label, l.quantity, l.unit_price_cents, l.unit])).toEqual([['Audit', 2, 45000, 'jour']]);
    expect(db.relatedDocuments(doc).map((d) => d.id)).toEqual([q]);
  });

  it('dupliquer repart d’un brouillon sans numéro ni paiement', () => {
    const id = invoice(1000);
    db.markPaid(id);
    const copy = db.getDocument(db.duplicateDocument(id))!;
    expect(copy.numero).toBeNull();
    expect(copy.status).toBe('brouillon');
    expect(copy.payments).toEqual([]);
    expect(copy.issue_date).toBe(todayISO());
  });
});

describe('clients et catalogue', () => {
  it('modifier un client met à jour ses brouillons, pas les documents émis', () => {
    const c = db.saveClient({ ...db.EMPTY_CLIENT, company: 'Ancien nom' });
    const draft = db.createDraft('facture', { clientId: c.id });
    const sent = db.createDraft('facture', { clientId: c.id });
    db.sendDocument(sent);
    db.saveClient({ ...db.EMPTY_CLIENT, company: 'Nouveau nom' }, c.id);
    expect(db.getDocument(draft)!.client_snapshot.company).toBe('Nouveau nom');
    expect(db.getDocument(sent)!.client_snapshot.company).toBe('Ancien nom');
  });

  it('catalogue trié par désignation', () => {
    db.saveCatalogItem({ label: 'Zèbre', details: '', unit: '', unit_price_cents: 1, vat_rate: 0 });
    const item = db.saveCatalogItem({ label: 'Audit', details: '', unit: 'jour', unit_price_cents: 45000, vat_rate: 20 });
    expect(db.listCatalog().map((i) => i.label)).toEqual(['Audit', 'Zèbre']);
    db.saveCatalogItem({ ...item, unit_price_cents: 50000 }, item.id);
    expect(db.listCatalog()[0].unit_price_cents).toBe(50000);
    db.deleteCatalogItem(item.id);
    expect(db.listCatalog().map((i) => i.label)).toEqual(['Zèbre']);
  });
});

describe('sauvegarde', () => {
  it('export puis import redonne exactement les mêmes données', () => {
    seedV1();
    db.saveCatalogItem({ label: 'Audit', details: '', unit: 'jour', unit_price_cents: 45000, vat_rate: 20 });
    db.addPayment('d1', { date: '2026-02-01', amount_cents: 20000, method: 'cheque', note: '' });
    const json = db.exportData();
    expect(JSON.parse(json).app).toBe('facturation-wail');
    const before = { docs: db.listDocuments(), lines: db.getLines('d1'), clients: db.listClients(), catalog: db.listCatalog() };
    storage.clear();
    expect(db.importData(json)).toEqual({ documents: 1, clients: 1 });
    expect(db.listDocuments()).toEqual(before.docs);
    expect(db.getLines('d1')).toEqual(before.lines);
    expect(db.listClients()).toEqual(before.clients);
    expect(db.listCatalog()).toEqual(before.catalog);
  });

  it('un fichier invalide ne modifie rien', () => {
    seedV1();
    expect(() => db.importData('pas du json')).toThrow();
    expect(() => db.importData(JSON.stringify({ documents: 'oups' }))).toThrow();
    expect(() => db.importData(JSON.stringify({ hello: 1 }))).toThrow();
    expect(db.listDocuments()).toHaveLength(1);
  });

  it('stockage plein : erreur claire au lieu d’un échec silencieux', () => {
    storage.quota = 10;
    expect(() => db.saveSettings({ ...db.DEFAULT_SETTINGS, company_name: 'X' })).toThrow(db.StorageFullError);
  });
});
