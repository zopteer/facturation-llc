'use client';
// Génération du PDF dans le navigateur, puis téléchargement, partage
// (feuille de partage iPhone : Mail, WhatsApp…) ou aperçu.
import { pdf } from '@react-pdf/renderer';
import { DocumentPdf } from '@/components/DocumentPdf';
import { creditedCents, getDocument, getSettings, listClients } from './db';
import { pdfLabels } from './i18n';
import { todayISO } from './dates';
import { sampleDocument } from './sample';
import type { ClientRow, DocumentLineRow, DocumentRow, Lang, SettingsRow } from './types';

/** Coordonnées client à imprimer : à jour pour un brouillon, figées sinon
 *  (complétées depuis le carnet si un champ manquait, ex. SIRET ajouté après). */
function resolveClient(doc: DocumentRow): DocumentRow {
  if (!doc.client_id) return doc;
  const client = listClients().find((c) => c.id === doc.client_id);
  if (!client) return doc;
  const { default_currency: _c, default_lang: _l, ...fresh } = client;
  if (doc.status === 'brouillon') return { ...doc, client_snapshot: fresh };
  const filled = Object.fromEntries(
    Object.entries(doc.client_snapshot ?? {}).filter(([, v]) => v !== '' && v != null),
  ) as Partial<ClientRow>;
  return { ...doc, client_snapshot: { ...fresh, ...filled } };
}

export function pdfFilename(doc: DocumentRow): string {
  const title = pdfLabels(doc.lang).docTitle[doc.type].replace(/\s+/g, '-');
  const client = (doc.client_snapshot?.company || doc.client_snapshot?.last_name || '')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 30);
  return `${title}-${doc.numero ?? `brouillon-${doc.issue_date}`}${client ? `-${client}` : ''}.pdf`;
}

export async function buildPdfBlob(doc: DocumentRow, lines: DocumentLineRow[]): Promise<Blob> {
  const settings = getSettings();
  const resolved = resolveClient(doc);
  const relatedId = doc.type === 'avoir' ? doc.invoice_id : doc.quote_id;
  const related = relatedId ? getDocument(relatedId) : null;
  return pdf(
    <DocumentPdf doc={resolved} lines={lines} settings={settings} extras={{
      creditedCents: doc.type === 'facture' ? creditedCents(doc.id) : 0,
      relatedNumero: related?.numero ?? null,
    }} />,
  ).toBlob();
}

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement('a'), { href: url, download: filename });
  document.body.appendChild(a);
  a.click();
  a.remove();
  // Safari a besoin que l'URL vive un moment après le clic.
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

export async function downloadPdf(doc: DocumentRow, lines: DocumentLineRow[]): Promise<void> {
  triggerDownload(await buildPdfBlob(doc, lines), pdfFilename(doc));
}

async function openBlob(make: () => Promise<Blob>, filename: string): Promise<void> {
  // L'onglet est ouvert tout de suite (sinon bloqué comme « pop-up »).
  const win = window.open('', '_blank');
  try {
    const blob = await make();
    const url = URL.createObjectURL(blob);
    if (win) win.location.href = url;
    else triggerDownload(blob, filename);
    setTimeout(() => URL.revokeObjectURL(url), 5 * 60_000);
  } catch (e) {
    win?.close();
    throw e;
  }
}

/** Ouvre le PDF dans un nouvel onglet (aperçu complet, y compris sur iPhone). */
export async function previewPdf(doc: DocumentRow, lines: DocumentLineRow[]): Promise<void> {
  await openBlob(() => buildPdfBlob(doc, lines), pdfFilename(doc));
}

/** Facture d'exemple, pour voir le rendu des réglages (logo, coordonnées, modèle). */
export async function previewSample(settings: SettingsRow, template: string, lang: Lang): Promise<void> {
  const { doc, lines } = sampleDocument(settings, template, lang, todayISO());
  await openBlob(() => pdf(<DocumentPdf doc={doc} lines={lines} settings={settings} />).toBlob(), 'exemple.pdf');
}

/**
 * Partage le PDF (Mail, WhatsApp, AirDrop… via la feuille de partage du
 * téléphone). Si l'appareil ne sait pas partager de fichier, le PDF est
 * téléchargé et `fallback` est appelé (ex. ouvrir un e-mail pré-rempli).
 */
export async function sharePdf(
  doc: DocumentRow, lines: DocumentLineRow[],
  message: { title: string; text: string }, fallback?: () => void,
): Promise<'shared' | 'downloaded' | 'cancelled'> {
  const blob = await buildPdfBlob(doc, lines);
  const file = new File([blob], pdfFilename(doc), { type: 'application/pdf' });
  const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
  if (nav.canShare?.({ files: [file] })) {
    try {
      await nav.share({ files: [file], title: message.title, text: message.text });
      return 'shared';
    } catch (e) {
      if ((e as Error).name === 'AbortError') return 'cancelled';
    }
  }
  triggerDownload(blob, file.name);
  fallback?.();
  return 'downloaded';
}
