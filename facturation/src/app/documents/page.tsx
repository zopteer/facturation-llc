'use client';
import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { createDraft, linesByDocument, listDocuments, markPaid } from '@/lib/db';
import { formatDate } from '@/lib/dates';
import { documentName } from '@/lib/labels';
import { formatMoney } from '@/lib/money';
import { documentsCsv, summarize, type DocSummary } from '@/lib/report';
import { useStore, useToday } from '@/lib/useStore';
import type { DocumentType } from '@/lib/types';
import { StatusBadge } from '@/components/ui';

type StatusFilter = '' | 'brouillon' | 'a_encaisser' | 'retard' | 'payee' | 'devis_attente' | 'annulee';

const STATUS_FILTERS: Array<[StatusFilter, string]> = [
  ['', 'Tous les statuts'],
  ['a_encaisser', 'À encaisser'],
  ['retard', 'En retard'],
  ['payee', 'Payées'],
  ['brouillon', 'Brouillons'],
  ['devis_attente', 'Devis en attente'],
  ['annulee', 'Annulés'],
];

function matchesStatus(r: DocSummary, f: StatusFilter): boolean {
  switch (f) {
    case '': return true;
    case 'brouillon': return r.status.key === 'brouillon';
    case 'a_encaisser': return r.doc.type === 'facture' && r.balanceCents > 0;
    case 'retard': return r.status.key === 'retard';
    case 'payee': return r.status.key === 'payee';
    case 'devis_attente': return r.doc.type === 'devis' && (r.status.key === 'envoyee' || r.status.key === 'acceptee');
    case 'annulee': return r.status.key === 'annulee' || r.status.key === 'refusee';
  }
}

function normalize(s: string): string {
  return s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}

export default function DocumentsPage() {
  const router = useRouter();
  const today = useToday();
  const [typeFilter, setTypeFilter] = useState<'' | DocumentType>('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('');
  const [query, setQuery] = useState('');
  const store = useStore(() => ({ docs: listDocuments(), lines: linesByDocument() }));

  const rows = useMemo(() => {
    if (!store || !today) return null;
    return summarize(store.docs, store.lines, today);
  }, [store, today]);

  const filtered = useMemo(() => {
    if (!rows) return [];
    const q = normalize(query.trim());
    return rows.filter((r) =>
      (!typeFilter || r.doc.type === typeFilter)
      && matchesStatus(r, statusFilter)
      && (!q || normalize(`${r.doc.numero ?? ''} ${r.clientName} ${r.doc.subject}`).includes(q)));
  }, [rows, typeFilter, statusFilter, query]);

  function newDoc(type: DocumentType) {
    router.push(`/documents/edit?id=${createDraft(type)}`);
  }

  function exportCsv() {
    const blob = new Blob([documentsCsv(filtered)], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = Object.assign(document.createElement('a'), { href: url, download: `documents-${today}.csv` });
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  }

  return (
    <div className="mx-auto max-w-5xl pb-24 sm:pb-0">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <h1 className="page-title mb-0 flex-1">Documents</h1>
        <div className="hidden gap-2 pb-1 sm:flex">
          <button onClick={() => newDoc('facture')} className="btn-primary">+ Facture</button>
          <button onClick={() => newDoc('devis')} className="btn-ghost">+ Devis</button>
        </div>
      </div>

      <div className="mb-4 flex flex-wrap gap-2">
        <input className="field min-w-0 flex-1 sm:max-w-xs" type="search" placeholder="Rechercher (n°, client, objet)…"
          value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Rechercher" />
        <select className="select w-auto text-sm" value={typeFilter} aria-label="Type"
          onChange={(e) => setTypeFilter(e.target.value as '' | DocumentType)}>
          <option value="">Tous les types</option>
          <option value="facture">Factures</option>
          <option value="devis">Devis</option>
          <option value="avoir">Avoirs</option>
        </select>
        <select className="select w-auto text-sm" value={statusFilter} aria-label="Statut"
          onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}>
          {STATUS_FILTERS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
        <button className="btn-ghost text-sm" onClick={exportCsv} disabled={!filtered.length}>Exporter (CSV)</button>
      </div>

      <ul className="card divide-y divide-line">
        {rows === null && <li className="p-4 text-sm text-sepia">Chargement…</li>}
        {filtered.map((r) => (
          <li key={r.doc.id} className="row-hover flex flex-wrap items-center gap-x-4 gap-y-2 p-4">
            <Link href={`/documents/edit?id=${r.doc.id}`} className="min-w-44 flex-1">
              <span className="link font-medium">{documentName(r.doc)}</span>
              <span className="mt-1 block text-sm text-sepia">
                {r.clientName || 'Sans client'} · <span className="amount">{formatDate(r.doc.issue_date)}</span>
                {r.doc.subject ? <> · {r.doc.subject}</> : null}
              </span>
              {r.daysLate > 0 && <span className="mt-1 block text-xs text-margin">Échue depuis {r.daysLate} jour{r.daysLate > 1 ? 's' : ''}</span>}
            </Link>
            <span className="text-right">
              <span className="amount block font-semibold">{formatMoney(r.totals.totalTTCCents, r.doc.currency)}</span>
              {r.doc.type === 'facture' && r.balanceCents > 0 && r.balanceCents !== r.totals.totalTTCCents && (
                <span className="amount block text-xs text-sepia">reste {formatMoney(r.balanceCents, r.doc.currency)}</span>
              )}
            </span>
            <StatusBadge status={r.status} />
            {r.doc.type === 'facture' && r.doc.status === 'envoyee' && r.balanceCents > 0 && (
              <button className="link text-sm" onClick={() => {
                if (confirm(`Enregistrer le paiement de ${formatMoney(r.balanceCents, r.doc.currency)} aujourd’hui ?`)) markPaid(r.doc.id, today);
              }}>Marquer payée</button>
            )}
          </li>
        ))}
        {rows !== null && filtered.length === 0 && (
          <li className="p-4 text-sm text-sepia">
            {rows.length === 0 ? 'Aucun document — créez votre première facture ou votre premier devis.' : 'Aucun document ne correspond à ces filtres.'}
          </li>
        )}
      </ul>

      {/* Boutons flottants mobile */}
      <div className="fixed right-5 z-30 flex items-center gap-2 sm:hidden"
        style={{ bottom: 'calc(1.25rem + env(safe-area-inset-bottom))' }}>
        <button onClick={() => newDoc('devis')} aria-label="Nouveau devis"
          className="btn-ghost flex items-center gap-1.5 px-4 py-3 shadow-xl backdrop-blur"
          style={{ borderRadius: 999, background: 'rgba(14,20,36,0.9)' }}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true">
            <line x1="12" y1="5" x2="12" y2="19" /><line x1="5" y1="12" x2="19" y2="12" />
          </svg>
          Devis
        </button>
        <button onClick={() => newDoc('facture')} aria-label="Nouvelle facture"
          className="btn-primary flex items-center gap-1.5 px-5 py-3 shadow-xl" style={{ borderRadius: 999 }}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true">
            <line x1="12" y1="5" x2="12" y2="19" /><line x1="5" y1="12" x2="19" y2="12" />
          </svg>
          Facture
        </button>
      </div>
    </div>
  );
}
