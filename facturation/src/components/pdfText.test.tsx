// Texte des PDF copiable et cherchable (fichier séparé : polices chargées à neuf).
//
// Bug corrigé : le moteur PDF met en cache les glyphes des polices. Un glyphe
// composite (« Î » = « I » + accent) créait le glyphe « I » sans son code de
// caractère ; dans les PDF suivants, « INVOICE » devenait « NVO CE » au
// copier-coller (l'affichage restait correct). Les polices livrées n'ont donc
// plus de glyphes composites.
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { renderToBuffer } from '@react-pdf/renderer';
import { DocumentPdf } from './DocumentPdf';
import { FONT_FILES } from '@/lib/pdfFonts';
import { sampleDocument } from '@/lib/sample';
import type { SettingsRow } from '@/lib/types';

const SETTINGS: SettingsRow = {
  company_name: 'Studio Nova LLC', company_id: '', vat_number: '', address: '', postal_code: '', city: '', country: '',
  email: '', phone: '', website: '', logo: '', iban: '', bic: '', payment_other: '', payment_qr: true, footer_default: '', legal_mentions: '',
  late_penalty_enabled: false, default_currency: 'EUR', default_lang: 'fr', default_vat_rate: 0,
  default_due_days: 30, default_quote_days: 30, default_template: 'carte-noir', last_backup_at: null,
};

/** Nombre de glyphes composites d'un fichier TrueType (tables head, maxp, loca, glyf). */
function countComposites(buf: Buffer): number {
  const tables = new Map<string, number>();
  for (let i = 0, n = buf.readUInt16BE(4); i < n; i++) {
    const rec = 12 + i * 16;
    tables.set(buf.toString('latin1', rec, rec + 4), buf.readUInt32BE(rec + 8));
  }
  const longLoca = buf.readInt16BE(tables.get('head')! + 50) === 1;
  const numGlyphs = buf.readUInt16BE(tables.get('maxp')! + 4);
  const loca = tables.get('loca')!;
  const glyf = tables.get('glyf')!;
  const offset = (i: number) => (longLoca ? buf.readUInt32BE(loca + i * 4) : buf.readUInt16BE(loca + i * 2) * 2);
  let composites = 0;
  for (let i = 0; i < numGlyphs; i++) {
    if (offset(i + 1) > offset(i) && buf.readInt16BE(glyf + offset(i)) < 0) composites++;
  }
  return composites;
}

async function pdfText(buffer: Buffer): Promise<string> {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const pdf = await pdfjs.getDocument({ data: new Uint8Array(buffer), isEvalSupported: false, disableFontFace: true, verbosity: 0 }).promise;
  const content = await (await pdf.getPage(1)).getTextContent();
  return content.items.map((it) => ('str' in it ? it.str : '')).join('\n');
}

describe('texte des PDF', () => {
  it('« INVOICE » reste copiable après un PDF contenant « Île-de-France »', async () => {
    const first = sampleDocument(SETTINGS, 'carte-noir', 'fr', '2026-12-19');
    first.doc.client_snapshot = { company: 'Île-de-France Travaux' };
    const a = await pdfText(await renderToBuffer(<DocumentPdf doc={first.doc} lines={first.lines} settings={SETTINGS} />));
    expect(a).toContain('Île-de-France Travaux');

    const second = sampleDocument({ ...SETTINGS, default_currency: 'USD' }, 'carte-noir', 'en', '2026-12-19');
    const b = await pdfText(await renderToBuffer(<DocumentPdf doc={second.doc} lines={second.lines} settings={SETTINGS} />));
    expect(b).toContain('INVOICE');
    expect(b).not.toMatch(/[\u0000-\u0008]/);
  });

  it('le service worker garde toutes les polices en cache (PDF hors ligne)', () => {
    const sw = readFileSync(path.resolve(__dirname, '../../public/sw.js'), 'utf8');
    for (const f of FONT_FILES) expect(sw).toContain(`'${f}'`);
    const files = readdirSync(path.resolve(__dirname, '../../public/fonts')).filter((f) => f.endsWith('.ttf'));
    expect([...FONT_FILES].sort()).toEqual(files.sort());
  });

  it('les polices livrées n’ont aucun glyphe composite', () => {
    const dir = path.resolve(__dirname, '../../public/fonts');
    const files = readdirSync(dir).filter((f) => f.endsWith('.ttf'));
    expect(files.length).toBe(7);
    for (const file of files) {
      expect({ file, composites: countComposites(readFileSync(path.join(dir, file))) }).toEqual({ file, composites: 0 });
    }
  });
});
