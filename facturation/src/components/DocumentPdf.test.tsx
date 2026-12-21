// Test de CHAQUE modèle de facture : les 30 modèles sont générés en
// français et en anglais avec des données « pièges » (gros montants,
// décimales, longues descriptions, remises, multi-TVA, plusieurs pages…),
// puis relus pour vérifier :
//   - qu'aucun texte n'en chevauche un autre ni ne sort de la page ;
//   - que chaque montant est présent, juste, et jamais coupé en deux ;
//   - que les lignes vides ne sont pas imprimées ;
//   - que les pages suivantes gardent leur marge du haut ;
//   - que le QR code de paiement se lit vraiment (rendu en image puis scanné).
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { deflateSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import jsQR from 'jsqr';
import { renderToBuffer } from '@react-pdf/renderer';
import { buildPdfModel } from '@/lib/pdfModel';
import { COLORS, LAYOUTS, TEMPLATES, getTemplate, normalizeTemplateId } from '@/lib/templates';
import { DocumentPdf, NEUTRAL, bandSecondary as bandSecondaryColor, mix } from './DocumentPdf';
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
  iban: 'FR76 3000 6000 0112 3456 7890 189', bic: 'AGRIFRPP882', payment_other: 'PayPal : pay@zopteer-consulting.com', payment_qr: true,
  footer_default: 'Merci pour votre confiance.', legal_mentions: 'Zopteer Consulting LLC — Delaware limited liability company',
  late_penalty_enabled: true, default_currency: 'EUR', default_lang: 'fr', default_vat_rate: 20,
  default_due_days: 30, default_quote_days: 30, default_template: 'essentiel-indigo', last_backup_at: null,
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
    notes: 'Acompte de 30 % à la commande. Le solde à la livraison.', footer: '', template: 'essentiel-indigo',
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
interface Page { items: Item[]; spaces: Item[]; width: number; height: number }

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
    const spaces: Item[] = [];
    for (const it of content.items) {
      if (!('str' in it)) continue;
      const size = Math.hypot(it.transform[2], it.transform[3]) || it.height;
      const item = { str: it.str, x: it.transform[4], y: it.transform[5], w: it.width, h: size };
      (it.str.trim() ? items : spaces).push(item);
    }
    pages.push({ items, spaces, width, height });
  }
  return pages;
}

/** Sans espaces ni casse : les libellés en capitales espacées (« M O N TA N T ») se lisent quand même. */
const squash = (x: string) => x.replace(/\s+/g, '').toUpperCase();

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

/** Deux morceaux d'une même phrase (« 12,5 » + espace + « jours ») : pas une collision. */
function sameText(p: Page, a: Item, b: Item): boolean {
  const [l, r] = a.x <= b.x ? [a, b] : [b, a];
  if (l.str.endsWith(' ') || r.str.startsWith(' ')) return true;
  return p.spaces.some((s) => Math.abs(s.y - l.y) < 1 && s.x >= l.x + l.w - 1 && s.x + s.w <= r.x + 1);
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
      } else if (Math.abs(p.items[a].y - p.items[b].y) < 1 && ix > -2 && !sameText(p, p.items[a], p.items[b])) {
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
  if (process.env.DEBUG_PDF_DIR) {
    writeFileSync(`${process.env.DEBUG_PDF_DIR}/${doc.template}-${doc.lang}-${doc.type}-${lines.length}.pdf`, buffer);
  }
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

describe.each(LAYOUTS.map((l) => l.id))('mise en page %s', (layout) => {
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
    expect(squash(text)).toContain(squash(lang === 'fr' ? 'Reste à payer' : 'Balance due'));
    expect(model.totals.at(-1)?.kind).toBe('grand');
  });

  it.each(LANGS)('avoir et devis (%s)', async (lang) => {
    const avoir = await check(makeDoc({ template, lang, type: 'avoir', invoice_id: 'x' }), SIMPLE, { relatedNumero: '2026-003' });
    expect(avoir.problems).toEqual([]);
    expect(avoir.text).toContain(lang === 'fr' ? 'Avoir sur la facture 2026-003' : 'Credit note for invoice 2026-003');
    const devis = await check(makeDoc({ template, lang, type: 'devis', numero: null }), COMPLEX);
    expect(devis.problems).toEqual([]);
    expect(squash(devis.text)).toContain(squash(lang === 'fr' ? 'Valable jusqu’au' : 'Valid until'));
  });
});

/* ---------------------------------------------------------------- */
/* Montant mis en avant, pastille « payée », polices                 */
/* ---------------------------------------------------------------- */

