'use client';
// Téléchargement, partage (feuille de partage iPhone : Mail, WhatsApp…) et
// aperçu des PDF. Ce fichier reste léger : le moteur PDF (pdfRender.tsx,
// ~1,5 Mo) n'est chargé qu'au besoin, ce qui ouvre l'éditeur bien plus vite.
// Les pages appellent preloadPdf() une fois affichées pour qu'il soit prêt
// avant le premier clic.
import { pdfLabels } from './i18n';
import type { DocumentLineRow, DocumentRow, Lang, SettingsRow } from './types';

let renderer: Promise<typeof import('./pdfRender')> | null = null;

function loadRenderer() {
  renderer ??= import('./pdfRender').catch((e) => { renderer = null; throw e; });
  return renderer;
}

/** Charge le moteur PDF en tâche de fond, sans gêner l'affichage de la page. */
export function preloadPdf(): () => void {
  const t = setTimeout(() => { loadRenderer().catch(() => {}); }, 1200);
  return () => clearTimeout(t);
}

export function pdfFilename(doc: DocumentRow): string {
  const title = pdfLabels(doc.lang).docTitle[doc.type].replace(/\s+/g, '-');
  const client = (doc.client_snapshot?.company || doc.client_snapshot?.last_name || '')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 30);
  return `${title}-${doc.numero ?? `brouillon-${doc.issue_date}`}${client ? `-${client}` : ''}.pdf`;
}

export async function buildPdfBlob(doc: DocumentRow, lines: DocumentLineRow[]): Promise<Blob> {
  return (await loadRenderer()).documentBlob(doc, lines);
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
  // L'onglet est ouvert tout de suite, avant toute attente (sinon bloqué comme « pop-up »).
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
  await openBlob(async () => (await loadRenderer()).sampleBlob(settings, template, lang), 'exemple.pdf');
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
