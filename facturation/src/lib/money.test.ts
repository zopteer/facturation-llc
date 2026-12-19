import { describe, expect, it } from 'vitest';
import {
  centsToInput, computeTotals, formatCents, formatMoney, formatNumber, formatPercent,
  lineTotalCents, parseDecimal, parseMoneyToCents,
} from './money';

const NB = '\u00A0';

describe('lineTotalCents', () => {
  it('multiplie quantité × prix unitaire en centimes, arrondi', () => {
    expect(lineTotalCents({ quantity: 3, unitPriceCents: 1999 })).toBe(5997);
    expect(lineTotalCents({ quantity: 1.5, unitPriceCents: 333 })).toBe(500); // 499.5 → 500
  });
  it('applique la remise de ligne', () => {
    expect(lineTotalCents({ quantity: 2, unitPriceCents: 10000, discountPercent: 10 })).toBe(18000);
    expect(lineTotalCents({ quantity: 1, unitPriceCents: 999, discountPercent: 150 })).toBe(0); // borné à 100 %
  });
  it('ignore le bruit des flottants', () => {
    expect(lineTotalCents({ quantity: 0.1, unitPriceCents: 3 })).toBe(0);
    expect(lineTotalCents({ quantity: 1.15, unitPriceCents: 100 })).toBe(115);
  });
});

describe('computeTotals', () => {
  it('signature historique : HT, TVA arrondie et TTC', () => {
    const t = computeTotals([{ quantity: 3, unitPriceCents: 1999 }], 20);
    expect(t.totalHTCents).toBe(5997);
    expect(t.totalTVACents).toBe(1199);
    expect(t.totalTTCCents).toBe(7196);
  });
  it('TVA à 0 → TVA nulle, TTC = HT', () => {
    const t = computeTotals([{ quantity: 2, unitPriceCents: 5000 }], 0);
    expect(t.totalTTCCents).toBe(10000);
    expect(t.totalTVACents).toBe(0);
  });
  it('liste vide → tout à zéro', () => {
    const t = computeTotals([], 20);
    expect([t.totalHTCents, t.totalTVACents, t.totalTTCCents]).toEqual([0, 0, 0]);
  });
  it('TVA par ligne : un groupe par taux', () => {
    const t = computeTotals([
      { quantity: 1, unitPriceCents: 10000, vatRate: 20 },
      { quantity: 1, unitPriceCents: 10000, vatRate: 5.5 },
    ], { vatNa: false });
    expect(t.vatGroups).toEqual([
      { rate: 5.5, baseCents: 10000, vatCents: 550 },
      { rate: 20, baseCents: 10000, vatCents: 2000 },
    ]);
    expect(t.totalTTCCents).toBe(22550);
  });
  it('remise globale en % répartie entre les taux', () => {
    const t = computeTotals([
      { quantity: 1, unitPriceCents: 30000, vatRate: 20 },
      { quantity: 1, unitPriceCents: 10000, vatRate: 10 },
    ], { discount: { type: 'percent', value: 10 } });
    expect(t.subtotalCents).toBe(40000);
    expect(t.discountCents).toBe(4000);
    expect(t.totalHTCents).toBe(36000);
    expect(t.vatGroups.map((g) => g.baseCents)).toEqual([9000, 27000]);
    expect(t.totalTVACents).toBe(900 + 5400);
  });
  it('remise globale en montant, jamais supérieure au total', () => {
    const t = computeTotals([{ quantity: 1, unitPriceCents: 5000, vatRate: 20 }],
      { discount: { type: 'amount', value: 99999 } });
    expect(t.discountCents).toBe(5000);
    expect(t.totalTTCCents).toBe(0);
  });
  it('la somme des bases = total HT malgré les arrondis', () => {
    const t = computeTotals([
      { quantity: 1, unitPriceCents: 3333, vatRate: 20 },
      { quantity: 1, unitPriceCents: 3333, vatRate: 10 },
      { quantity: 1, unitPriceCents: 3334, vatRate: 5.5 },
    ], { discount: { type: 'amount', value: 1001 } });
    expect(t.vatGroups.reduce((s, g) => s + g.baseCents, 0)).toBe(t.totalHTCents);
  });
  it('TVA non applicable → toutes les lignes à 0 %', () => {
    const t = computeTotals([{ quantity: 1, unitPriceCents: 10000, vatRate: 20 }], { vatNa: true });
    expect(t.totalTVACents).toBe(0);
    expect(t.totalTTCCents).toBe(10000);
  });
});

describe('formatMoney', () => {
  it('euros en français, espaces insécables', () => {
    expect(formatCents(123456, 'EUR')).toBe(`1${NB}234,56${NB}€`);
    expect(formatMoney(1593000, 'EUR')).toBe(`15${NB}930,00${NB}€`);
    expect(formatMoney(299999997, 'EUR')).toBe(`2${NB}999${NB}999,97${NB}€`);
  });
  it('dollars en français et en anglais', () => {
    expect(formatMoney(123456, 'USD', 'fr')).toBe(`1${NB}234,56${NB}$`);
    expect(formatMoney(123456, 'USD', 'en')).toBe('$1,234.56');
    expect(formatMoney(123456, 'EUR', 'en')).toBe('€1,234.56');
  });
  it('négatifs avec un tiret lisible dans le PDF', () => {
    expect(formatMoney(-500, 'EUR')).toBe(`-5,00${NB}€`);
  });
  it("ne contient aucun caractère absent des polices du PDF", () => {
    for (const s of [formatMoney(-123456789, 'EUR'), formatMoney(-123456789, 'USD', 'en'), formatPercent(5.5), formatNumber(12345.5)]) {
      expect(s).not.toMatch(/[\u202F\u2212]/);
    }
  });
});

describe('formatNumber / formatPercent', () => {
  it('virgule en français, point en anglais', () => {
    expect(formatNumber(12.5)).toBe('12,5');
    expect(formatNumber(12.5, 'en')).toBe('12.5');
    expect(formatNumber(1500)).toBe(`1${NB}500`);
    expect(formatPercent(5.5)).toBe(`5,5${NB}%`);
    expect(formatPercent(20, 'en')).toBe('20%');
  });
});

describe('parseDecimal / parseMoneyToCents', () => {
  it('accepte virgule et point', () => {
    expect(parseDecimal('12,5')).toBe(12.5);
    expect(parseDecimal('12.5')).toBe(12.5);
    expect(parseDecimal(' 1 234,56 ')).toBe(1234.56);
    expect(parseDecimal('1.234,56')).toBe(1234.56);
    expect(parseDecimal('1,234.56')).toBe(1234.56);
    expect(parseDecimal('1,234,567')).toBe(1234567);
    expect(parseDecimal('12,')).toBe(12);
    expect(parseDecimal(',5')).toBe(0.5);
  });
  it('refuse le texte', () => {
    expect(parseDecimal('')).toBeNull();
    expect(parseDecimal('abc')).toBeNull();
    expect(parseDecimal('12a')).toBeNull();
  });
  it('convertit en centimes sans erreur d’arrondi', () => {
    expect(parseMoneyToCents('19,99')).toBe(1999);
    expect(parseMoneyToCents('1.005')).toBe(101);
    expect(parseMoneyToCents('0,1')).toBe(10);
    expect(parseMoneyToCents('1 234,5')).toBe(123450);
  });
  it('affiche un montant dans un champ', () => {
    expect(centsToInput(1250)).toBe('12,50');
    expect(centsToInput(1250, 'en')).toBe('12.50');
    expect(centsToInput(0)).toBe('');
  });
});
