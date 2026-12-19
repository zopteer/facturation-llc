// Test de CHAQUE modèle de facture : les 20 modèles sont générés en
// français et en anglais avec des données « pièges » (gros montants,
// décimales, longues descriptions, remises, multi-TVA, plusieurs pages…),
// puis relus pour vérifier :
//   - qu'aucun texte n'en chevauche un autre ni ne sort de la page ;
//   - que chaque montant est présent, juste, et jamais coupé en deux ;
//   - que les lignes vides ne sont pas imprimées ;
//   - que les pages suivantes gardent leur marge du haut.
import { deflateSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { renderToBuffer } from '@react-pdf/renderer';
import { DocumentPdf } from './DocumentPdf';
import { buildPdfModel } from '@/lib/pdfModel';
import { TEMPLATES } from '@/lib/templates';
import type { DocumentLineRow, DocumentRow, Lang, SettingsRow } from '@/lib/types';

/* ---------------------------------------------------------------- */
/* Données de test                                                   */
/* ---------------------------------------------------------------- */

function tinyPng(): string {
  const crcTable = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc = (buf: Buffer) => {
    let c = 0xffffffff;
    for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type: string, data: Buffer) => {
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type), data]);
    const c = Buffer.alloc(4); c.writeUInt32BE(crc(td));
    return Buffer.concat([len, td, c]);
  };
  const w = 40; const h = 10;
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  const raw = Buffer.concat(Array.from({ length: h }, () => Buffer.concat([Buffer.from([0]), Buffer.alloc(w * 3, 0x55)])));
  const png = Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0)),
  ]);
  return `data:image/png;base64,${png.toString('base64')}`;
}

const SETTINGS: SettingsRow = {
  company_name: 'Zopteer Consulting LLC', company_id: 'EIN 88-1234567', vat_number: '',
  address: '1209 Orange Street', postal_code: '19801', city: 'Wilmington, DE', country: 'États-Unis',
  email: 'contact@zopteer-consulting.com', phone: '+1 302 555 0100', website: 'zopteer-consulting.com',
  logo: tinyPng(),
  iban: 'FR76 3000 6000 0112 3456 7890 189', bic: 'AGRIFRPP882', payment_other: 'PayPal : pay@zopteer-consulting.com',
  footer_default: 'Merci pour votre confiance.', legal_mentions: 'Zopteer Consulting LLC — Delaware limited liability company',
  late_penalty_enabled: true, default_currency: 'EUR', default_lang: 'fr', default_vat_rate: 20,
  default_due_days: 30, default_quote_days: 30, default_template: 'moderne-noir', last_backup_at: null,
};

function makeDoc(over: Partial<DocumentRow>): DocumentRow {
  return {
    id: 'd1', type: 'facture', numero: '2026-012', client_id: null,
    client_snapshot: {
      company: 'Société Générale des Travaux Publics de la Région Île-de-France',
      first_name: 'Jean-Baptiste', last_name: 'Dupont-Delacroix',
      company_id: 'SIRET 123 456 789 00012', vat_number: 'FR12345678901',
      address: '12 avenue des Champs-Élysées, bâtiment B, 3e étage', postal_code: '75008', city: 'Paris', country: 'France',
      email: 'comptabilite@sgtp-idf.fr',
    },
    issue_date: '2026-12-19', due_date: '2027-01-18', due_on_receipt: false, currency: 'EUR', lang: 'fr',
    vat_rate: 20, vat_na: false, discount_type: 'percent', discount_value: 10, status: 'envoyee',
    payment_cheque: true, payment_transfer: true, subject: 'Refonte complète du site et de l’application mobile',
    notes: 'Acompte de 30 % à la commande. Le solde à la livraison.', footer: '', template: 'moderne-noir',
    quote_id: null, invoice_id: null, payments: [], sent_at: null, paid_at: null, created_at: '',
    ...over,
  };
}

const line = (i: number, over: Partial<DocumentLineRow>): DocumentLineRow => ({
  id: `l${i}`, document_id: 'd1', label: '', details: '', unit: '', quantity: 1,
  unit_price_cents: 0, vat_rate: 20, discount_percent: 0, position: i, ...over,
});

