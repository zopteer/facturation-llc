// Textes d'e-mail pré-rédigés : envoi d'un document et relance d'impayé.
import { formatDate } from './dates';
import { effectiveDueDate } from './finance';
import { pdfLabels } from './i18n';
import { formatMoney } from './money';
import type { DocumentRow, SettingsRow } from './types';

export interface EmailDraft {
  to: string;
  subject: string;
  body: string;
}

function greeting(doc: DocumentRow): string {
  const c = doc.client_snapshot ?? {};
  const name = [c.first_name, c.last_name].filter((s) => s?.trim()).join(' ');
  if (doc.lang === 'en') return name ? `Hello ${name},` : 'Hello,';
  return name ? `Bonjour ${name},` : 'Bonjour,';
}

function docLabel(doc: DocumentRow): string {
  const L = pdfLabels(doc.lang);
  return `${L.docTitle[doc.type].toLowerCase()} ${doc.numero ?? ''}`.trim();
}

/** E-mail d'envoi d'une facture, d'un devis ou d'un avoir. */
export function sendEmail(doc: DocumentRow, totalCents: number, settings: SettingsRow): EmailDraft {
  const amount = formatMoney(totalCents, doc.currency, doc.lang);
  const company = settings.company_name || '';
  const label = docLabel(doc);
  if (doc.lang === 'en') {
    const due = doc.type === 'facture' && doc.due_date ? `, due by ${formatDate(doc.due_date, 'en')}` : '';
    return {
      to: doc.client_snapshot?.email ?? '',
      subject: `${pdfLabels('en').docTitle[doc.type]} ${doc.numero ?? ''} — ${company}`.trim(),
      body: `${greeting(doc)}\n\nPlease find attached ${label} for ${amount}${due}.\n\nDo not hesitate to contact me if you have any questions.\n\nBest regards,\n${company}`,
    };
  }
  const due = doc.type === 'facture' && doc.due_date ? `, à régler avant le ${formatDate(doc.due_date, 'fr')}` : '';
  const article = doc.type === 'devis' ? 'le' : doc.type === 'avoir' ? 'l’' : 'la';
  return {
    to: doc.client_snapshot?.email ?? '',
    subject: `${pdfLabels('fr').docTitle[doc.type]} ${doc.numero ?? ''} — ${company}`.trim(),
    body: `${greeting(doc)}\n\nVeuillez trouver ci-joint ${article}${article.endsWith('’') ? '' : ' '}${label} d’un montant de ${amount}${due}.\n\nJe reste à votre disposition pour toute question.\n\nCordialement,\n${company}`,
  };
}

/** Relance polie d'une facture impayée. */
export function reminderEmail(doc: DocumentRow, balanceCents: number, settings: SettingsRow, daysLate: number): EmailDraft {
  const amount = formatMoney(balanceCents, doc.currency, doc.lang);
  const company = settings.company_name || '';
  const iban = settings.iban ? (doc.lang === 'en' ? `\nIBAN: ${settings.iban}` : `\nIBAN : ${settings.iban}`) : '';
  if (doc.lang === 'en') {
    const late = daysLate > 0 ? `, which was due on ${formatDate(effectiveDueDate(doc), 'en')}` : '';
    return {
      to: doc.client_snapshot?.email ?? '',
      subject: `Payment reminder — invoice ${doc.numero ?? ''}`,
      body: `${greeting(doc)}\n\nUnless I am mistaken, invoice ${doc.numero ?? ''}${late} has not been paid yet. The outstanding balance is ${amount}.\n\nCould you please arrange the payment at your earliest convenience?${iban}\n\nIf you have already paid, please disregard this message.\n\nBest regards,\n${company}`,
    };
  }
  const late = daysLate > 0 ? `, arrivée à échéance le ${formatDate(effectiveDueDate(doc), 'fr')},` : '';
  return {
    to: doc.client_snapshot?.email ?? '',
    subject: `Relance — facture ${doc.numero ?? ''}`,
    body: `${greeting(doc)}\n\nSauf erreur de ma part, la facture ${doc.numero ?? ''}${late} reste impayée. Le montant restant dû est de ${amount}.\n\nPourriez-vous procéder au règlement dès que possible ?${iban}\n\nSi le paiement a déjà été effectué, merci de ne pas tenir compte de ce message.\n\nCordialement,\n${company}`,
  };
}

export function mailtoUrl(d: EmailDraft): string {
  // L'adresse reste lisible (certaines messageries ne décodent pas « %40 »).
  return `mailto:${encodeURIComponent(d.to.trim()).replace(/%40/g, '@')}?subject=${encodeURIComponent(d.subject)}&body=${encodeURIComponent(d.body)}`;
}