describe.each(LAYOUTS.map((l) => l.id))('montant dû et pastille : %s', (layout) => {
  const template = `${layout}-indigo`;

  it('facture envoyée : montant dû et échéance en toutes lettres', async () => {
    const { problems, text, model } = await check(makeDoc({ template, lang: 'fr' }), SIMPLE);
    expect(problems).toEqual([]);
    expect(model.hero.label).toBe('Montant dû');
    expect(text).toContain('à régler avant le 18 janvier 2027');
    expect(model.badge).toBe('');
  });

  it('facture payée : pastille « Paid » et date de règlement', async () => {
    const doc = makeDoc({
      template, lang: 'en', status: 'payee', paid_at: '2026-12-28',
      payments: [{ id: 'p1', date: '2026-12-28', amount_cents: 162000, method: 'virement', note: '' }],
    });
    const { problems, text, model } = await check(doc, SIMPLE);
    expect(problems).toEqual([]);
    expect(model.badge).toBe('Paid');
    expect(squash(text)).toContain('PAID');
    expect(text).toContain('paid on December 28, 2026');
  });

  it('polices modernes intégrées au PDF', async () => {
    const buffer = await renderToBuffer(<DocumentPdf doc={makeDoc({ template })} lines={SIMPLE} settings={SETTINGS} />);
    const raw = buffer.toString('latin1');
    expect(raw).toMatch(/\+Inter/);
    expect(raw).not.toMatch(/\/BaseFont \/(Helvetica|Times)/);
    if (layout === 'tech') expect(raw).toMatch(/\+GeistMono/);
    if (layout === 'signature') expect(raw).toMatch(/\+InstrumentSerif/);
  });
});

/* ---------------------------------------------------------------- */
/* QR code de paiement                                               */
/* ---------------------------------------------------------------- */

const HAS_PDFTOPPM = !spawnSync('pdftoppm', ['-v']).error;

