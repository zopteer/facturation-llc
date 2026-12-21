// Stockage local (navigateur).
// Toutes les données vivent dans le localStorage de l'appareil.
// Les anciennes données (version 1) sont complétées automatiquement à la
// lecture : aucune facture existante n'est perdue.
import type {
  CatalogItem, ClientRow, DocumentLineRow, DocumentRow, DocumentStatus,
  DocumentType, Payment, SettingsRow,
} from './types';
import { CURRENCIES } from './money';
import { addDays, isValidISODate, todayISO } from './dates';
import { balanceCents, docTotals, paidCents } from './finance';
import { nextDocumentNumber } from './numbering';
import { DEFAULT_TEMPLATE, normalizeTemplateId } from './templates';

const KEY = {
  settings: 'fact_settings_v1',
  clients: 'fact_clients_v1',
  documents: 'fact_documents_v1',
  lines: 'fact_lines_v1',
  catalog: 'fact_catalog_v1',
};

/* ---------------------------------------------------------------- */
/* Accès bas niveau                                                  */
/* ---------------------------------------------------------------- */

export class StorageFullError extends Error {
  constructor() {
    super('Le stockage du navigateur est plein (logo trop lourd ?). Téléchargez une sauvegarde puis allégez vos données.');
  }
}

function read<T>(key: string, fallback: T): T {
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function write(key: string, value: unknown): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    throw new StorageFullError();
  }
  notifyChange();
}

// Petit bus d'événements : les écrans se rafraîchissent quand les données
// changent (y compris depuis un autre onglet).
type Listener = () => void;
const listeners = new Set<Listener>();
let version = 0;
function notifyChange() { version++; listeners.forEach((fn) => fn()); }
/** Change à chaque modification des données (sert à rafraîchir l'affichage). */
export function dataVersion(): number { return version; }
export function onDataChange(fn: Listener): () => void {
  listeners.add(fn);
  const storage = (e: StorageEvent) => { if (e.key?.startsWith('fact_')) { version++; fn(); } };
  if (typeof window !== 'undefined') window.addEventListener('storage', storage);
  return () => {
    listeners.delete(fn);
    if (typeof window !== 'undefined') window.removeEventListener('storage', storage);
  };
}

function uid(): string {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID();
  return 'id-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
}

const str = (v: unknown, fallback = '') => (typeof v === 'string' ? v : v == null ? fallback : String(v));
const num = (v: unknown, fallback = 0) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
};

/* ---------------------------------------------------------------- */
/* Réglages                                                          */
/* ---------------------------------------------------------------- */

export const DEFAULT_SETTINGS: SettingsRow = {
  company_name: '', company_id: '', vat_number: '', address: '', postal_code: '', city: '',
  country: '', email: '', phone: '', website: '', logo: '',
  iban: '', bic: '', payment_other: '', payment_qr: true,
  footer_default: '', legal_mentions: '', late_penalty_enabled: false,
  default_currency: 'EUR', default_lang: 'fr', default_vat_rate: 0,
  default_due_days: 30, default_quote_days: 30, default_template: DEFAULT_TEMPLATE,
  last_backup_at: null,
};

function normalizeSettings(raw: Partial<SettingsRow> | null | undefined): SettingsRow {
  const s = { ...DEFAULT_SETTINGS, ...(raw ?? {}) } as SettingsRow;
  if (!CURRENCIES.includes(s.default_currency)) s.default_currency = 'EUR';
  if (s.default_lang !== 'en') s.default_lang = 'fr';
  s.payment_qr = s.payment_qr !== false; // activé par défaut, y compris pour les anciennes données
  s.default_template = normalizeTemplateId(s.default_template);
  s.default_vat_rate = num(s.default_vat_rate);
  s.default_due_days = Math.max(0, Math.round(num(s.default_due_days, 30)));
  s.default_quote_days = Math.max(0, Math.round(num(s.default_quote_days, 30)));
  return s;
}

export function getSettings(): SettingsRow {
  return normalizeSettings(read<Partial<SettingsRow>>(KEY.settings, {}));
}

export function saveSettings(settings: SettingsRow): void {
  write(KEY.settings, normalizeSettings(settings));
}

/* ---------------------------------------------------------------- */
/* Clients                                                           */
/* ---------------------------------------------------------------- */

export const EMPTY_CLIENT: Omit<ClientRow, 'id'> = {
  company: '', company_id: '', vat_number: '', first_name: '', last_name: '', address: '',
  postal_code: '', city: '', country: '', email: '', phone: '',
  default_currency: '', default_lang: '',
};