const COMPLEX: DocumentLineRow[] = [
  line(0, { label: 'Développement application web sur mesure — module facturation, tableau de bord, export PDF et synchronisation', details: 'Sprint 1 à 4, revue de code incluse, documentation technique et formation de l’équipe', unit: 'jours', quantity: 12.5, unit_price_cents: 123456 }),
  line(1, { label: 'Hébergement', quantity: 1, unit_price_cents: 1999, vat_rate: 5.5 }),
  line(2, { label: '', quantity: 0, unit_price_cents: 0 }), // ligne vide : ne doit pas apparaître
  line(3, { label: 'Licence annuelle entreprise', quantity: 3, unit_price_cents: 99999999, discount_percent: 15 }),
  line(4, { label: 'Supercalifragilisticexpialidociousdescriptionsansespacesquinedoitpasdeborder', quantity: 1, unit_price_cents: 5000 }),
];

const SIMPLE: DocumentLineRow[] = [line(0, { label: 'Conseil stratégique', quantity: 2, unit_price_cents: 75000 })];

const MANY: DocumentLineRow[] = Array.from({ length: 42 }, (_, i) =>
  line(i, { label: `Prestation nº ${i + 1} — intervention sur site`, details: i % 3 === 0 ? 'Déplacement inclus' : '', quantity: 1 + (i % 4) * 0.5, unit_price_cents: 15000 + i * 101 }));

/* ---------------------------------------------------------------- */
/* Lecture du PDF                                                    */
/* ---------------------------------------------------------------- */

interface Item { str: string; x: number; y: number; w: number; h: number }
interface Page { items: Item[]; width: number; height: number }

async function readPdf(buffer: Buffer): Promise<Page[]> {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const pdf = await pdfjs.getDocument({
    data: new Uint8Array(buffer), isEvalSupported: false, disableFontFace: true, verbosity: 0,
  }).promise;
  const pages: Page[] = [];
  for (let n = 1; n <= pdf.numPages; n++) {
    const page = await pdf.getPage(n);
    const [, , width, height] = page.view;
    const content = await page.getTextContent();
    const items: Item[] = [];
    for (const it of content.items) {
      if (!('str' in it) || !it.str.trim()) continue;
      const size = Math.hypot(it.transform[2], it.transform[3]) || it.height;
      items.push({ str: it.str, x: it.transform[4], y: it.transform[5], w: it.width, h: size });
    }
    pages.push({ items, width, height });
  }
  return pages;
}

/** Espaces insécables → espaces simples (le lecteur PDF les rend ainsi). */
const norm = (s: string) => s.replace(/[\u00A0\u202F]/g, ' ');

/** Texte de chaque ligne visuelle (éléments de même hauteur, triés de gauche à droite). */
function visualLines(p: Page): string[] {
  const rows = new Map<number, Item[]>();
  for (const it of p.items) {
    const key = Math.round(it.y);
    rows.set(key, [...(rows.get(key) ?? []), it]);
  }
  return [...rows.values()].map((r) => norm(r.sort((a, b) => a.x - b.x).map((i) => i.str).join(' ')));
}

function overlaps(p: Page): string[] {
  const problems: string[] = [];
  const box = (i: Item) => ({ x1: i.x, x2: i.x + i.w, y1: i.y - i.h * 0.2, y2: i.y + i.h * 0.75 });
  for (let a = 0; a < p.items.length; a++) {
    for (let b = a + 1; b < p.items.length; b++) {
      const A = box(p.items[a]); const B = box(p.items[b]);
      const ix = Math.min(A.x2, B.x2) - Math.max(A.x1, B.x1);
      const iy = Math.min(A.y2, B.y2) - Math.max(A.y1, B.y1);
      if (ix > 1.5 && iy > 1.5) {
        problems.push(`« ${p.items[a].str} » chevauche « ${p.items[b].str} »`);
      } else if (Math.abs(p.items[a].y - p.items[b].y) < 1 && ix > -2) {
        // Même ligne de base : deux cellules ne doivent jamais se toucher.
        problems.push(`« ${p.items[a].str} » colle à « ${p.items[b].str} »`);
      }
    }
  }
  return problems;
}

function outOfPage(p: Page): string[] {
  return p.items
    .filter((i) => i.x < 4 || i.x + i.w > p.width - 4 || i.y < 4 || i.y + i.h > p.height - 4)
    .map((i) => `« ${i.str} » sort de la page`);
}

