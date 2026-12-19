'use client';
import { useRef, useState } from 'react';
import { deleteCatalogItem, getSettings, listCatalog, saveCatalogItem } from '@/lib/db';
import { formatMoney, formatPercent } from '@/lib/money';
import type { CatalogItem } from '@/lib/types';
import { useStore } from '@/lib/useStore';
import { DecimalInput, Flash, Notice, useFlash } from '@/components/ui';

type Form = Omit<CatalogItem, 'id'>;
const EMPTY: Form = { label: '', details: '', unit: '', unit_price_cents: 0, vat_rate: 0 };
const UNITS = ['h', 'jour', 'pièce', 'forfait', 'mois', 'an', 'km', 'm²', 'lot'];

export default function CataloguePage() {
  const store = useStore(() => ({ items: listCatalog(), settings: getSettings() }));
  const [form, setForm] = useState<Form | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [msg, flash] = useFlash();
  const formRef = useRef<HTMLFormElement>(null);

  if (!store) return <p className="text-sepia">Chargement…</p>;
  const currency = store.settings.default_currency;
  const f = form ?? { ...EMPTY, vat_rate: store.settings.default_vat_rate };

  function reset() { setForm(null); setEditingId(null); }

  function save(e: React.FormEvent) {
    e.preventDefault();
    if (!f.label.trim()) { flash('Indiquez une désignation'); return; }
    saveCatalogItem({ ...f, label: f.label.trim() }, editingId);
    flash(editingId ? 'Article modifié ✓' : 'Article ajouté ✓');
    reset();
  }

  function edit(item: CatalogItem) {
    const { id, ...rest } = item;
    setEditingId(id);
    setForm(rest);
    formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function remove(item: CatalogItem) {
    if (!confirm(`Supprimer « ${item.label} » du catalogue ? Les documents existants ne changent pas.`)) return;
    deleteCatalogItem(item.id);
    if (editingId === item.id) reset();
  }

  return (
    <div className="mx-auto max-w-3xl">
      <h1 className="page-title">Catalogue</h1>
      <div className="mb-6">
        <Notice>
          Enregistrez ici vos prestations et produits habituels : dans une facture ou un devis,
          « Ajouter depuis le catalogue » remplit la ligne en un clic.
        </Notice>
      </div>

      <form ref={formRef} onSubmit={save} className="card mb-8 grid scroll-mt-20 grid-cols-2 gap-4 p-5 sm:grid-cols-4">
        <p className="eyebrow col-span-2 sm:col-span-4">{editingId ? 'Modifier l’article' : 'Nouvel article'}</p>
        <label className="col-span-2 block text-sm text-sepia sm:col-span-4">
          Désignation
          <input className="field mt-1" value={f.label} placeholder="ex. Création de site vitrine"
            onChange={(e) => setForm({ ...f, label: e.target.value })} />
        </label>
        <label className="col-span-2 block text-sm text-sepia sm:col-span-4">
          Description détaillée (facultatif)
          <textarea className="field mt-1" rows={2} value={f.details}
            onChange={(e) => setForm({ ...f, details: e.target.value })} />
        </label>
        <label className="block text-sm text-sepia">
          Prix unitaire HT
          <span className="mt-1 block">
            <DecimalInput kind="money" value={f.unit_price_cents} ariaLabel="Prix unitaire HT"
              onChange={(n) => setForm({ ...f, unit_price_cents: n })} />
          </span>
        </label>
        <label className="block text-sm text-sepia">
          Unité
          <input className="field mt-1" list="catalog-units" value={f.unit} placeholder="h, jour…"
            onChange={(e) => setForm({ ...f, unit: e.target.value })} />
          <datalist id="catalog-units">{UNITS.map((u) => <option key={u} value={u} />)}</datalist>
        </label>
        <label className="block text-sm text-sepia">
          TVA %
          <span className="mt-1 block">
            <DecimalInput value={f.vat_rate} max={100} ariaLabel="Taux de TVA"
              onChange={(n) => setForm({ ...f, vat_rate: n })} />
          </span>
        </label>
        <div className="col-span-2 flex flex-wrap items-center gap-3 sm:col-span-4">
          <button className="btn-primary">{editingId ? 'Enregistrer' : 'Ajouter au catalogue'}</button>
          {(editingId || form) && <button type="button" className="link text-sm" onClick={reset}>Annuler</button>}
          <Flash message={msg} />
        </div>
      </form>

      <ul className="card divide-y divide-line">
        {store.items.map((item) => (
          <li key={item.id} className={`row-hover flex flex-wrap items-start justify-between gap-3 p-4 ${editingId === item.id ? 'bg-white/5' : ''}`}>
            <div className="min-w-0 flex-1">
              <p className="font-medium">{item.label}</p>
              {item.details && <p className="line-clamp-2 text-sm text-sepia">{item.details}</p>}
              <p className="mt-1 text-sm">
                <span className="amount">{formatMoney(item.unit_price_cents, currency)}</span>
                {item.unit && <span className="text-sepia"> / {item.unit}</span>}
                <span className="text-sepia"> · TVA {formatPercent(item.vat_rate)}</span>
              </p>
            </div>
            <span className="flex gap-4 text-sm">
              <button className="link" onClick={() => edit(item)}>Modifier</button>
              <button className="link text-margin" onClick={() => remove(item)}>Supprimer</button>
            </span>
          </li>
        ))}
        {store.items.length === 0 && (
          <li className="p-4 text-sm text-sepia">Catalogue vide pour l’instant.</li>
        )}
      </ul>
    </div>
  );
}