function normalizeClient(raw: Partial<ClientRow>): ClientRow {
  const c = { ...EMPTY_CLIENT, ...raw, id: str(raw.id) || uid() } as ClientRow;
  if (c.default_currency && !CURRENCIES.includes(c.default_currency)) c.default_currency = '';
  if (c.default_lang && c.default_lang !== 'fr' && c.default_lang !== 'en') c.default_lang = '';
  return c;
}

export function clientDisplayName(c: Partial<ClientRow> | null | undefined): string {
  if (!c) return '';
  return c.company?.trim() || [c.first_name, c.last_name].filter((s) => s?.trim()).join(' ');
}

function allClients(): ClientRow[] {
  return read<Partial<ClientRow>[]>(KEY.clients, []).map(normalizeClient);
}

export function listClients(): ClientRow[] {
  return allClients().sort((a, b) =>
    (clientDisplayName(a) || '').localeCompare(clientDisplayName(b) || '', 'fr'));
}

export function getClient(id: string | null | undefined): ClientRow | null {
  if (!id) return null;
  return allClients().find((c) => c.id === id) ?? null;
}

export function saveClient(data: Omit<ClientRow, 'id'>, id?: string | null): ClientRow {
  const all = allClients();
  if (id) {
    const updated = normalizeClient({ ...data, id });
    const idx = all.findIndex((c) => c.id === id);
    if (idx >= 0) all[idx] = updated; else all.push(updated);
    write(KEY.clients, all);
    // Les brouillons de ce client prennent les nouvelles coordonnées.
    const docs = allDocuments();
    let touched = false;
    docs.forEach((d) => {
      if (d.client_id === id && d.status === 'brouillon') {
        d.client_snapshot = clientSnapshot(updated);
        touched = true;
      }
    });
    if (touched) write(KEY.documents, docs);
    return updated;
  }
  const created = normalizeClient({ ...data, id: uid() });
  all.push(created);
  write(KEY.clients, all);
  return created;
}

export function deleteClient(id: string): void {
  write(KEY.clients, allClients().filter((c) => c.id !== id));
}

export function clientSnapshot(c: ClientRow): Partial<ClientRow> {
  const { default_currency: _c, default_lang: _l, ...rest } = c;
  return rest;
}

/* ---------------------------------------------------------------- */
/* Catalogue de prestations                                          */
/* ---------------------------------------------------------------- */

function normalizeCatalogItem(raw: Partial<CatalogItem>): CatalogItem {
  return {
    id: str(raw.id) || uid(),
    label: str(raw.label),
    details: str(raw.details),
    unit: str(raw.unit),
    unit_price_cents: Math.round(num(raw.unit_price_cents)),
    vat_rate: num(raw.vat_rate),
  };
}

export function listCatalog(): CatalogItem[] {
  return read<Partial<CatalogItem>[]>(KEY.catalog, [])
    .map(normalizeCatalogItem)
    .sort((a, b) => a.label.localeCompare(b.label, 'fr'));
}

export function saveCatalogItem(data: Omit<CatalogItem, 'id'>, id?: string | null): CatalogItem {
  const all = read<Partial<CatalogItem>[]>(KEY.catalog, []).map(normalizeCatalogItem);
  const item = normalizeCatalogItem({ ...data, id: id || uid() });
  const idx = all.findIndex((c) => c.id === item.id);
  if (idx >= 0) all[idx] = item; else all.push(item);
  write(KEY.catalog, all);
  return item;
}

export function deleteCatalogItem(id: string): void {
  write(KEY.catalog, listCatalog().filter((c) => c.id !== id));
}

/* ---------------------------------------------------------------- */
/* Documents + lignes                                                */
/* ---------------------------------------------------------------- */

const STATUSES: DocumentStatus[] = ['brouillon', 'envoyee', 'payee', 'annulee', 'acceptee', 'refusee'];

