'use client';
import { useMemo, useState } from 'react';
import { linesByDocument, listDocuments } from '@/lib/db';
import { daysBetween } from '@/lib/dates';
import { CURRENCIES, formatMoney, type Currency } from '@/lib/money';
import { documentsCsv, monthlySeries, summarize, topClients } from '@/lib/report';
import { useStore, useToday } from '@/lib/useStore';
import { MonthlyChart, SERIES } from '@/components/MonthlyChart';

function Tile({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="card p-4">
      <p className="mb-2 text-xs text-sepia">{label}</p>
      <p className="text-xl font-semibold text-sheet sm:text-2xl">{value}</p>
      {hint && <p className="mt-1 text-xs text-faded">{hint}</p>}
    </div>
  );
}

function downloadCsv(content: string, filename: string) {
  const url = URL.createObjectURL(new Blob([content], { type: 'text/csv;charset=utf-8' }));
  const a = Object.assign(document.createElement('a'), { href: url, download: filename });
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

export default function StatsPage() {
  const today = useToday();
  const store = useStore(() => ({ docs: listDocuments(), lines: linesByDocument() }));
  const rows = useMemo(() => (store && today ? summarize(store.docs, store.lines, today) : null), [store, today]);
  const used = useMemo(() => {
    const set = new Set((rows ?? []).filter((r) => r.doc.status !== 'brouillon').map((r) => r.doc.currency));
    return CURRENCIES.filter((c) => set.has(c));
  }, [rows]);
  const [picked, setPicked] = useState<Currency | null>(null);
  const [scope, setScope] = useState<'year' | 'all'>('year');

  if (!rows || !today) return <p className="text-sepia">Chargement…</p>;
  const currency: Currency = picked ?? used[0] ?? 'EUR';
  const series = monthlySeries(rows, currency, today, 12);
  const invoiced12 = series.reduce((s, p) => s + p.invoiced, 0);
  const collected12 = series.reduce((s, p) => s + p.collected, 0);

  const since = series[0].month;
  const invoices = rows.filter((r) => r.doc.type === 'facture' && r.doc.currency === currency
    && r.doc.status !== 'brouillon' && r.doc.status !== 'annulee' && r.doc.issue_date.slice(0, 7) >= since);
  const average = invoices.length ? Math.round(invoices.reduce((s, r) => s + r.totals.totalHTCents, 0) / invoices.length) : 0;
  const delays = invoices.filter((r) => r.doc.status === 'payee').map((r) => {
    const last = r.doc.payments.map((p) => p.date).sort().pop();
    return Math.max(0, daysBetween(r.doc.issue_date, last ?? r.doc.paid_at?.slice(0, 10) ?? r.doc.issue_date));
  });
  const avgDelay = delays.length ? Math.round(delays.reduce((a, b) => a + b, 0) / delays.length) : null;

  const year = today.slice(0, 4);
  const ranking = topClients(rows, currency, scope === 'year' ? year : undefined).filter((c) => c.invoiced > 0).slice(0, 8);
  const best = ranking[0]?.invoiced ?? 0;
  const fmt = (c: number) => formatMoney(c, currency);
  const empty = rows.every((r) => r.doc.status === 'brouillon');

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h1 className="page-title mb-0">Statistiques</h1>
        <div className="flex flex-wrap items-center gap-2 pb-1">
          {used.length > 1 && (
            <div className="flex rounded-lg border border-line p-0.5 text-sm" role="group" aria-label="Devise">
              {used.map((c) => (
                <button key={c} type="button" onClick={() => setPicked(c)} aria-pressed={c === currency}
                  className={`rounded-md px-3 py-1 ${c === currency ? 'bg-white/10 font-semibold text-sheet' : 'text-sepia'}`}>
                  {c === 'EUR' ? '€ Euro' : '$ Dollar'}
                </button>
              ))}
            </div>
          )}
          <button type="button" className="btn-ghost" disabled={rows.length === 0}
            onClick={() => downloadCsv(documentsCsv(rows), `documents-${today}.csv`)}>
            Exporter en CSV (Excel)
          </button>
        </div>
      </div>

      {empty ? (
        <p className="card p-5 text-sm text-sepia">
          Les statistiques apparaîtront dès votre première facture finalisée.
        </p>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Tile label="Facturé HT · 12 mois" value={fmt(invoiced12)} hint="Avoirs déduits" />
            <Tile label="Encaissé · 12 mois" value={fmt(collected12)} />
            <Tile label="Facture moyenne HT" value={fmt(average)} hint={`${invoices.length} facture${invoices.length > 1 ? 's' : ''}`} />
            <Tile label="Délai moyen de paiement" value={avgDelay === null ? '—' : `${avgDelay} j`}
              hint={avgDelay === null ? 'Aucune facture payée' : 'De l’émission au dernier paiement'} />
          </div>

          <section className="card p-5">
            <p className="mb-1 font-semibold text-sheet">Facturé et encaissé par mois</p>
            <p className="mb-4 text-xs text-sepia">12 derniers mois · {currency === 'EUR' ? 'euros' : 'dollars'}</p>
            <MonthlyChart data={series} currency={currency} />
          </section>

          <section className="card p-5">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <p className="font-semibold text-sheet">Meilleurs clients (CA HT)</p>
              <div className="flex rounded-lg border border-line p-0.5 text-xs" role="group" aria-label="Période">
                {([['year', year], ['all', 'Depuis le début']] as const).map(([k, label]) => (
                  <button key={k} type="button" onClick={() => setScope(k)} aria-pressed={scope === k}
                    className={`rounded-md px-3 py-1 ${scope === k ? 'bg-white/10 font-semibold text-sheet' : 'text-sepia'}`}>
                    {label}
                  </button>
                ))}
              </div>
            </div>
            {ranking.length === 0 ? (
              <p className="text-sm text-sepia">Aucune facture sur cette période.</p>
            ) : (
              <ul className="space-y-3">
                {ranking.map((c) => (
                  <li key={c.name} title={`${c.name} : ${fmt(c.invoiced)} HT, ${c.count} facture(s)${c.outstanding ? `, reste dû ${fmt(c.outstanding)}` : ''}`}>
                    <div className="mb-1 flex items-baseline justify-between gap-3 text-sm">
                      <span className="min-w-0 truncate">{c.name}</span>
                      <span className="amount shrink-0 text-sheet">{fmt(c.invoiced)}</span>
                    </div>
                    <div className="h-2 w-full rounded-full bg-white/5">
                      <div className="h-2 rounded-full" style={{ width: `${Math.max(1, (c.invoiced / best) * 100)}%`, backgroundColor: SERIES[0].color }} />
                    </div>
                    <p className="mt-1 text-xs text-faded">
                      {c.count} facture{c.count > 1 ? 's' : ''}{c.outstanding > 0 && <> · reste dû <span className="amount">{fmt(c.outstanding)}</span></>}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}
    </div>
  );
}
