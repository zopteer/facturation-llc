// Montants, nombres et totaux.
// Tous les montants sont stockés en CENTIMES (entiers) pour éviter les
// erreurs d'arrondi des nombres à virgule.

export type Currency = 'EUR' | 'USD';
export type Lang = 'fr' | 'en';
export type DiscountType = 'percent' | 'amount';

export const CURRENCIES: Currency[] = ['EUR', 'USD'];

const LOCALE: Record<Lang, string> = { fr: 'fr-FR', en: 'en-US' };

/** Espace insécable classique (U+00A0) : présente dans les polices du PDF
 *  et empêche un montant d'être coupé sur deux lignes. */
const NBSP = '\u00A0';

/** Normalise une chaîne Intl : espaces fines insécables → espaces
 *  insécables, signe moins typographique → tiret (lisible par les PDF). */
function clean(s: string): string {
  return s.replace(/[\u202F\u00A0 ]/g, NBSP).replace(/\u2212/g, '-');
}

/** Arrondi au plus proche qui ignore le « bruit » des flottants
 *  (ex. 1.5 × 333 = 499.49999… → 500). */
export function roundCents(x: number): number {
  return Math.round(Number(x.toPrecision(12)));
}

/** 123456 → « 1 234,56 € » (fr) ou « €1,234.56 » (en). */
export function formatMoney(cents: number, currency: Currency, lang: Lang = 'fr'): string {
  return clean(new Intl.NumberFormat(LOCALE[lang], {
    style: 'currency',
    currency,
    currencyDisplay: 'narrowSymbol',
  }).format(cents / 100));
}

/** Ancien nom conservé : formatage français. */
export function formatCents(cents: number, currency: Currency): string {
  return formatMoney(cents, currency, 'fr');
}

/** 12.5 → « 12,5 » (fr) ou « 12.5 » (en), 3 décimales max. */
export function formatNumber(n: number, lang: Lang = 'fr', maxFractionDigits = 3): string {
  return clean(new Intl.NumberFormat(LOCALE[lang], { maximumFractionDigits: maxFractionDigits }).format(n));
}

/** 5.5 → « 5,5 % » (fr) ou « 5.5% » (en). */
export function formatPercent(rate: number, lang: Lang = 'fr'): string {
  return clean(new Intl.NumberFormat(LOCALE[lang], {
    style: 'percent', maximumFractionDigits: 2,
  }).format(rate / 100));
}

/** Montant tel qu'on le montre dans un champ de saisie : 1250 → « 12,50 ». */
export function centsToInput(cents: number, lang: Lang = 'fr'): string {
  if (!cents) return '';
  const s = (cents / 100).toFixed(2);
  return lang === 'fr' ? s.replace('.', ',') : s;
}

/**
 * Lit un nombre saisi par l'utilisateur, avec virgule OU point décimal,
 * espaces de milliers tolérées : « 1 234,56 », « 1234.56 », « 1.234,56 »,
 * « 1,234.56 », « 12, » … Renvoie null si la saisie n'est pas un nombre.
 */
export function parseDecimal(input: string): number | null {
  const normalized = normalizeDecimal(input);
  return normalized === null ? null : Number(normalized);
}

/** Saisie → centimes (arrondi exact au centime), ou null. */
export function parseMoneyToCents(input: string): number | null {
  const normalized = normalizeDecimal(input);
  if (normalized === null) return null;
  // L'astuce « e2 » décale la virgule dans la chaîne : pas d'erreur
  // d'arrondi binaire (1.005 → 101 et non 100).
  return Math.round(Number(`${normalized}e2`));
}