async function check(doc: DocumentRow, lines: DocumentLineRow[], extras: Parameters<typeof buildPdfModel>[3] = {}) {
  const buffer = await renderToBuffer(<DocumentPdf doc={doc} lines={lines} settings={SETTINGS} extras={extras} />);
  const pages = await readPdf(buffer);
  const model = buildPdfModel(doc, lines, SETTINGS, extras);
  const problems = pages.flatMap((p, i) => [...overlaps(p), ...outOfPage(p)].map((e) => `page ${i + 1} : ${e}`));
  const allLines = pages.flatMap(visualLines);
  const text = allLines.join('\n');

  // Chaque montant de ligne et de total doit apparaître entier sur une seule ligne.
  const amounts = [...model.rows.map((r) => r.total), ...model.totals.map((t) => t.value)];
  for (const a of amounts) {
    if (!allLines.some((l) => l.includes(norm(a)))) problems.push(`montant introuvable ou coupé : ${a}`);
  }
  const squash = (x: string) => x.replace(/\s+/g, '').toUpperCase();
  if (!squash(text).includes(squash(model.title))) problems.push(`titre absent : ${model.title}`);
  if (process.env.DEBUG_PDF && problems.length) console.log(doc.template, doc.lang, doc.type, problems.slice(0, 14).join("\n"));
  return { pages, text, model, problems };
}

/* ---------------------------------------------------------------- */
/* Tests                                                             */
/* ---------------------------------------------------------------- */

const LANGS: Lang[] = ['fr', 'en'];

describe.each(TEMPLATES.map((t) => t.id))('modèle %s', (template) => {
  it.each(LANGS)('facture complexe (%s) : lisible, sans chevauchement', async (lang) => {
    const { problems, text, model } = await check(makeDoc({ template, lang }), COMPLEX);
    expect(problems).toEqual([]);
    expect(model.rows).toHaveLength(4); // la ligne vide est ignorée
    expect(text).not.toMatch(/0 × 0,00|0 × €0.00/);
    // Quantités et taux au bon format
    expect(text).toContain(lang === 'fr' ? '12,5' : '12.5');
    expect(text).not.toContain(lang === 'fr' ? '12.5' : '12,5');
  });

  it.each(LANGS)('facture simple sans TVA (%s)', async (lang) => {
    const { problems, text } = await check(
      makeDoc({ template, lang, vat_na: true, discount_value: 0, subject: '', notes: '', client_snapshot: { first_name: 'Marie', last_name: 'Curie' } }),
      SIMPLE,
    );
    expect(problems).toEqual([]);
    expect(text).toContain(lang === 'fr' ? 'TVA non applicable' : 'VAT not applicable');
    expect(text).toContain('Marie Curie');
  });
});

describe.each(['moderne', 'minimal', 'bandeau', 'laterale', 'elegant'])('mise en page %s', (layout) => {
  const template = `${layout}-noir`;

  it.each(LANGS)('plusieurs pages (%s) : marges, numéros de page, totaux', async (lang) => {
    const { problems, pages, text } = await check(makeDoc({ template, lang, currency: 'USD' }), MANY);
    expect(problems).toEqual([]);
    expect(pages.length).toBeGreaterThan(1);
    expect(text).toContain(lang === 'fr' ? `Page 2 / ${pages.length}` : `Page 2 of ${pages.length}`);
    // La page 2 commence sous la marge du haut (rien de coupé).
    const top = Math.max(...pages[1].items.map((i) => i.y + i.h));
    expect(top).toBeLessThan(pages[1].height - 24);
  });

  it.each(LANGS)('acompte reçu + avoir : reste à payer (%s)', async (lang) => {
    const doc = makeDoc({
      template, lang,
      payments: [{ id: 'p1', date: '2026-12-20', amount_cents: 100000, method: 'virement', note: '' }],
    });
    const { problems, text, model } = await check(doc, SIMPLE, { creditedCents: 5000 });
    expect(problems).toEqual([]);
    expect(text).toContain(lang === 'fr' ? 'Reste à payer' : 'Balance due');
    expect(model.totals.at(-1)?.kind).toBe('grand');
  });

  it.each(LANGS)('avoir et devis (%s)', async (lang) => {
    const avoir = await check(makeDoc({ template, lang, type: 'avoir', invoice_id: 'x' }), SIMPLE, { relatedNumero: '2026-003' });
    expect(avoir.problems).toEqual([]);
    expect(avoir.text).toContain(lang === 'fr' ? 'Avoir sur la facture 2026-003' : 'Credit note for invoice 2026-003');
    const devis = await check(makeDoc({ template, lang, type: 'devis', numero: null }), COMPLEX);
    expect(devis.problems).toEqual([]);
    expect(devis.text).toContain(lang === 'fr' ? 'Valable jusqu’au' : 'Valid until');
  });
});
