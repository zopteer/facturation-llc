// Moteur PDF (lourd : ~1,5 Mo de code). Chargé seulement quand un PDF est
// demandé, ou en tâche de fond une fois la page affichée : voir pdfExport.ts.
import { pdf } from '@react-pdf/renderer';
import { DocumentPdf } from '@/components/DocumentPdf';
import { creditedCents, getDocument, getSettings, listClients } from './db';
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

export async function documentBlob(doc: DocumentRow, lines: DocumentLineRow[]): Promise<Blob> {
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

/** Facture d'exemple, pour voir le rendu des réglages (logo, coordonnées, modèle). */
export async function sampleBlob(settings: SettingsRow, template: string, lang: Lang): Promise<Blob> {
  const { doc, lines } = sampleDocument(settings, template, lang, todayISO());
  return pdf(<DocumentPdf doc={doc} lines={lines} settings={settings} />).toBlob();
}