/** Complète un document (y compris d'anciennes versions) avec des valeurs sûres. */
function normalizeDocument(raw: Omit<Partial<DocumentRow>, 'status'> & { status?: string }): DocumentRow {
  const type: DocumentType = raw.type === 'devis' || raw.type === 'avoir' ? raw.type : 'facture';
  // Ancien statut « impayee » : la notion de retard est désormais calculée.
  const status = (raw.status === 'impayee' ? 'envoyee' : raw.status) as DocumentStatus;
  const issue = isValidISODate(raw.issue_date) ? raw.issue_date : todayISO();
  return {
    id: str(raw.id) || uid(),
    type,
    numero: raw.numero ? str(raw.numero) : null,
    client_id: raw.client_id ? str(raw.client_id) : null,
    client_snapshot: raw.client_snapshot && typeof raw.client_snapshot === 'object' ? raw.client_snapshot : {},
    issue_date: issue,
    due_date: isValidISODate(raw.due_date) ? raw.due_date : null,
    due_on_receipt: !!raw.due_on_receipt,
    currency: CURRENCIES.includes(raw.currency as never) ? (raw.currency as DocumentRow['currency']) : 'EUR',
    lang: raw.lang === 'en' ? 'en' : 'fr',
    vat_rate: num(raw.vat_rate),
    vat_na: !!raw.vat_na,
    discount_type: raw.discount_type === 'amount' ? 'amount' : 'percent',
    discount_value: Math.max(0, num(raw.discount_value)),
    status: STATUSES.includes(status) ? status : 'brouillon',
    payment_cheque: !!raw.payment_cheque,
    payment_transfer: raw.payment_transfer ?? true,
    subject: str(raw.subject),
    notes: str(raw.notes),
    footer: str(raw.footer),
    template: normalizeTemplateId(str(raw.template)),
    quote_id: raw.quote_id ? str(raw.quote_id) : null,
    invoice_id: raw.invoice_id ? str(raw.invoice_id) : null,
    payments: Array.isArray(raw.payments)
      ? raw.payments.map((p) => ({
        id: str(p.id) || uid(),
        date: isValidISODate(p.date) ? p.date : issue,
        amount_cents: Math.round(num(p.amount_cents)),
        method: (['virement', 'cheque', 'carte', 'especes', 'autre'] as const).includes(p.method) ? p.method : 'virement',
        note: str(p.note),
      }))
      : [],
    sent_at: raw.sent_at ? str(raw.sent_at) : null,
    paid_at: raw.paid_at ? str(raw.paid_at) : null,
    created_at: str(raw.created_at) || new Date().toISOString(),
  };
}

function normalizeLine(raw: Partial<DocumentLineRow>, doc?: DocumentRow): DocumentLineRow {
  return {
    id: str(raw.id) || uid(),
    document_id: str(raw.document_id),
    label: str(raw.label),
    details: str(raw.details),
    unit: str(raw.unit),
    quantity: num(raw.quantity),
    unit_price_cents: Math.round(num(raw.unit_price_cents)),
    // Anciennes lignes : elles prennent le taux du document.
    vat_rate: raw.vat_rate == null ? (doc && !doc.vat_na ? doc.vat_rate : 0) : num(raw.vat_rate),
    discount_percent: Math.min(100, Math.max(0, num(raw.discount_percent))),
    position: num(raw.position),
  };
}

function allDocuments(): DocumentRow[] {
  return read<Partial<DocumentRow>[]>(KEY.documents, []).map(normalizeDocument);
}

function allLines(): DocumentLineRow[] {
  const docs = new Map(allDocuments().map((d) => [d.id, d]));
  return read<Partial<DocumentLineRow>[]>(KEY.lines, [])
    .map((l) => normalizeLine(l, docs.get(str(l.document_id))));
}

function writeDocuments(docs: DocumentRow[]): void {
  write(KEY.documents, docs);
}

function writeLines(lines: DocumentLineRow[]): void {
  write(KEY.lines, lines);
}

export function listDocuments(): DocumentRow[] {
  return allDocuments().sort((a, b) => (a.created_at < b.created_at ? 1 : -1));
}

export function getDocument(id: string): DocumentRow | null {
  return allDocuments().find((d) => d.id === id) ?? null;
}

export function getLines(documentId: string): DocumentLineRow[] {
  return allLines()
    .filter((l) => l.document_id === documentId)
    .sort((a, b) => a.position - b.position);
}

/** Toutes les lignes groupées par document (pour les listes et stats). */
export function linesByDocument(): Map<string, DocumentLineRow[]> {
  const map = new Map<string, DocumentLineRow[]>();
  for (const l of allLines()) {
    const list = map.get(l.document_id) ?? [];
    list.push(l);
    map.set(l.document_id, list);
  }
  map.forEach((list) => list.sort((a, b) => a.position - b.position));
  return map;
}