/** Chaque page du PDF en image (200 dpi), puis lecture du QR code comme le ferait un téléphone. */
function scanPdf(buffer: Buffer): string | null {
  const dir = mkdtempSync(join(tmpdir(), 'qr-'));
  try {
    writeFileSync(join(dir, 'f.pdf'), buffer);
    const run = spawnSync('pdftoppm', ['-r', '200', join(dir, 'f.pdf'), join(dir, 'p')]);
    if (run.status !== 0) throw new Error(String(run.stderr));
    for (const file of readdirSync(dir).filter((f) => f.endsWith('.ppm')).sort()) {
      const ppm = readFileSync(join(dir, file));
      // En-tête « P6 largeur hauteur 255 » puis les pixels RVB.
      const header = ppm.subarray(0, 64).toString('latin1').match(/^P6\s+(\d+)\s+(\d+)\s+255\s/);
      if (!header) throw new Error('image illisible');
      const [w, h] = [Number(header[1]), Number(header[2])];
      const rgb = ppm.subarray(header[0].length);
      const rgba = new Uint8ClampedArray(w * h * 4);
      for (let i = 0, j = 0; i < w * h; i++, j += 3) {
        rgba[i * 4] = rgb[j]; rgba[i * 4 + 1] = rgb[j + 1]; rgba[i * 4 + 2] = rgb[j + 2]; rgba[i * 4 + 3] = 255;
      }
      const found = jsQR(rgba, w, h);
      if (found) return new TextDecoder().decode(new Uint8Array(found.binaryData));
    }
    return null;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

describe('QR code de paiement', () => {
  it.each(LAYOUTS.map((l) => l.id))('%s : QR et légende, sans chevauchement', async (layout) => {
    const { problems, text, model } = await check(makeDoc({ template: `${layout}-indigo`, lang: 'fr' }), SIMPLE);
    expect(problems).toEqual([]);
    expect(model.qr?.payload).toContain('\nEUR1620.00\n');
    expect(model.qr?.payload.endsWith('\nFacture 2026-012')).toBe(true);
    expect(text).toContain('Scannez ce code');
  });

  it('en anglais aussi, avec la référence « Invoice »', async () => {
    const { problems, text, model } = await check(makeDoc({ template: 'carte-vert', lang: 'en' }), COMPLEX);
    expect(problems).toEqual([]);
    expect(model.qr?.payload.endsWith('\nInvoice 2026-012')).toBe(true);
    expect(text).toContain('Scan this code');
  });

  it('montant du QR = reste à payer (acompte et avoir déduits)', () => {
    const doc = makeDoc({ payments: [{ id: 'p1', date: '2026-12-20', amount_cents: 100000, method: 'virement', note: '' }] });
    expect(buildPdfModel(doc, SIMPLE, SETTINGS, { creditedCents: 5000 }).qr?.payload).toContain('\nEUR570.00\n');
  });

  it.each([
    ['facture en dollars', makeDoc({ currency: 'USD' }), SETTINGS],
    ['facture payée', makeDoc({ status: 'payee', paid_at: '2026-12-28' }), SETTINGS],
    ['brouillon', makeDoc({ status: 'brouillon', numero: null }), SETTINGS],
    ['facture annulée', makeDoc({ status: 'annulee' }), SETTINGS],
    ['devis', makeDoc({ type: 'devis', status: 'envoyee' }), SETTINGS],
    ['avoir', makeDoc({ type: 'avoir', invoice_id: 'x' }), SETTINGS],
    ['virement non proposé', makeDoc({ payment_transfer: false }), SETTINGS],
    ['option désactivée', makeDoc({}), { ...SETTINGS, payment_qr: false }],
    ['IBAN américain', makeDoc({}), { ...SETTINGS, iban: '021000021 123456789' }],
    ['tout est déjà réglé', makeDoc({ payments: [{ id: 'p', date: '2026-12-20', amount_cents: 162000, method: 'virement', note: '' }] }), SETTINGS],
  ] as const)('pas de QR : %s', async (_name, doc, settings) => {
    expect(buildPdfModel(doc, SIMPLE, settings).qr).toBeNull();
    const pages = await readPdf(await renderToBuffer(<DocumentPdf doc={doc} lines={SIMPLE} settings={settings} />));
    const text = pages.flatMap(visualLines).join('\n');
    expect(text).not.toMatch(/Scannez ce code|Scan this code/);
  });

  it.each(LAYOUTS.map((l) => l.id))('%s : le QR n’ajoute pas de page', async (layout) => {
    const count = async (lines: DocumentLineRow[], settings: SettingsRow) =>
      (await readPdf(await renderToBuffer(<DocumentPdf doc={makeDoc({ template: `${layout}-noir` })} lines={lines} settings={settings} />))).length;
    const off = { ...SETTINGS, payment_qr: false };
    const res = [await count(SIMPLE, off), await count(SIMPLE, SETTINGS), await count(COMPLEX, off), await count(COMPLEX, SETTINGS)];
    expect([res[1], res[3]]).toEqual([res[0], res[2]]);
  });

  it.skipIf(!HAS_PDFTOPPM).each(LAYOUTS.map((l) => l.id))('%s : le QR imprimé se scanne et donne le bon virement', async (layout) => {
    const doc = makeDoc({ template: `${layout}-noir`, lang: 'fr' });
    const buffer = await renderToBuffer(<DocumentPdf doc={doc} lines={COMPLEX} settings={SETTINGS} />);
    const expected = buildPdfModel(doc, COMPLEX, SETTINGS).qr?.payload;
    expect(expected).toBeTruthy();
    expect(scanPdf(buffer)).toBe(expected);
  });
});

/* ---------------------------------------------------------------- */
/* Couleurs : lisibles (contraste WCAG ≥ 4,5:1 pour du texte)        */
/* ---------------------------------------------------------------- */

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrast(a: string, b: string): number {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}

describe('couleurs des modèles', () => {
  it.each(COLORS.map((c) => [c.label, c] as const))('%s : texte lisible partout', (_label, c) => {
    expect(contrast(c.accent, NEUTRAL.white)).toBeGreaterThanOrEqual(4.5);   // accent sur blanc / blanc sur accent
    expect(contrast(c.accent2, NEUTRAL.white)).toBeGreaterThanOrEqual(4.5);  // fin du dégradé
    expect(contrast(c.accent, c.tint)).toBeGreaterThanOrEqual(4.5);          // pastille du titre (Carte)
    expect(contrast(NEUTRAL.muted, c.tint)).toBeGreaterThanOrEqual(4.5);     // encadré paiement (Carte)
    const secondary = bandSecondaryColor(c.accent);
    for (const bg of [c.accent, c.accent2, mix(c.accent, c.accent2, 0.5)]) {
      expect(contrast(secondary, bg)).toBeGreaterThanOrEqual(4.5);           // texte du bandeau (Impact)
    }
  });

  it('gris du texte lisibles sur blanc et sur les fonds gris', () => {
    for (const fg of [NEUTRAL.ink, NEUTRAL.ink2, NEUTRAL.muted]) {
      for (const bg of [NEUTRAL.white, NEUTRAL.soft, NEUTRAL.softer]) {
        expect(contrast(fg, bg)).toBeGreaterThanOrEqual(4.5);
      }
    }
  });
});

describe('liste des modèles', () => {
  it('5 mises en page × 6 couleurs, identifiants uniques', () => {
    expect(TEMPLATES).toHaveLength(LAYOUTS.length * COLORS.length);
    expect(new Set(TEMPLATES.map((t) => t.id)).size).toBe(TEMPLATES.length);
  });

  it('les anciens modèles sont convertis vers le modèle moderne le plus proche', () => {
    expect(normalizeTemplateId('moderne-noir')).toBe('essentiel-noir');
    expect(normalizeTemplateId('minimal-rouge')).toBe('essentiel-corail');
    expect(normalizeTemplateId('bandeau-prune')).toBe('impact-violet');
    expect(normalizeTemplateId('laterale-vert')).toBe('carte-emeraude');
    expect(normalizeTemplateId('elegant-sepia')).toBe('signature-noir');
    expect(normalizeTemplateId('tech-bleu')).toBe('tech-bleu');
    expect(normalizeTemplateId('inconnu')).toBe('essentiel-indigo');
    expect(normalizeTemplateId(null)).toBe('essentiel-indigo');
    expect(getTemplate('moderne-bordeaux').id).toBe('essentiel-corail');
  });
});
