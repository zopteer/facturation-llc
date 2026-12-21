// QR code de paiement « EPC » (aussi appelé GiroCode) : le client le scanne
// avec son appli bancaire et le virement SEPA est pré-rempli (bénéficiaire,
// IBAN, montant, référence). Norme EPC069-12, version 002, texte en UTF-8.

/** Pays dont les IBAN peuvent recevoir un virement SEPA. */
const SEPA_COUNTRIES = new Set([
  'AT', 'BE', 'BG', 'CY', 'CZ', 'DE', 'DK', 'EE', 'ES', 'FI', 'FR', 'GR', 'HR', 'HU', 'IE', 'IT', 'LT',
  'LU', 'LV', 'MT', 'NL', 'PL', 'PT', 'RO', 'SE', 'SI', 'SK', // Union européenne
  'IS', 'LI', 'NO', // Espace économique européen
  'CH', 'GB', 'MC', 'SM', 'VA', 'AD', 'GI',
]);

const BIC_RE = /^[A-Z]{4}[A-Z]{2}[A-Z0-9]{2}([A-Z0-9]{3})?$/;
const MAX_AMOUNT_CENTS = 99_999_999_999; // 999 999 999,99 €
const MAX_BYTES = 331;

export function normalizeIban(raw: string): string {
  return raw.replace(/[\s-]/g, '').toUpperCase();
}

/** IBAN bien formé et dont la clé de contrôle (modulo 97) est juste. */
export function isValidIban(raw: string): boolean {
  const iban = normalizeIban(raw);
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(iban)) return false;
  let rest = 0;
  for (const ch of iban.slice(4) + iban.slice(0, 4)) {
    const digits = ch >= 'A' ? String(ch.charCodeAt(0) - 55) : ch;
    for (const d of digits) rest = (rest * 10 + Number(d)) % 97;
  }
  return rest === 1;
}

export function isSepaIban(raw: string): boolean {
  const iban = normalizeIban(raw);
  return isValidIban(iban) && SEPA_COUNTRIES.has(iban.slice(0, 2));
}

export interface EpcPayment {
  /** Bénéficiaire (votre société). */
  name: string;
  iban: string;
  bic?: string;
  /** Montant en centimes d'euro. */
  amountCents: number;
  /** Texte qui apparaîtra sur le relevé (ex. « Facture 2026-001 »). */
  reference: string;
}

/** Contenu du QR code, ou null si le paiement ne peut pas être encodé. */
export function epcPayload(p: EpcPayment): string | null {
  const iban = normalizeIban(p.iban);
  if (!isSepaIban(iban)) return null;
  const name = p.name.replace(/\s+/g, ' ').trim().slice(0, 70);
  if (!name) return null;
  const cents = p.amountCents;
  if (!Number.isInteger(cents) || cents < 1 || cents > MAX_AMOUNT_CENTS) return null;
  const bic = (p.bic ?? '').replace(/\s/g, '').toUpperCase();
  const amount = `EUR${Math.floor(cents / 100)}.${String(cents % 100).padStart(2, '0')}`;
  const reference = p.reference.replace(/\s+/g, ' ').trim().slice(0, 140);
  const payload = [
    'BCD', '002', '1', 'SCT',
    BIC_RE.test(bic) ? bic : '', // facultatif en version 002
    name, iban, amount,
    '', // code « objet du paiement » : non utilisé
    '', // référence structurée (RF…) : non utilisée
    reference,
  ].join('\n').replace(/\n+$/, '');
  return new TextEncoder().encode(payload).length <= MAX_BYTES ? payload : null;
}