export function createDraft(type: DocumentType, opts: { clientId?: string | null } = {}): string {
  const settings = getSettings();
  const client = getClient(opts.clientId);
  const issue = todayISO();
  const doc = normalizeDocument({
    id: uid(),
    type,
    numero: null,
    client_id: client?.id ?? null,
    client_snapshot: client ? clientSnapshot(client) : {},
    issue_date: issue,
    due_date: type === 'facture'
      ? addDays(issue, settings.default_due_days)
      : type === 'devis' ? addDays(issue, settings.default_quote_days) : null,
    due_on_receipt: type === 'facture' && settings.default_due_days === 0,
    currency: client?.default_currency || settings.default_currency,
    lang: client?.default_lang || settings.default_lang,
    vat_rate: settings.default_vat_rate,
    vat_na: false,
    status: 'brouillon',
    payment_cheque: false,
    payment_transfer: true,
    template: settings.default_template,
    created_at: new Date().toISOString(),
  });
  if (doc.due_on_receipt) doc.due_date = null;
  writeDocuments([...allDocuments(), doc]);
  writeLines([...allLines(), normalizeLine({
    id: uid(), document_id: doc.id, quantity: 1, vat_rate: doc.vat_rate, position: 0,
  })]);
  return doc.id;
}

export function updateDocument(id: string, patch: Partial<DocumentRow>): DocumentRow | null {
  const docs = allDocuments();
  const idx = docs.findIndex((d) => d.id === id);
  if (idx < 0) return null;
  docs[idx] = normalizeDocument({ ...docs[idx], ...patch });
  writeDocuments(docs);
  return docs[idx];
}

/** Un brouillon jamais numéroté peut être supprimé ; sinon on l'annule. */
export function canDelete(doc: DocumentRow): boolean {
  return doc.status === 'brouillon' && !doc.numero;
}

export function deleteDocument(id: string): void {
  const doc = getDocument(id);
  if (!doc || !canDelete(doc)) return;
  writeDocuments(allDocuments().filter((d) => d.id !== id));
  writeLines(allLines().filter((l) => l.document_id !== id));
}

export function addLine(documentId: string, data: Partial<DocumentLineRow> = {}): DocumentLineRow {
  const doc = getDocument(documentId);
  const lines = allLines();
  const own = lines.filter((l) => l.document_id === documentId);
  const position = own.length ? Math.max(...own.map((l) => l.position)) + 1 : 0;
  const line = normalizeLine({
    quantity: 1,
    vat_rate: doc && !doc.vat_na ? doc.vat_rate : 0,
    ...data,
    id: uid(),
    document_id: documentId,
    position,
  });
  writeLines([...lines, line]);
  return line;
}

export function updateLine(lineId: string, patch: Partial<DocumentLineRow>): void {
  const lines = allLines();
  const idx = lines.findIndex((l) => l.id === lineId);
  if (idx < 0) return;
  lines[idx] = normalizeLine({ ...lines[idx], ...patch });
  writeLines(lines);
}

export function deleteLine(lineId: string): void {
  writeLines(allLines().filter((l) => l.id !== lineId));
}

/** Déplace une ligne d'un cran vers le haut (-1) ou le bas (+1). */
export function moveLine(lineId: string, direction: -1 | 1): void {
  const lines = allLines();
  const line = lines.find((l) => l.id === lineId);
  if (!line) return;
  const own = lines.filter((l) => l.document_id === line.document_id).sort((a, b) => a.position - b.position);
  const i = own.findIndex((l) => l.id === lineId);
  const j = i + direction;
  if (j < 0 || j >= own.length) return;
  [own[i], own[j]] = [own[j], own[i]];
  own.forEach((l, k) => { l.position = k; });
  writeLines(lines);
}

/** Applique un taux de TVA à toutes les lignes d'un document. */
export function setAllLinesVat(documentId: string, rate: number): void {
  writeLines(allLines().map((l) => (l.document_id === documentId ? { ...l, vat_rate: rate } : l)));
}

/* ---------------------------------------------------------------- */
/* Cycle de vie                                                      */
/* ---------------------------------------------------------------- */

/** Total TTC des avoirs émis sur une facture. */
export function creditedCents(invoiceId: string, docs = allDocuments(), lines = linesByDocument()): number {
  return docs
    .filter((d) => d.type === 'avoir' && d.invoice_id === invoiceId && d.status !== 'brouillon' && d.status !== 'annulee')
    .reduce((sum, d) => sum + docTotals(d, lines.get(d.id) ?? []).totalTTCCents, 0);
}

