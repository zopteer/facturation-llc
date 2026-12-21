'use client';
import { useMemo } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { createDraft, getSettings, hasAnyData, linesByDocument, listDocuments } from '@/lib/db';
import { backupReminder, downloadBackup } from '@/lib/backup';
import { documentName } from '@/lib/labels';
import { formatMoney, type Currency } from '@/lib/money';
import { overview, summarize, type ByCurrency } from '@/lib/report';
import { useStore, useToday } from '@/lib/useStore';
import { Notice, StatusBadge } from '@/components/ui';

function Amounts({ v, className = '' }: { v: ByCurrency; className?: string }) {
  const parts = (Object.keys(v) as Currency[]).filter((c) => c === 'EUR' || v[c] !== 0);
  return (
    <span className={`amount ${className}`}>
      {parts.map((c, i) => <span key={c}>{i > 0 && <span className="text-faded"> + </span>}{formatMoney(v[c], c)}</span>)}
    </span>
  );
}

function Kpi({ label, children, hint, tone }: { label: string; children: React.ReactNode; hint?: React.ReactNode; tone?: 'alert' | 'good' }) {
  return (
    <div className="card p-4">
      <p className="eyebrow mb-2">{label}</p>
      <p className={`readout text-xl font-semibold sm:text-2xl ${tone === 'alert' ? 'text-margin' : tone === 'good' ? 'text-lime' : 'text-sheet'}`}>{children}</p>
      {hint ? <p className="mt-1 text-xs text-sepia">{hint}</p> : null}
    </div>
  );
}

export default function Dashboard() {
  const router = useRouter();
  const today = useToday();
  const store = useStore(() => ({ docs: listDocuments(), lines: linesByDocument(), settings: getSettings(), hasData: hasAnyData() }));
  const rows = useMemo(() => (store && today ? summarize(store.docs, store.lines, today) : null), [store, today]);

  if (!store || !rows) return <p className="text-sepia">Chargement…</p>;
  const o = overview(rows, today);
  const overdue = rows.filter((r) => r.status.key === 'retard').sort((a, b) => b.daysLate - a.daysLate).slice(0, 5);
  const recent = rows.slice(0, 6);
  const reminder = backupReminder(store.hasData, store.settings.last_backup_at, store.docs, today);
  const profileMissing = !store.settings.company_name.trim();

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h1 className="page-title mb-0">Tableau de bord</h1>
        <div className="flex gap-2 pb-1">
          <button onClick={() => router.push(`/documents/edit?id=${createDraft('facture')}`)} className="btn-primary">+ Facture</button>
          <button onClick={() => router.push(`/documents/edit?id=${createDraft('devis')}`)} className="btn-ghost">+ Devis</button>
        </div>
      </div>

      {profileMissing && (
        <Notice tone="warn">
          Commencez par renseigner votre société (nom, adresse, IBAN, logo) : <Link href="/settings" className="link">ouvrir les Réglages</Link>.
        </Notice>
      )}
      {reminder && (
        <Notice tone="warn">
          <span className="block">
            {reminder.never ? 'Aucune sauvegarde de vos données pour l’instant.' : `Dernière sauvegarde il y a ${reminder.days} jours`}
            {!reminder.never && (reminder.newDocs > 0
              ? `, ${reminder.newDocs} document${reminder.newDocs > 1 ? 's' : ''} créé${reminder.newDocs > 1 ? 's' : ''} depuis.`
              : '.')}{' '}
            Vos factures ne vivent que dans cet appareil.
          </span>
          <button type="button" className="link mt-1 text-left font-semibold" onClick={downloadBackup}>Télécharger une sauvegarde maintenant</button>
        </Notice>
      )}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Kpi label="À encaisser" hint="Factures envoyées non soldées"><Amounts v={o.outstanding} /></Kpi>
        <Kpi label="En retard" tone={o.overdueCount ? 'alert' : undefined}
          hint={o.overdueCount ? `${o.overdueCount} facture${o.overdueCount > 1 ? 's' : ''} échue${o.overdueCount > 1 ? 's' : ''}` : 'Aucune facture échue'}>
          <Amounts v={o.overdue} />
        </Kpi>
        <Kpi label="Encaissé ce mois" tone="good"><Amounts v={o.collectedThisMonth} /></Kpi>
        <Kpi label={`CA HT ${today.slice(0, 4)}`} hint={<Link href="/stats" className="link">Voir les statistiques</Link>}>
          <Amounts v={o.invoicedThisYear} />
        </Kpi>
      </div>

      {overdue.length > 0 && (
        <section>
          <p className="eyebrow mb-3">À relancer</p>
          <ul className="card divide-y divide-line">
            {overdue.map((r) => (
              <li key={r.doc.id} className="row-hover flex flex-wrap items-center justify-between gap-3 p-4">
                <Link href={`/documents/edit?id=${r.doc.id}`} className="min-w-0 flex-1">
                  <span className="link">{documentName(r.doc)}</span>
                  <span className="block text-sm text-sepia">{r.clientName || 'Sans client'} · échue depuis {r.daysLate} j</span>
                </Link>
                <span className="amount font-semibold text-margin">{formatMoney(r.balanceCents, r.doc.currency)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {o.pendingQuotes > 0 && (
        <p className="text-sm text-sepia">
          {o.pendingQuotes} devis en attente de réponse (<Amounts v={o.pendingQuotesAmount} /> HT) —{' '}
          <Link href="/documents" className="link">voir</Link>
        </p>
      )}

      <section>
        <p className="eyebrow mb-3">Derniers documents</p>
        <ul className="card divide-y divide-line">
          {recent.map((r) => (
            <li key={r.doc.id} className="row-hover flex flex-wrap items-center justify-between gap-3 p-4">
              <Link href={`/documents/edit?id=${r.doc.id}`} className="min-w-0 flex-1">
                <span className="link">{documentName(r.doc)}</span>
                <span className="block text-sm text-sepia">{r.clientName || 'Sans client'}</span>
              </Link>
              <span className="amount text-sm">{formatMoney(r.totals.totalTTCCents, r.doc.currency)}</span>
              <StatusBadge status={r.status} />
            </li>
          ))}
          {recent.length === 0 && (
            <li className="p-4 text-sm text-sepia">Aucun document pour l’instant — créez votre première facture.</li>
          )}
        </ul>
        {recent.length > 0 && (
          <div className="mt-4"><Link href="/documents" className="btn-ghost inline-block">Voir tous les documents</Link></div>
        )}
      </section>
    </div>
  );
}