function normalizeDecimal(input: string): string | null {
  let s = String(input ?? '').trim().replace(/[\s\u00A0\u202F'’]/g, '');
  if (!s) return null;
  const negative = s.startsWith('-');
  if (negative) s = s.slice(1);

  const commas = s.split(',').length - 1;
  const dots = s.split('.').length - 1;
  if (commas && dots) {
    // Le dernier séparateur rencontré est le séparateur décimal.
    const decimal = s.lastIndexOf(',') > s.lastIndexOf('.') ? ',' : '.';
    const thousands = decimal === ',' ? '.' : ',';
    s = s.split(thousands).join('').replace(decimal, '.');
  } else if (commas > 1) {
    s = s.split(',').join('');          // 1,234,567
  } else if (dots > 1) {
    s = s.split('.').join('');          // 1.234.567
  } else if (commas === 1) {
    s = s.replace(',', '.');            // 12,5 (usage français)
  }

  if (s.endsWith('.')) s = s.slice(0, -1); // « 12, » en cours de frappe
  if (s.startsWith('.')) s = `0${s}`;
  if (!/^\d+(\.\d+)?$/.test(s)) return null;
  return negative ? `-${s}` : s;
}

/* ------------------------------------------------------------------ */
/* Totaux                                                              */
/* ------------------------------------------------------------------ */

export interface Line {
  quantity: number;
  unitPriceCents: number;
  /** Taux de TVA de la ligne, en % (défaut 0). */
  vatRate?: number;
  /** Remise sur la ligne, en % (défaut 0). */
  discountPercent?: number;
}

export interface Discount {
  type: DiscountType;
  /** % si type = percent, centimes si type = amount. */
  value: number;
}

export interface VatGroup {
  rate: number;
  baseCents: number;
  vatCents: number;
}

export interface Totals {
  /** Somme des lignes (remises de ligne déduites), avant remise globale. */
  subtotalCents: number;
  /** Remise globale appliquée. */
  discountCents: number;
  totalHTCents: number;
  vatGroups: VatGroup[];
  totalTVACents: number;
  totalTTCCents: number;
}

function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, Number.isFinite(n) ? n : 0));
}

/** Montant HT d'une ligne, remise de ligne déduite. */
export function lineTotalCents(line: Line): number {
  const discount = clamp(line.discountPercent ?? 0, 0, 100);
  return roundCents(Number(line.quantity || 0) * (line.unitPriceCents || 0) * (1 - discount / 100));
}

export function discountCents(subtotalCents: number, discount?: Discount | null): number {
  if (!discount || !discount.value || subtotalCents <= 0) return 0;
  const raw = discount.type === 'percent'
    ? roundCents((subtotalCents * clamp(discount.value, 0, 100)) / 100)
    : Math.round(discount.value);
  return clamp(raw, 0, subtotalCents);
}

/**
 * Calcule sous-total, remise globale, bases et montants de TVA par taux,
 * total TTC. La remise globale est répartie au prorata entre les taux
 * de TVA (comme l'exige une facture multi-taux).
 *
 * Signature historique `computeTotals(lignes, taux)` toujours acceptée :
 * le taux s'applique alors aux lignes qui n'ont pas leur propre taux.
 */
export function computeTotals(
  lines: Line[],
  defaultVatRateOrOptions: number | { discount?: Discount | null; vatNa?: boolean } = 0,
): Totals {
  const opts = typeof defaultVatRateOrOptions === 'number'
    ? { defaultVat: defaultVatRateOrOptions, discount: null, vatNa: false }
    : { defaultVat: 0, discount: defaultVatRateOrOptions.discount ?? null, vatNa: !!defaultVatRateOrOptions.vatNa };

  const groups = new Map<number, number>(); // taux → somme HT
  let subtotalCents = 0;
  for (const l of lines) {
    const net = lineTotalCents(l);
    const rate = opts.vatNa ? 0 : clamp(l.vatRate ?? opts.defaultVat, 0, 100);
    subtotalCents += net;
    groups.set(rate, (groups.get(rate) ?? 0) + net);
  }

  const discount = discountCents(subtotalCents, opts.discount);

  // Répartition de la remise : chaque taux prend sa part, le plus gros
  // groupe absorbe l'écart d'arrondi pour que la somme soit exacte.
  const entries = [...groups.entries()].sort((a, b) => a[0] - b[0]);
  const shares = entries.map(([, net]) => (subtotalCents ? roundCents((discount * net) / subtotalCents) : 0));
  if (entries.length) {
    let biggest = 0;
    entries.forEach(([, net], i) => { if (net > entries[biggest][1]) biggest = i; });
    shares[biggest] += discount - shares.reduce((a, b) => a + b, 0);
  }

  const vatGroups: VatGroup[] = entries.map(([rate, net], i) => {
    const baseCents = net - shares[i];
    return { rate, baseCents, vatCents: roundCents((baseCents * rate) / 100) };
  });

  const totalHTCents = subtotalCents - discount;
  const totalTVACents = vatGroups.reduce((sum, g) => sum + g.vatCents, 0);
  return {
    subtotalCents,
    discountCents: discount,
    totalHTCents,
    vatGroups,
    totalTVACents,
    totalTTCCents: totalHTCents + totalTVACents,
  };
}