export function documentTotal(doc: DocumentRow): number {
  return docTotals(doc, getLines(doc.id)).totalTTCCents;
}

export function documentBalance(doc: DocumentRow): number {
  return balanceCents(doc, documentTotal(doc), creditedCents(doc.id));
}

/**
 * Brouillon → envoyé. Le numéro est attribué à ce moment (suite par type
 * et par année d'émission), ou conservé si le document en avait déjà un.
 */
export function sendDocument(id: string): void {
  const doc = getDocument(id);
  if (!doc || doc.status !== 'brouillon') return;
  let numero = doc.numero;
  if (!numero) {
    const year = Number(doc.issue_date.slice(0, 4)) || new Date().getFullYear();
    const last = allDocuments()
      .filter((d) => d.type === doc.type && d.numero && d.numero.startsWith(`${year}-`))
      .map((d) => d.numero as string)
      .sort((a, b) => Number(a.split('-')[1]) - Number(b.split('-')[1]))
      .pop() ?? null;
    numero = nextDocumentNumber(last, year);
  }
  updateDocument(id, { numero, status: 'envoyee', sent_at: doc.sent_at ?? new Date().toISOString() });
  if (doc.type === 'avoir' && doc.invoice_id) settleInvoice(doc.invoice_id);
}

/**
 * Repasse un document envoyé en brouillon pour le corriger (numéro conservé).
 * Impossible pour une facture payée ou annulée : on corrige alors par un avoir.
 */
export function reopenDocument(id: string): boolean {
  const doc = getDocument(id);
  if (!doc || doc.status === 'brouillon' || doc.payments.length > 0) return false;
  if (doc.type === 'facture' && (doc.status === 'payee' || doc.status === 'annulee')) return false;
  updateDocument(id, { status: 'brouillon' });
  // Un avoir remis en brouillon ne compte plus : la facture qu'il soldait redevient due.
  if (doc.type === 'avoir' && doc.invoice_id) unsettleInvoice(doc.invoice_id);
  return true;
}

/** Inverse de settleInvoice : la facture redevient « envoyée » s'il reste un montant dû. */
function unsettleInvoice(invoiceId: string): void {
  const doc = getDocument(invoiceId);
  if (!doc || doc.type !== 'facture' || (doc.status !== 'payee' && doc.status !== 'annulee')) return;
  const due = documentTotal(doc) - paidCents(doc) - creditedCents(doc.id);
  if (due > 0) updateDocument(invoiceId, { status: 'envoyee', paid_at: null });
}

export function setStatus(id: string, status: DocumentStatus): void {
  updateDocument(id, { status });
}

/** Met la facture à « payée » si plus rien n'est dû. */
function settleInvoice(invoiceId: string): void {
  const doc = getDocument(invoiceId);
  if (!doc || doc.type !== 'facture' || doc.status !== 'envoyee') return;
  const total = documentTotal(doc);
  const credited = creditedCents(doc.id);
  if (total - paidCents(doc) - credited > 0) return;
  if (paidCents(doc) === 0 && credited >= total) {
    updateDocument(invoiceId, { status: 'annulee' });
  } else {
    const last = [...doc.payments].sort((a, b) => (a.date < b.date ? 1 : -1))[0];
    updateDocument(invoiceId, { status: 'payee', paid_at: last?.date ?? todayISO() });
  }
}

export function addPayment(documentId: string, payment: Omit<Payment, 'id'>): void {
  const doc = getDocument(documentId);
  if (!doc || doc.type !== 'facture' || doc.status === 'brouillon') return;
  const p: Payment = { ...payment, id: uid(), amount_cents: Math.round(payment.amount_cents) };
  updateDocument(documentId, { payments: [...doc.payments, p] });
  settleInvoice(documentId);
}

export function removePayment(documentId: string, paymentId: string): void {
  const doc = getDocument(documentId);
  if (!doc) return;
  const payments = doc.payments.filter((p) => p.id !== paymentId);
  const reopened = doc.status === 'payee' ? { status: 'envoyee' as const, paid_at: null } : {};
  updateDocument(documentId, { payments, ...reopened });
  settleInvoice(documentId);
}

/** Enregistre un paiement du reste dû, daté du jour. */
export function markPaid(documentId: string, date = todayISO()): void {
  const doc = getDocument(documentId);
  if (!doc || doc.type !== 'facture' || doc.status !== 'envoyee') return;
  const balance = documentBalance(doc);
  if (balance > 0) addPayment(documentId, { date, amount_cents: balance, method: 'virement', note: '' });
  else updateDocument(documentId, { status: 'payee', paid_at: date });
}

