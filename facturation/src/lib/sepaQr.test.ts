import { describe, expect, it } from 'vitest';
import QRCode from 'qrcode';
import jsQR from 'jsqr';
import { epcPayload, isSepaIban, isValidIban, normalizeIban } from './sepaQr';
import { qrPath } from '@/components/DocumentPdf';

const BASE = {
  name: 'Zopteer Consulting LLC',
  iban: 'FR76 3000 6000 0112 3456 7890 189',
  bic: 'AGRIFRPP882',
  amountCents: 162000,
  reference: 'Facture 2026-012',
};

/** Image RGBA d'une grille de modules (true = noir), marge blanche de 4 modules. */
function rasterize(grid: boolean[][], scale = 4) {
  const n = grid.length;
  const side = (n + 8) * scale;
  const data = new Uint8ClampedArray(side * side * 4).fill(255);
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (!grid[r][c]) continue;
      for (let y = 0; y < scale; y++) {
        for (let x = 0; x < scale; x++) {
          const i = (((r + 4) * scale + y) * side + (c + 4) * scale + x) * 4;
          data[i] = data[i + 1] = data[i + 2] = 0;
        }
      }
    }
  }
  return { data, side };
}

/** Lit un QR code comme le ferait un téléphone ; renvoie le texte UTF-8. */
function scan(grid: boolean[][]): string | null {
  const { data, side } = rasterize(grid);
  const found = jsQR(data, side, side);
  return found ? new TextDecoder().decode(new Uint8Array(found.binaryData)) : null;
}

function modulesOf(payload: string): boolean[][] {
  const { modules } = QRCode.create(payload, { errorCorrectionLevel: 'M' });
  return Array.from({ length: modules.size }, (_, r) =>
    Array.from({ length: modules.size }, (_, c) => Boolean(modules.get(r, c))));
}

/** Refait la grille à partir du tracé SVG utilisé dans le PDF. */
function gridFromPath(d: string, size: number): boolean[][] {
  const grid = Array.from({ length: size }, () => Array<boolean>(size).fill(false));
  for (const [, x, y, len] of d.matchAll(/M(\d+) (\d+)h(\d+)v1h-\3z/g)) {
    for (let i = 0; i < Number(len); i++) grid[Number(y)][Number(x) + i] = true;
  }
  return grid;
}

describe('IBAN', () => {
  it('reconnaît les IBAN justes, avec ou sans espaces', () => {
    expect(isValidIban('FR76 3000 6000 0112 3456 7890 189')).toBe(true);
    expect(isValidIban('de89370400440532013000')).toBe(true);
    expect(isValidIban('GB82 WEST 1234 5698 7654 32')).toBe(true);
    expect(normalizeIban(' fr76-3000 6000 ')).toBe('FR7630006000');
  });

  it('refuse une faute de frappe ou un numéro de compte américain', () => {
    expect(isValidIban('FR76 3000 6000 0112 3456 7890 188')).toBe(false);
    expect(isValidIban('FR67 3000 6000 0112 3456 7890 189')).toBe(false);
    expect(isValidIban('021000021 123456789')).toBe(false);
    expect(isValidIban('')).toBe(false);
  });

  it('zone SEPA seulement : un IBAN turc est juste mais ne sert pas au QR', () => {
    expect(isValidIban('TR33 0006 1005 1978 6457 8413 26')).toBe(true);
    expect(isSepaIban('TR33 0006 1005 1978 6457 8413 26')).toBe(false);
    expect(isSepaIban('CH93 0076 2011 6238 5295 7')).toBe(true);
  });
});

describe('contenu du QR code de paiement', () => {
  it('suit la norme EPC (version 002, virement SEPA)', () => {
    expect(epcPayload(BASE)).toBe([
      'BCD', '002', '1', 'SCT', 'AGRIFRPP882', 'Zopteer Consulting LLC',
      'FR7630006000011234567890189', 'EUR1620.00', '', '', 'Facture 2026-012',
    ].join('\n'));
  });

  it('montants : centimes justes, 0 € et négatif refusés', () => {
    expect(epcPayload({ ...BASE, amountCents: 1 })).toContain('\nEUR0.01\n');
    expect(epcPayload({ ...BASE, amountCents: 123456789 })).toContain('\nEUR1234567.89\n');
    expect(epcPayload({ ...BASE, amountCents: 0 })).toBeNull();
    expect(epcPayload({ ...BASE, amountCents: -500 })).toBeNull();
    expect(epcPayload({ ...BASE, amountCents: 12.5 })).toBeNull();
    expect(epcPayload({ ...BASE, amountCents: 100_000_000_000 })).toBeNull();
  });

  it('BIC facultatif : un BIC mal saisi est laissé de côté', () => {
    expect(epcPayload({ ...BASE, bic: 'Crédit 12' })?.split('\n')[4]).toBe('');
    expect(epcPayload({ ...BASE, bic: 'agri fr pp' })?.split('\n')[4]).toBe('AGRIFRPP');
  });

  it('pas de QR sans IBAN européen valide ni nom', () => {
    expect(epcPayload({ ...BASE, iban: '' })).toBeNull();
    expect(epcPayload({ ...BASE, iban: '021000021 123456789' })).toBeNull();
    expect(epcPayload({ ...BASE, iban: 'TR330006100519786457841326' })).toBeNull();
    expect(epcPayload({ ...BASE, name: '   ' })).toBeNull();
  });

  it('nom (70) et référence (140) raccourcis, sauts de ligne neutralisés', () => {
    const lines = epcPayload({ ...BASE, name: `Société\n${'A'.repeat(100)}`, reference: 'R'.repeat(200) })!.split('\n');
    expect(lines).toHaveLength(11);
    expect(lines[5]).toHaveLength(70);
    expect(lines[5].startsWith('Société A')).toBe(true);
    expect(lines[10]).toHaveLength(140);
  });

  it('sans référence : pas de lignes vides à la fin', () => {
    expect(epcPayload({ ...BASE, reference: '' })!.endsWith('EUR1620.00')).toBe(true);
  });

  it('au-delà de 331 octets (accents = 2 octets) : refusé', () => {
    expect(epcPayload({ ...BASE, name: 'é'.repeat(70), reference: 'è'.repeat(140) })).toBeNull();
  });
});

describe('QR code lisible par un téléphone', () => {
  const payloads = [
    epcPayload(BASE)!,
    epcPayload({ ...BASE, name: 'Établissements Durand & Fils', reference: 'Facture 2026-104 — Refonte du site' })!,
    epcPayload({ ...BASE, name: 'N'.repeat(70), reference: 'X'.repeat(140), amountCents: 99_999_999_999 })!,
  ];

  it.each(payloads.map((p, i) => [i, p]))('contenu %i : la lecture redonne exactement le texte', (_i, payload) => {
    expect(scan(modulesOf(payload as string))).toBe(payload);
  });

  it.each(payloads.map((p, i) => [i, p]))('contenu %i : le tracé du PDF redonne le même QR', (_i, payload) => {
    const { d, size } = qrPath(payload as string);
    const modules = modulesOf(payload as string);
    expect(size).toBe(modules.length + 8);
    const grid = gridFromPath(d, size).slice(4, -4).map((row) => row.slice(4, -4));
    expect(grid).toEqual(modules);
    expect(scan(grid)).toBe(payload);
  });
});
