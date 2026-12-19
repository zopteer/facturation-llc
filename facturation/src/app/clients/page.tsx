'use client';
import { useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  EMPTY_CLIENT, clientDisplayName, createDraft, deleteClient, linesByDocument, listClients, listDocuments, saveClient,
} from '@/lib/db';
import { CURRENCIES, formatMoney, type Currency } from '@/lib/money';
import { summarize } from '@/lib/report';
import type { ClientRow } from '@/lib/types';
import { useStore, useToday } from '@/lib/useStore';
import { Flash, useFlash } from '@/components/ui';

type Form = Omit<ClientRow, 'id'>;
type TextKey = Exclude<keyof Form, 'default_currency' | 'default_lang'>;

const FIELDS: Array<{ key: TextKey; label: string; type?: string; wide?: boolean; mono?: boolean }> = [
  { key: 'company', label: 'Société (laisser vide pour un particulier)', wide: true },
  { key: 'first_name', label: 'Prénom' }, { key: 'last_name', label: 'Nom' },
  { key: 'address', label: 'Adresse', wide: true },
  { key: 'postal_code', label: 'Code postal' }, { key: 'city', label: 'Ville' },
  { key: 'country', label: 'Pays' },
  { key: 'email', label: 'E-mail', type: 'email' },
  { key: 'phone', label: 'Téléphone', type: 'tel' },
  { key: 'company_id', label: 'SIRET / SIREN / EIN', mono: true },
  { key: 'vat_number', label: 'N° de TVA intracommunautaire', mono: true },
];

const norm = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

interface ClientStats { count: number; invoiced: Partial<Record<Currency, number>>; outstanding: Partial<Record<Currency, number>> }

function amounts(v: Partial<Record<Currency, number>>): string {
  return (Object.entries(v) as Array<[Currency, number]>).filter(([, n]) => n !== 0)
    .map(([c, n]) => formatMoney(n, c)).join(' + ');
}