function copyDocument(source: DocumentRow, overrides: Partial<DocumentRow>): string {
  const settings = getSettings();
  const issue = todayISO();
  const type = overrides.type ?? source.type;
  const copy = normalizeDocument({
    ...source,
    ...overrides,
    id: uid(),
    numero: null,
    status: 'brouillon',
    issue_date: issue,
    due_date: source.due_on_receipt || type === 'avoir' ? null
      : addDays(issue, type === 'devis' ? settings.default_quote_days : settings.default_due_days),
    payments: [],
    sent_at: null,
    paid_at: null,
    created_at: new Date().toISOString(),
  });
  writeDocuments([...allDocuments(), copy]);
  const lines = allLines();
  const copies = lines
    .filter((l) => l.document_id === source.id)
    .map((l) => ({ ...l, id: uid(), document_id: copy.id }));
  writeLines([...lines, ...copies]);
  return copy.id;
}

export function duplicateDocument(id: string): string {
  const doc = getDocument(id);
  if (!doc) throw new Error('Document introuvable');
  return copyDocument(doc, { quote_id: null, invoice_id: null });
}

export function convertQuote(quoteId: string): string {
  const quote = getDocument(quoteId);
  if (!quote) throw new Error('Devis introuvable');
  if (quote.status === 'envoyee') updateDocument(quoteId, { status: 'acceptee' });
  return copyDocument(quote, { type: 'facture', quote_id: quote.id, invoice_id: null });
}

/** Crée un avoir (brouillon) qui reprend les lignes de la facture. */
export function createCreditNote(invoiceId: string): string {
  const invoice = getDocument(invoiceId);
  if (!invoice || invoice.type !== 'facture') throw new Error('Facture introuvable');
  return copyDocument(invoice, { type: 'avoir', invoice_id: invoice.id, quote_id: null, due_on_receipt: false });
}

/** Documents liés (devis d'origine, factures issues d'un devis, avoirs). */
export function relatedDocuments(doc: DocumentRow): DocumentRow[] {
  const docs = allDocuments();
  return docs.filter((d) => d.id !== doc.id && (
    d.id === doc.quote_id || d.id === doc.invoice_id
    || d.quote_id === doc.id || d.invoice_id === doc.id
  ));
}

/* ---------------------------------------------------------------- */
/* Sauvegarde / Import (fichier .json)                               */
/* ---------------------------------------------------------------- */

export function hasAnyData(): boolean {
  return allDocuments().length > 0 || allClients().length > 0;
}

export function exportData(): string {
  return JSON.stringify({
    app: 'facturation-wail',
    version: 2,
    exported_at: new Date().toISOString(),
    settings: getSettings(),
    clients: allClients(),
    catalog: listCatalog(),
    documents: allDocuments(),
    lines: allLines(),
  }, null, 2);
}

export function markBackupDone(): void {
  saveSettings({ ...getSettings(), last_backup_at: new Date().toISOString() });
}

/** Vérifie puis importe une sauvegarde (versions 1 et 2). Lève une erreur si invalide. */
export function importData(json: string): { documents: number; clients: number } {
  const data = JSON.parse(json);
  if (!data || typeof data !== 'object') throw new Error('Fichier invalide');
  const arrays = ['clients', 'documents', 'lines', 'catalog'] as const;
  for (const k of arrays) {
    if (data[k] !== undefined && !Array.isArray(data[k])) throw new Error('Fichier invalide');
  }
  if (!Array.isArray(data.documents) && !Array.isArray(data.clients)) throw new Error('Fichier invalide');

  const docs = (data.documents ?? []).map(normalizeDocument);
  const byId = new Map<string, DocumentRow>(docs.map((d: DocumentRow) => [d.id, d]));
  const lines = (data.lines ?? []).map((l: Partial<DocumentLineRow>) => normalizeLine(l, byId.get(str(l.document_id))));

  if (data.settings) write(KEY.settings, normalizeSettings(data.settings));
  write(KEY.clients, (data.clients ?? []).map(normalizeClient));
  write(KEY.documents, docs);
  write(KEY.lines, lines);
  if (Array.isArray(data.catalog)) write(KEY.catalog, data.catalog.map(normalizeCatalogItem));
  return { documents: docs.length, clients: (data.clients ?? []).length };
}
