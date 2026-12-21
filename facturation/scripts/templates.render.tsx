// Vignettes PNG des modèles de PDF (public/templates/), affichées dans
// l'appli pour choisir un modèle. À relancer après une modification des
// mises en page : `npm run thumbnails` (nécessite pdftoppm / poppler).
// RENDER_OUT=dossier RENDER_WIDTH=1200 RENDER_ONLY=indigo RENDER_FORMAT=png RENDER_LANG=en : aperçus grand format.
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { renderToBuffer } from '@react-pdf/renderer';
import { it } from 'vitest';
import { DocumentPdf } from '@/components/DocumentPdf';
import { sampleDocument } from '@/lib/sample';
import { TEMPLATES } from '@/lib/templates';
import type { Lang, SettingsRow } from '@/lib/types';

const SETTINGS: SettingsRow = {
  company_name: 'Studio Nova LLC', company_id: 'EIN 88-1234567', vat_number: '',
  address: '1209 Orange Street', postal_code: '19801', city: 'Wilmington, DE', country: 'USA',
  email: 'hello@studionova.example', phone: '+1 302 555 0100', website: 'studionova.example', logo: '',
  iban: 'FR76 3000 6000 0112 3456 7890 189', bic: 'AGRIFRPP882', payment_other: '', payment_qr: true,
  footer_default: 'Merci pour votre confiance.', legal_mentions: '',
  late_penalty_enabled: false, default_currency: 'EUR', default_lang: 'fr', default_vat_rate: 0,
  default_due_days: 30, default_quote_days: 30, default_template: 'essentiel-indigo', last_backup_at: null,
};

it('vignettes des modèles', async () => {
  const out = path.resolve(process.env.RENDER_OUT || 'public/templates');
  const width = process.env.RENDER_WIDTH || '360';
  const only = process.env.RENDER_ONLY;
  const lang = (process.env.RENDER_LANG || 'fr') as Lang;
  mkdirSync(out, { recursive: true });
  const tmp = mkdtempSync(path.join(tmpdir(), 'modeles-'));
  for (const t of TEMPLATES) {
    if (only && t.color.id !== only) continue;
    const settings = lang === 'en' ? { ...SETTINGS, default_currency: 'USD' as const, footer_default: 'Thank you for your business.' } : SETTINGS;
    const { doc, lines } = sampleDocument(settings, t.id, lang, '2026-12-19');
    const pdf = path.join(tmp, `${t.id}.pdf`);
    writeFileSync(pdf, await renderToBuffer(<DocumentPdf doc={doc} lines={lines} settings={settings} />));
    const format = process.env.RENDER_FORMAT === 'png' ? ['-png'] : ['-jpeg', '-jpegopt', 'quality=82,optimize=y'];
    execFileSync('pdftoppm', [...format, '-singlefile', '-f', '1', '-l', '1', '-scale-to-x', width, '-scale-to-y', '-1', pdf, path.join(out, t.id)]);
  }
}, 300_000);