export default function ClientsPage() {
  const router = useRouter();
  const today = useToday();
  const store = useStore(() => ({ clients: listClients(), docs: listDocuments(), lines: linesByDocument() }));
  const [form, setForm] = useState<Form>(EMPTY_CLIENT);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [msg, flash] = useFlash();
  const formRef = useRef<HTMLFormElement>(null);

  const stats = useMemo(() => {
    const map = new Map<string, ClientStats>();
    if (!store || !today) return map;
    for (const r of summarize(store.docs, store.lines, today)) {
      const id = r.doc.client_id;
      if (!id || r.doc.status === 'brouillon' || r.doc.status === 'annulee' || r.doc.type === 'devis') continue;
      const s = map.get(id) ?? { count: 0, invoiced: {}, outstanding: {} };
      const c = r.doc.currency;
      const sign = r.doc.type === 'avoir' ? -1 : 1;
      s.invoiced[c] = (s.invoiced[c] ?? 0) + sign * r.totals.totalHTCents;
      if (r.doc.type === 'facture') {
        s.count++;
        s.outstanding[c] = (s.outstanding[c] ?? 0) + r.balanceCents;
      }
      map.set(id, s);
    }
    return map;
  }, [store, today]);

  if (!store) return <p className="text-sepia">Chargement…</p>;

  const q = norm(query.trim());
  const clients = q
    ? store.clients.filter((c) => norm([clientDisplayName(c), c.first_name, c.last_name, c.city, c.email, c.company_id].join(' ')).includes(q))
    : store.clients;

  function reset() { setForm(EMPTY_CLIENT); setEditingId(null); }

  function save(e: React.FormEvent) {
    e.preventDefault();
    if (!clientDisplayName(form)) { flash('Indiquez au moins un nom ou une société'); return; }
    saveClient(form, editingId);
    flash(editingId ? 'Client modifié ✓' : 'Client ajouté ✓');
    reset();
  }

  function edit(c: ClientRow) {
    const { id, ...rest } = c;
    setEditingId(id);
    setForm(rest);
    formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function remove(c: ClientRow) {
    if (!confirm(`Supprimer « ${clientDisplayName(c) || 'ce client'} » ? Les documents déjà émis conservent ses coordonnées.`)) return;
    deleteClient(c.id);
    if (editingId === c.id) reset();
  }

  function newDoc(c: ClientRow, type: 'facture' | 'devis') {
    router.push(`/documents/edit?id=${createDraft(type, { clientId: c.id })}`);
  }

  return (
    <div className="mx-auto max-w-3xl">
      <h1 className="page-title">Clients</h1>

      <form ref={formRef} onSubmit={save} className="card mb-8 grid scroll-mt-20 grid-cols-1 gap-4 p-5 sm:grid-cols-2">
        <p className="eyebrow sm:col-span-2">{editingId ? 'Modifier le client' : 'Nouveau client'}</p>
        {FIELDS.map(({ key, label, type, wide, mono }) => (
          <label key={key} className={`block text-sm text-sepia ${wide ? 'sm:col-span-2' : ''}`}>
            {label}
            <input className={`field mt-1 ${mono ? 'amount' : ''}`} type={type ?? 'text'} value={form[key]}
              autoComplete="off" onChange={(e) => setForm({ ...form, [key]: e.target.value })} />
          </label>
        ))}
        <label className="block text-sm text-sepia">
          Devise par défaut
          <select className="select mt-1" value={form.default_currency}
            onChange={(e) => setForm({ ...form, default_currency: e.target.value as Currency | '' })}>
            <option value="">Celle des réglages</option>
            {CURRENCIES.map((c) => <option key={c} value={c}>{c === 'EUR' ? 'Euro (€)' : 'Dollar US ($)'}</option>)}
          </select>
        </label>
        <label className="block text-sm text-sepia">
          Langue des documents
          <select className="select mt-1" value={form.default_lang}
            onChange={(e) => setForm({ ...form, default_lang: e.target.value as Form['default_lang'] })}>
            <option value="">Celle des réglages</option>
            <option value="fr">Français</option>
            <option value="en">Anglais</option>
          </select>
        </label>
        <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
          <button className="btn-primary">{editingId ? 'Enregistrer les modifications' : 'Ajouter le client'}</button>
          {editingId && <button type="button" className="link text-sm" onClick={reset}>Annuler</button>}
          <Flash message={msg} />
        </div>
      </form>

      {store.clients.length > 4 && (
        <input className="field mb-4" type="search" placeholder="Rechercher un client (nom, ville, e-mail…)"
          value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Rechercher un client" />
      )}

      <ul className="card divide-y divide-line">
        {clients.map((c) => {
          const s = stats.get(c.id);
          const due = s ? amounts(s.outstanding) : '';
          return (
            <li key={c.id} className={`row-hover p-4 ${editingId === c.id ? 'bg-white/5' : ''}`}>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-medium">{clientDisplayName(c) || 'Client sans nom'}</p>
                  <p className="text-sm text-sepia">
                    {[c.city, c.country].filter(Boolean).join(', ')}
                    {c.email && <>{c.city || c.country ? ' · ' : ''}{c.email}</>}
                  </p>
                  {s && s.count > 0 && (
                    <p className="mt-1 text-xs text-sepia">
                      {s.count} facture{s.count > 1 ? 's' : ''} · CA HT <span className="amount text-sheet">{amounts(s.invoiced) || formatMoney(0, 'EUR')}</span>
                      {due && <> · reste dû <span className="amount text-margin">{due}</span></>}
                    </p>
                  )}
                </div>
                <span className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
                  <button className="link" onClick={() => newDoc(c, 'facture')}>+ Facture</button>
                  <button className="link" onClick={() => newDoc(c, 'devis')}>+ Devis</button>
                  <button className="link" onClick={() => edit(c)}>Modifier</button>
                  <button className="link text-margin" onClick={() => remove(c)}>Supprimer</button>
                </span>
              </div>
            </li>
          );
        })}
        {store.clients.length === 0 && (
          <li className="p-4 text-sm text-sepia">Aucun client pour l’instant — ajoutez-en un ci-dessus.</li>
        )}
        {store.clients.length > 0 && clients.length === 0 && (
          <li className="p-4 text-sm text-sepia">Aucun client ne correspond à « {query} ».</li>
        )}
      </ul>
    </div>
  );
}
