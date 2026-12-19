'use client';
// Histogramme groupé : CA HT facturé et montants encaissés, mois par mois.
// SVG fait main (pas de dépendance), survol / focus clavier avec infobulle,
// et vue tableau pour l'accessibilité.
import { useEffect, useRef, useState } from 'react';
import { formatMonth, formatMonthShort } from '@/lib/dates';
import { formatMoney, type Currency } from '@/lib/money';
import type { MonthPoint } from '@/lib/report';

// Palette validée (contraste, daltonisme) sur la surface sombre des cartes.
export const SERIES = [
  { key: 'invoiced' as const, label: 'Facturé HT', color: '#338ced' },
  { key: 'collected' as const, label: 'Encaissé', color: '#e76624' },
];
const GRID = 'rgba(130, 170, 255, 0.12)';
const AXIS = 'rgba(130, 170, 255, 0.32)';
const INK_2 = '#8a97b8';

function useWidth<T extends HTMLElement>(): [React.RefObject<T | null>, number] {
  const ref = useRef<T>(null);
  const [w, setW] = useState(0);
  useEffect(() => {
    if (!ref.current) return;
    const ro = new ResizeObserver(([e]) => setW(Math.floor(e.contentRect.width)));
    ro.observe(ref.current);
    return () => ro.disconnect();
  }, []);
  return [ref, w];
}

/** Graduations « rondes » de 0 au maximum. */
function niceTicks(max: number, count = 4): number[] {
  if (max <= 0) return [0, 1];
  const raw = max / count;
  const pow = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * pow).find((s) => s >= raw) ?? raw;
  const ticks: number[] = [];
  for (let v = 0; v < max + step * 0.999; v += step) ticks.push(Math.round(v));
  return ticks;
}

function compactMoney(cents: number, currency: Currency): string {
  return new Intl.NumberFormat('fr-FR', {
    style: 'currency', currency, currencyDisplay: 'narrowSymbol', notation: 'compact', maximumFractionDigits: 1,
  }).format(cents / 100).replace(/[\u202F\u00A0]/g, ' ');
}

/** Rectangle à coin arrondi (4 px) côté valeur, carré côté ligne de base. */
function barPath(x: number, y0: number, w: number, h: number): string {
  if (h <= 0) return '';
  const r = Math.min(4, w / 2, h);
  const y = y0 - h;
  return `M${x},${y0} V${y + r} Q${x},${y} ${x + r},${y} H${x + w - r} Q${x + w},${y} ${x + w},${y + r} V${y0} Z`;
}

export function MonthlyChart({ data, currency }: { data: MonthPoint[]; currency: Currency }) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const [table, setTable] = useState(false);

  const height = 240;
  const pad = { top: 16, right: 8, bottom: 28, left: 56 };
  const plotW = Math.max(0, width - pad.left - pad.right);
  const plotH = height - pad.top - pad.bottom;
  const max = Math.max(0, ...data.flatMap((d) => [d.invoiced, d.collected]));
  const ticks = niceTicks(max);
  const top = ticks[ticks.length - 1] || 1;
  const y = (v: number) => pad.top + plotH - (Math.max(0, v) / top) * plotH;
  const band = data.length ? plotW / data.length : 0;
  const barW = Math.max(2, Math.min(24, (band - 10) / 2));
  const narrow = band < 34;
  const fmt = (c: number) => formatMoney(c, currency);
  const hovered = hover !== null ? data[hover] : null;

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-sepia">
        {SERIES.map((s) => (
          <span key={s.key} className="flex items-center gap-1.5">
            <span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: s.color }} />{s.label}
          </span>
        ))}
        <button type="button" className="link ml-auto" onClick={() => setTable((t) => !t)}>
          {table ? 'Voir le graphique' : 'Voir le tableau'}
        </button>
      </div>

      {table ? (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs text-sepia">
                <th className="py-2 font-normal">Mois</th>
                {SERIES.map((s) => <th key={s.key} className="py-2 text-right font-normal">{s.label}</th>)}
              </tr>
            </thead>
            <tbody>
              {data.map((d) => (
                <tr key={d.month} className="border-t border-line">
                  <td className="py-1.5 capitalize">{formatMonth(d.month)}</td>
                  {SERIES.map((s) => <td key={s.key} className="amount py-1.5 text-right">{fmt(d[s.key])}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div ref={ref} className="relative w-full select-none" style={{ height }}>
          {width > 0 && (
            <svg width={width} height={height} role="img"
              aria-label={`Facturé et encaissé par mois, ${data.length} derniers mois`}
              onPointerLeave={() => setHover(null)}>
              {ticks.map((t) => (
                <g key={t}>
                  <line x1={pad.left} x2={width - pad.right} y1={y(t)} y2={y(t)} stroke={t === 0 ? AXIS : GRID} strokeWidth={1} />
                  <text x={pad.left - 8} y={y(t)} dy="0.32em" textAnchor="end" fontSize={11} fill={INK_2}
                    style={{ fontVariantNumeric: 'tabular-nums' }}>
                    {t === 0 ? '0' : compactMoney(t, currency)}
                  </text>
                </g>
              ))}
              {data.map((d, i) => {
                const x0 = pad.left + i * band;
                const cx = x0 + band / 2;
                const active = hover === i;
                const showLabel = !narrow || i % 2 === (data.length - 1) % 2;
                return (
                  <g key={d.month}>
                    {active && <rect x={x0 + 1} y={pad.top} width={band - 2} height={plotH} fill="rgba(130,170,255,0.06)" rx={4} />}
                    {SERIES.map((s, k) => (
                      <path key={s.key} d={barPath(cx - barW - 1 + k * (barW + 2), y(0), barW, y(0) - y(d[s.key]))}
                        fill={s.color} opacity={hover === null || active ? 1 : 0.55} />
                    ))}
                    {showLabel && (
                      <text x={cx} y={height - 8} textAnchor="middle" fontSize={11} fill={INK_2}>
                        {formatMonthShort(d.month)}
                      </text>
                    )}
                    {/* Zone de survol : toute la colonne du mois. */}
                    <rect x={x0} y={pad.top} width={band} height={plotH + pad.bottom} fill="transparent"
                      tabIndex={0} role="button"
                      aria-label={`${formatMonth(d.month)} : facturé ${fmt(d.invoiced)}, encaissé ${fmt(d.collected)}`}
                      onPointerEnter={() => setHover(i)} onPointerDown={() => setHover(i)}
                      onFocus={() => setHover(i)} onBlur={() => setHover(null)}
                      style={{ outline: 'none', cursor: 'default' }} />
                  </g>
                );
              })}
            </svg>
          )}
          {hovered && hover !== null && (
            <div role="status"
              className="pointer-events-none absolute z-10 w-48 whitespace-nowrap rounded-lg border border-line bg-rail/95 px-3 py-2 text-xs shadow-xl backdrop-blur"
              style={{
                top: 4,
                left: Math.min(Math.max(0, pad.left + hover * band + band / 2 - 96), Math.max(0, width - 192)),
              }}>
              <p className="mb-1 capitalize text-sepia">{formatMonth(hovered.month)}</p>
              {SERIES.map((s) => (
                <p key={s.key} className="flex items-center justify-between gap-4">
                  <span className="flex items-center gap-1.5 text-sepia">
                    <span className="inline-block h-0.5 w-3 rounded" style={{ backgroundColor: s.color }} />{s.label}
                  </span>
                  <span className="amount font-semibold text-sheet">{fmt(hovered[s.key])}</span>
                </p>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
