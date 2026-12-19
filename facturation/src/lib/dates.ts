// Dates au format 'YYYY-MM-DD', toujours calculées à l'heure LOCALE de
// l'appareil (et non à l'heure de Londres comme toISOString()).
import type { Lang } from './money';

function pad(n: number): string {
  return String(n).padStart(2, '0');
}

export function toISODate(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function todayISO(): string {
  return toISODate(new Date());
}

function parseISO(iso: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso ?? '');
  if (!m) return null;
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
}

export function isValidISODate(iso: string | null | undefined): iso is string {
  return !!iso && parseISO(iso) !== null;
}

export function addDays(iso: string, days: number): string {
  const d = parseISO(iso) ?? new Date();
  d.setDate(d.getDate() + days);
  return toISODate(d);
}

/** Nombre de jours de `from` à `to` (positif si `to` est après). */
export function daysBetween(from: string, to: string): number {
  const a = parseISO(from);
  const b = parseISO(to);
  if (!a || !b) return 0;
  return Math.round((b.getTime() - a.getTime()) / 86_400_000);
}

/** 2026-12-19 → « 19/12/2026 » (fr) ou « Dec 19, 2026 » (en). */
export function formatDate(iso: string | null | undefined, lang: Lang = 'fr'): string {
  const d = iso ? parseISO(iso) : null;
  if (!d) return '—';
  if (lang === 'en') {
    return new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric' }).format(d);
  }
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`;
}

/** « 2026-12 » → « déc. 2026 ». */
/** Date en toutes lettres : « 18 janvier 2027 » / « January 18, 2027 ». */
export function formatDateLong(iso: string | null | undefined, lang: Lang = 'fr'): string {
  const d = iso ? parseISO(iso.slice(0, 10)) : null;
  if (!d) return '—';
  return new Intl.DateTimeFormat(lang === 'en' ? 'en-US' : 'fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }).format(d);
}

export function formatMonth(ym: string, lang: Lang = 'fr'): string {
  const d = parseISO(`${ym}-01`);
  if (!d) return ym;
  return new Intl.DateTimeFormat(lang === 'en' ? 'en-US' : 'fr-FR', { month: 'short', year: 'numeric' }).format(d);
}

/** Mois seul, abrégé (« déc. ») — pour un axe de graphique. */
export function formatMonthShort(ym: string, lang: Lang = 'fr'): string {
  const d = parseISO(`${ym}-01`);
  if (!d) return ym;
  return new Intl.DateTimeFormat(lang === 'en' ? 'en-US' : 'fr-FR', { month: 'short' }).format(d);
}
