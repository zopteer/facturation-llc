'use client';
import { Suspense, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import * as db from '@/lib/db';
import { addDays, daysBetween, formatDate } from '@/lib/dates';
import { balanceCents, displayStatus, docTotals, effectiveDueDate, paidCents } from '@/lib/finance';
import { PAYMENT_METHOD_LABELS, TYPE_LABELS, documentName } from '@/lib/labels';
import { mailtoUrl, reminderEmail, sendEmail } from '@/lib/messages';
import { CURRENCIES, formatMoney, formatPercent, lineTotalCents } from '@/lib/money';
import { downloadPdf, previewPdf, sharePdf } from '@/lib/pdfExport';
import { TEMPLATES } from '@/lib/templates';
import { useStore, useToday } from '@/lib/useStore';
import type { DocumentLineRow, DocumentRow, PaymentMethod } from '@/lib/types';
import { DecimalInput, Flash, Notice, StatusBadge, useFlash } from '@/components/ui';

const UNITS = ['h', 'heure', 'jour', 'demi-journée', 'semaine', 'mois', 'forfait', 'pièce', 'km', 'mot', 'page'];

function Icon({ d, size = 16 }: { d: string; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>
  );
}
const ICON = {
  up: 'M18 15l-6-6-6 6',
  down: 'M6 9l6 6 6-6',
  trash: 'M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6',
  star: 'M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z',
};

/* ------------------------------------------------------------------ */
/* Ligne de prestation                                                 */
/* ------------------------------------------------------------------ */

function LineEditor({ line, doc, index, count, onSaved }: {
  line: DocumentLineRow; doc: DocumentRow; index: number; count: number; onSaved: (msg: string) => void;
}) {
  const [showDetails, setShowDetails] = useState(!!line.details);
  const patch = (p: Partial<DocumentLineRow>) => db.updateLine(line.id, p);
  const total = lineTotalCents({ quantity: line.quantity, unitPriceCents: line.unit_price_cents, discountPercent: line.discount_percent });
  const small = 'mb-1 block text-[11px] uppercase tracking-wider text-faded';

  return (
    <div className="rounded-xl border border-line bg-white/[0.02] p-3">
      <div className="flex items-start gap-2">
        <input className="field flex-1" value={line.label} placeholder="Désignation (ex. Développement site web)"
          aria-label={`Désignation ligne ${index + 1}`} onChange={(e) => patch({ label: e.target.value })} />
        <div className="flex shrink-0 items-center gap-0.5 pt-1.5">
          <button type="button" className="rounded p-1.5 text-sepia hover:text-cyan disabled:opacity-30" disabled={index === 0}
            aria-label="Monter la ligne" onClick={() => db.moveLine(line.id, -1)}><Icon d={ICON.up} /></button>
          <button type="button" className="rounded p-1.5 text-sepia hover:text-cyan disabled:opacity-30" disabled={index === count - 1}
            aria-label="Descendre la ligne" onClick={() => db.moveLine(line.id, 1)}><Icon d={ICON.down} /></button>
          <button type="button" className="rounded p-1.5 text-sepia hover:text-margin" aria-label="Supprimer la ligne"
            onClick={() => {
              if (line.label || line.unit_price_cents) {
                if (!confirm(`Supprimer la ligne « ${line.label || 'sans titre'} » ?`)) return;
              }
              db.deleteLine(line.id);
            }}><Icon d={ICON.trash} /></button>
        </div>
      </div>
      {showDetails && (
        <textarea className="field mt-2 text-sm" rows={2} value={line.details}
          placeholder="Description détaillée (facultatif, imprimée sous la désignation)"
          aria-label="Description détaillée" onChange={(e) => patch({ details: e.target.value })} />
      )}
      <div className={`mt-2 grid grid-cols-2 items-end gap-2 ${doc.vat_na ? 'sm:grid-cols-[5.5rem_6.5rem_8rem_5.5rem_1fr]' : 'sm:grid-cols-[5.5rem_6.5rem_8rem_5rem_5.5rem_1fr]'}`}>
        <label><span className={small}>Quantité</span>
          <DecimalInput value={line.quantity} ariaLabel="Quantité" onChange={(n) => patch({ quantity: n })} />
        </label>
        <label><span className={small}>Unité</span>
          <input className="field" list="units" value={line.unit} placeholder="—" aria-label="Unité"
            onChange={(e) => patch({ unit: e.target.value })} />
        </label>
        <label><span className={small}>Prix unit. HT</span>
          <DecimalInput kind="money" value={line.unit_price_cents} ariaLabel="Prix unitaire HT"
            onChange={(n) => patch({ unit_price_cents: n })} />
        </label>
        {!doc.vat_na && (
          <label><span className={small}>TVA %</span>
            <DecimalInput value={line.vat_rate} max={100} ariaLabel="Taux de TVA" onChange={(n) => patch({ vat_rate: n })} />
          </label>
        )}
        <label><span className={small}>Remise %</span>
          <DecimalInput value={line.discount_percent} max={100} ariaLabel="Remise en %" onChange={(n) => patch({ discount_percent: n })} />
        </label>
        <div className="col-span-2 text-right sm:col-span-1">
          <span className={small}>Total HT</span>
          <span className="amount block whitespace-nowrap py-2 font-semibold">{formatMoney(total, doc.currency)}</span>
        </div>
      </div>
      <div className="mt-1 flex flex-wrap gap-x-4 text-xs">
        {!showDetails && <button type="button" className="link" onClick={() => setShowDetails(true)}>+ Description détaillée</button>}
        {line.label.trim() && (
          <button type="button" className="link inline-flex items-center gap-1 text-sepia" onClick={() => {
            db.saveCatalogItem({ label: line.label, details: line.details, unit: line.unit, unit_price_cents: line.unit_price_cents, vat_rate: line.vat_rate });
            onSaved(`« ${line.label} » ajouté au catalogue`);
          }}><Icon d={ICON.star} size={12} /> Enregistrer dans le catalogue</button>
        )}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Paiements                                                           */
/* ------------------------------------------------------------------ */

function PaymentsSection({ doc, total, credited, balance, today, onDone }: {
  doc: DocumentRow; total: number; credited: number; balance: number; today: string; onDone: (m: string) => void;
}) {
  const [date, setDate] = useState(today);
  const [amount, setAmount] = useState(balance);
  const [method, setMethod] = useState<PaymentMethod>('virement');
  const [note, setNote] = useState('');
  const money = (c: number) => formatMoney(c, doc.currency);
  const paid = paidCents(doc);
  const open = doc.status === 'envoyee';

  function add(e: React.FormEvent) {
    e.preventDefault();
    if (amount <= 0) { alert('Indiquez un montant.'); return; }
    if (amount > balance && !confirm(`Ce paiement (${money(amount)}) dépasse le reste à payer (${money(balance)}). L’enregistrer quand même ?`)) return;
    db.addPayment(doc.id, { date: date || today, amount_cents: amount, method, note });
    setNote('');
    onDone('Paiement enregistré');
  }

  return (
    <section id="paiements" className="card scroll-mt-24 p-5">
      <h2 className="eyebrow mb-4">Paiements reçus</h2>
      <div className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
        <div><p className="text-faded">Total</p><p className="amount">{money(total)}</p></div>
        <div><p className="text-faded">Déjà payé</p><p className="amount text-lime">{money(paid)}</p></div>
        <div><p className="text-faded">Avoirs</p><p className="amount">{money(credited)}</p></div>
        <div><p className="text-faded">Reste à payer</p><p className={`amount font-semibold ${balance > 0 ? 'text-margin' : 'text-lime'}`}>{money(balance)}</p></div>
      </div>
      {doc.payments.length > 0 && (
        <ul className="mt-4 divide-y divide-line rounded-lg border border-line">
          {[...doc.payments].sort((a, b) => (a.date < b.date ? -1 : 1)).map((p) => (
            <li key={p.id} className="flex items-center justify-between gap-3 p-3 text-sm">
              <span>
                <span className="amount">{formatDate(p.date)}</span>
                <span className="text-sepia"> · {PAYMENT_METHOD_LABELS[p.method]}{p.note ? ` · ${p.note}` : ''}</span>
              </span>
              <span className="flex items-center gap-3">
                <span className="amount font-semibold">{money(p.amount_cents)}</span>
                <button type="button" className="text-sepia hover:text-margin" aria-label="Supprimer ce paiement"
                  onClick={() => { if (confirm('Supprimer ce paiement ?')) { db.removePayment(doc.id, p.id); onDone('Paiement supprimé'); } }}>
                  <Icon d={ICON.trash} size={14} />
                </button>
              </span>
            </li>
          ))}
        </ul>
      )}
      {open && balance > 0 && (
        <form onSubmit={add} className="mt-4 grid grid-cols-2 items-end gap-2 sm:grid-cols-[9rem_8rem_8rem_1fr_auto]">
          <label className="text-xs text-faded">Date
            <input type="date" className="field amount mt-1" value={date || today} onChange={(e) => setDate(e.target.value)} />
          </label>
          <label className="text-xs text-faded">Montant
            <DecimalInput kind="money" value={amount} onChange={setAmount} className="field amount mt-1" />
          </label>
          <label className="text-xs text-faded">Moyen
            <select className="select mt-1" value={method} onChange={(e) => setMethod(e.target.value as PaymentMethod)}>
              {Object.entries(PAYMENT_METHOD_LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          </label>
          <label className="text-xs text-faded">Note
            <input className="field mt-1" value={note} placeholder="ex. acompte" onChange={(e) => setNote(e.target.value)} />
          </label>
          <button className="btn-primary col-span-2 sm:col-span-1">Ajouter</button>
        </form>
      )}
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Éditeur                                                             */
/* ------------------------------------------------------------------ */

function Editor() {
  const id = useSearchParams().get('id') ?? '';
  const router = useRouter();
  const today = useToday();
  const [flash, setFlash] = useFlash();
  const [busy, setBusy] = useState(false);
  const data = useStore(() => {
    const doc = db.getDocument(id);
    if (!doc) return { doc: null } as const;
    return {
      doc,
      lines: db.getLines(id),
      clients: db.listClients(),
      catalog: db.listCatalog(),
      settings: db.getSettings(),
      credited: doc.type === 'facture' ? db.creditedCents(id) : 0,
      related: db.relatedDocuments(doc),
    };
  }, id);
  if (!data) return <p className="text-sepia">Chargement…</p>;
  if (!data.doc) {
    return (
      <div className="mx-auto max-w-xl">
        <Notice tone="warn">Document introuvable. <Link href="/documents" className="link">Retour aux documents</Link></Notice>
      </div>
    );
  }

  const { doc, lines, clients, catalog, settings, credited, related } = data;
  const readOnly = doc.status !== 'brouillon';
  const totals = docTotals(doc, lines);
  const noVat = doc.vat_na || totals.vatGroups.every((g) => g.rate === 0);
  const balance = balanceCents(doc, totals.totalTTCCents, credited);
  const invoiced = related.some((r) => r.type === 'facture' && r.quote_id === doc.id && r.status !== 'annulee');
  const status = displayStatus(doc, { totalTTCCents: totals.totalTTCCents, creditedCents: credited, invoiced, today: today || doc.issue_date });
  const money = (c: number) => formatMoney(c, doc.currency);
  const patch = (p: Partial<DocumentRow>) => db.updateDocument(doc.id, p);
  const label = TYPE_LABELS[doc.type];

  async function run(task: () => Promise<unknown>) {
    setBusy(true);
    try { await task(); } catch (e) { alert(`Impossible de générer le PDF : ${(e as Error).message}`); } finally { setBusy(false); }
  }

  function finalize() {
    const printable = lines.filter((l) => l.label.trim() || l.unit_price_cents);
    if (!printable.length) { alert('Ajoutez au moins une ligne avant de finaliser.'); return; }
    if (!doc.client_id && !doc.client_snapshot?.company && !confirm('Aucun client n’est sélectionné. Finaliser quand même ?')) return;
    const thisDoc = { facture: 'cette facture', devis: 'ce devis', avoir: 'cet avoir' }[doc.type];
    if (!confirm(`Finaliser ${thisDoc} ? Un numéro définitif lui sera attribué et ${doc.type === 'facture' ? 'elle' : 'il'} ne sera plus modifiable (sauf déverrouillage).`)) return;
    db.sendDocument(doc.id);
    const fresh = db.getDocument(doc.id);
    setFlash(`${label} ${fresh?.numero ?? ''} finalisé${doc.type === 'facture' ? 'e' : ''} ✓`);
  }

  function share() {
    const email = sendEmail(doc, totals.totalTTCCents, settings);
    return run(() => sharePdf(doc, lines, { title: email.subject, text: email.body }, () => {
      window.location.href = mailtoUrl(email);
    }));
  }

  function remind() {
    const days = Math.max(0, daysBetween(effectiveDueDate(doc), today));
    const email = reminderEmail(doc, balance, settings, days);
    return run(() => sharePdf(doc, lines, { title: email.subject, text: email.body }, () => {
      window.location.href = mailtoUrl(email);
    }));
  }

  function selectClient(clientId: string) {
    const client = clients.find((c) => c.id === clientId);
    patch({
      client_id: client?.id ?? null,
      client_snapshot: client ? db.clientSnapshot(client) : {},
      ...(client?.default_currency ? { currency: client.default_currency } : {}),
      ...(client?.default_lang ? { lang: client.default_lang } : {}),
    });
  }

  function changeIssueDate(iso: string) {
    if (!iso) return;
    const delta = doc.due_date ? daysBetween(doc.issue_date, doc.due_date) : null;
    patch({ issue_date: iso, ...(delta !== null ? { due_date: addDays(iso, delta) } : {}) });
  }

  const dueChips = doc.type === 'devis' ? [15, 30, 60] : [15, 30, 45, 60];
  const btn = 'btn-ghost px-3 py-2 text-sm disabled:opacity-50';

  return (
    <div className="mx-auto max-w-4xl space-y-5 pb-28 sm:pb-0">
      <Flash message={flash} />
      <datalist id="units">{UNITS.map((u) => <option key={u} value={u} />)}</datalist>

      {/* En-tête + actions */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-3">
          <Link href="/documents" className="link text-sm">← Documents</Link>
          <span className="text-xs text-faded">Enregistrement automatique</span>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="font-display text-2xl sm:text-3xl">{documentName(doc)}</h1>
          <StatusBadge status={status} />
        </div>
        <div className="flex flex-wrap gap-2">
          {doc.status === 'brouillon' && (
            <button className="btn-primary px-4 py-2 text-sm" onClick={finalize}>Finaliser et numéroter</button>
          )}
          <button className={btn} disabled={busy} onClick={() => run(() => previewPdf(doc, lines))}>Aperçu</button>
          <button className={btn} disabled={busy} onClick={() => run(() => downloadPdf(doc, lines))}>{busy ? 'Génération…' : 'Télécharger le PDF'}</button>
          {doc.status !== 'brouillon' && <button className={btn} disabled={busy} onClick={share}>Envoyer / Partager</button>}
          {doc.type === 'facture' && doc.status === 'envoyee' && balance > 0 && (
            <>
              <button className={btn} onClick={() => { if (confirm(`Enregistrer un paiement de ${money(balance)} aujourd’hui ?`)) { db.markPaid(doc.id, today); setFlash('Facture payée ✓'); } }}>Marquer payée</button>
              <a href="#paiements" className={btn}>Paiement partiel</a>
              <button className={btn} disabled={busy} onClick={remind}>Relancer</button>
            </>
          )}
          {doc.type === 'devis' && doc.status !== 'brouillon' && !invoiced && doc.status !== 'refusee' && (
            <button className="btn-primary px-4 py-2 text-sm" onClick={() => router.push(`/documents/edit?id=${db.convertQuote(doc.id)}`)}>Accepté → créer la facture</button>
          )}
          {doc.type === 'devis' && doc.status === 'envoyee' && (
            <button className={btn} onClick={() => db.setStatus(doc.id, 'refusee')}>Marquer refusé</button>
          )}
          {doc.type === 'facture' && (doc.status === 'envoyee' || doc.status === 'payee') && (
            <button className={btn} onClick={() => {
              if (confirm('Créer un avoir ? Il reprend les lignes de la facture ; vous pourrez les ajuster avant de le finaliser.')) {
                router.push(`/documents/edit?id=${db.createCreditNote(doc.id)}`);
              }
            }}>Créer un avoir</button>
          )}
          {doc.status !== 'brouillon' && (
            <button className={btn} onClick={() => router.push(`/documents/edit?id=${db.duplicateDocument(doc.id)}`)}>Dupliquer</button>
          )}
          {doc.status !== 'brouillon' && doc.payments.length === 0
            && !(doc.type === 'facture' && (doc.status === 'payee' || doc.status === 'annulee')) && (
            <button className={btn} onClick={() => {
              if (confirm(`Déverrouiller pour modifier ? ${label} garde son numéro ${doc.numero}. Pensez à renvoyer la version corrigée à votre client.`)) {
                db.reopenDocument(doc.id);
              }
            }}>Modifier</button>
          )}
          {doc.type === 'facture' && doc.status === 'envoyee' && doc.payments.length === 0 && (
            <button className={`${btn} text-faded`} onClick={() => {
              if (confirm('Annuler cette facture ? Elle restera dans l’historique avec le statut « Annulée ». (En France, on émet plutôt un avoir.)')) db.setStatus(doc.id, 'annulee');
            }}>Annuler</button>
          )}
          {db.canDelete(doc) && (
            <button className={`${btn} text-margin`} onClick={() => {
              if (confirm('Supprimer définitivement ce brouillon ?')) { db.deleteDocument(doc.id); router.push('/documents'); }
            }}>Supprimer</button>
          )}
        </div>
      </div>

      {readOnly && (
        <Notice>
          {{ facture: 'Cette facture est finalisée', devis: 'Ce devis est finalisé', avoir: 'Cet avoir est finalisé' }[doc.type]} : son contenu est verrouillé
          (numéro {doc.numero}). La langue et le modèle du PDF restent modifiables.
          {doc.type === 'facture' && (doc.payments.length > 0 || doc.status === 'payee')
            ? ' Pour corriger une erreur après paiement, créez un avoir.'
            : doc.status !== 'annulee' ? ' Pour corriger une erreur, utilisez « Modifier ».' : ''}
        </Notice>
      )}
      {related.length > 0 && (
        <p className="text-sm text-sepia">
          Lié à :{' '}
          {related.map((r, i) => (
            <span key={r.id}>{i > 0 && ', '}<Link className="link" href={`/documents/edit?id=${r.id}`}>{documentName(r)}</Link></span>
          ))}
        </p>
      )}

      {doc.type === 'facture' && doc.status !== 'brouillon' && (
        <PaymentsSection key={`${doc.payments.length}-${balance}`} doc={doc} total={totals.totalTTCCents}
          credited={credited} balance={balance} today={today} onDone={setFlash} />
      )}

      <fieldset disabled={readOnly} className="space-y-5">
        {/* Client */}
        <section className="card p-5">
          <h2 className="eyebrow mb-4">Client</h2>
          <select className="select" value={doc.client_id ?? ''} onChange={(e) => selectClient(e.target.value)}>
            <option value="">— Choisir un client —</option>
            {clients.map((c) => <option key={c.id} value={c.id}>{db.clientDisplayName(c) || 'Client sans nom'}</option>)}
          </select>
          <p className="mt-2 text-xs text-faded">
            {clients.length === 0 ? 'Aucun client pour l’instant. ' : ''}
            <Link href="/clients" className="link">Gérer les clients</Link>
          </p>
        </section>

        {/* Dates & objet */}
        <section className="card p-5">
          <h2 className="eyebrow mb-4">Dates et objet</h2>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <label className="text-sm text-sepia">Date d’émission
              <input type="date" className="field amount mt-1" value={doc.issue_date} onChange={(e) => changeIssueDate(e.target.value)} />
            </label>
            {doc.type !== 'avoir' && (
              <div className="text-sm text-sepia">
                <label>{doc.type === 'devis' ? 'Valable jusqu’au' : 'Échéance de paiement'}
                  <input type="date" className="field amount mt-1" value={doc.due_date ?? ''} min={doc.issue_date}
                    disabled={doc.due_on_receipt}
                    onChange={(e) => patch({ due_date: e.target.value || null, due_on_receipt: false })} />
                </label>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {doc.type === 'facture' && (
                    <button type="button" className={`rounded-full border px-2.5 py-1 text-xs ${doc.due_on_receipt ? 'border-cyan text-cyan' : 'border-line hover:border-cyan'}`}
                      onClick={() => patch({ due_on_receipt: true, due_date: null })}>À réception</button>
                  )}
                  {dueChips.map((n) => {
                    const target = addDays(doc.issue_date, n);
                    const active = !doc.due_on_receipt && doc.due_date === target;
                    return (
                      <button key={n} type="button" className={`rounded-full border px-2.5 py-1 text-xs ${active ? 'border-cyan text-cyan' : 'border-line hover:border-cyan'}`}
                        onClick={() => patch({ due_date: target, due_on_receipt: false })}>{n} jours</button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
          <label className="mt-4 block text-sm text-sepia">Objet (facultatif)
            <input className="field mt-1" value={doc.subject} placeholder="ex. Refonte du site internet"
              onChange={(e) => patch({ subject: e.target.value })} />
          </label>
        </section>

        {/* Lignes */}
        <section className="card p-5">
          <h2 className="eyebrow mb-4">Prestations</h2>
          <div className="ledger space-y-2">
            {lines.map((l, i) => (
              <LineEditor key={l.id} line={l} doc={doc} index={i} count={lines.length} onSaved={setFlash} />
            ))}
            {lines.length === 0 && <p className="text-sm text-sepia">Aucune ligne.</p>}
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <button type="button" onClick={() => db.addLine(doc.id)} className="btn-ghost">+ Ajouter une ligne</button>
            {catalog.length > 0 ? (
              <select className="select w-auto text-sm" value="" aria-label="Ajouter depuis le catalogue"
                onChange={(e) => {
                  const item = catalog.find((c) => c.id === e.target.value);
                  if (!item) return;
                  const { id: _id, ...rest } = item;
                  db.addLine(doc.id, { ...rest, vat_rate: doc.vat_na ? 0 : item.vat_rate, quantity: 1 });
                }}>
                <option value="">+ Depuis le catalogue…</option>
                {catalog.map((c) => <option key={c.id} value={c.id}>{c.label} — {money(c.unit_price_cents)}</option>)}
              </select>
            ) : (
              <Link href="/catalogue" className="link text-sm">Créer un catalogue de prestations</Link>
            )}
          </div>

          {/* TVA & remise globale */}
          <div className="mt-5 grid grid-cols-1 gap-4 border-t border-line pt-4 sm:grid-cols-2">
            <div className="space-y-3">
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" className="accent-ledger" checked={doc.vat_na}
                  onChange={(e) => patch({ vat_na: e.target.checked })} />
                TVA non applicable
              </label>
              {!doc.vat_na && (
                <label className="block text-sm text-sepia">Taux de TVA pour toutes les lignes (%)
                  <div className="mt-1 flex gap-2">
                    <DecimalInput value={doc.vat_rate} max={100} onChange={(n) => { patch({ vat_rate: n }); db.setAllLinesVat(doc.id, n); }} />
                  </div>
                  <span className="mt-1 block text-xs text-faded">Vous pouvez ensuite changer le taux d’une ligne précise.</span>
                </label>
              )}
            </div>
            <div>
              <span className="text-sm text-sepia">Remise sur le total</span>
              <div className="mt-1 flex gap-2">
                <select className="select w-24 shrink-0" value={doc.discount_type} aria-label="Type de remise"
                  onChange={(e) => patch({ discount_type: e.target.value as DocumentRow['discount_type'], discount_value: 0 })}>
                  <option value="percent">%</option>
                  <option value="amount">{doc.currency === 'EUR' ? '€' : '$'}</option>
                </select>
                <DecimalInput kind={doc.discount_type === 'amount' ? 'money' : 'number'} value={doc.discount_value}
                  max={doc.discount_type === 'percent' ? 100 : undefined} ariaLabel="Valeur de la remise"
                  onChange={(n) => patch({ discount_value: n })} />
              </div>
            </div>
          </div>

          {/* Totaux */}
          <div className="mt-5 ml-auto w-full max-w-xs space-y-1 text-sm">
            {totals.discountCents > 0 && (
              <>
                <p className="flex justify-between text-sepia"><span>Sous-total HT</span><span className="amount">{money(totals.subtotalCents)}</span></p>
                <p className="flex justify-between text-sepia"><span>Remise{doc.discount_type === 'percent' ? ` (${formatPercent(doc.discount_value)})` : ''}</span><span className="amount">-{money(totals.discountCents)}</span></p>
              </>
            )}
            {!noVat && (
              <>
                <p className="flex justify-between text-sepia"><span>Total HT</span><span className="amount">{money(totals.totalHTCents)}</span></p>
                {totals.vatGroups.map((g) => (
                  <p key={g.rate} className="flex justify-between text-sepia"><span>TVA {formatPercent(g.rate)}</span><span className="amount">{money(g.vatCents)}</span></p>
                ))}
              </>
            )}
            <p className="ledger-row flex justify-between pb-1 font-semibold">
              <span>{noVat ? 'Total' : 'Total TTC'}</span>
              <span key={totals.totalTTCCents} className="total-pulse amount">{money(totals.totalTTCCents)}</span>
            </p>
          </div>
        </section>

        {/* Paiement & mentions */}
        <section className="card p-5">
          <h2 className="eyebrow mb-4">Paiement et mentions</h2>
          {doc.type === 'facture' && (
            <div className="mb-4 space-y-2">
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" className="accent-ledger" checked={doc.payment_transfer}
                  onChange={(e) => patch({ payment_transfer: e.target.checked })} />
                Virement {settings.iban ? `(IBAN ${settings.iban.slice(0, 9)}…)` : <Link href="/settings" className="link text-xs">— ajoutez votre IBAN dans Réglages</Link>}
              </label>
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" className="accent-ledger" checked={doc.payment_cheque}
                  onChange={(e) => patch({ payment_cheque: e.target.checked })} />
                Chèque accepté
              </label>
            </div>
          )}
          <label className="block text-sm text-sepia">Notes (imprimées sur le PDF)
            <textarea className="field mt-1" rows={2} value={doc.notes} placeholder="ex. Acompte de 30 % à la commande"
              onChange={(e) => patch({ notes: e.target.value })} />
          </label>
          <label className="mt-3 block text-sm text-sepia">Pied de page
            <input className="field mt-1" value={doc.footer} placeholder={settings.footer_default || 'ex. Merci pour votre confiance'}
              onChange={(e) => patch({ footer: e.target.value })} />
          </label>
        </section>
      </fieldset>

      {/* Présentation : toujours modifiable */}
      <section className="card p-5">
        <h2 className="eyebrow mb-4">Présentation du PDF</h2>
        <div className="mb-4 grid grid-cols-2 gap-3 sm:max-w-md">
          <label className="text-sm text-sepia">Langue
            <select className="select mt-1" value={doc.lang} onChange={(e) => patch({ lang: e.target.value as DocumentRow['lang'] })}>
              <option value="fr">Français</option>
              <option value="en">English</option>
            </select>
          </label>
          <label className="text-sm text-sepia">Devise
            <select className="select mt-1" value={doc.currency} disabled={readOnly}
              onChange={(e) => patch({ currency: e.target.value as DocumentRow['currency'] })}>
              {CURRENCIES.map((c) => <option key={c} value={c}>{c === 'EUR' ? '€ Euro' : '$ Dollar US'}</option>)}
            </select>
          </label>
        </div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {TEMPLATES.map((t) => (
            <button key={t.id} type="button" onClick={() => patch({ template: t.id })}
              className={`flex items-center gap-2 rounded-lg border p-2 text-left text-xs transition-colors ${doc.template === t.id ? 'border-cyan bg-[rgba(61,240,228,0.08)] font-semibold text-cyan' : 'border-line hover:border-sepia'}`}>
              <span className="h-4 w-4 shrink-0 rounded-full border border-line" style={{ backgroundColor: t.colors.accent }} />
              {t.label}
            </button>
          ))}
        </div>
      </section>

      {/* Récapitulatif collé en bas (mobile) */}
      <div className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-rail/95 px-4 py-3 backdrop-blur sm:hidden"
        style={{ paddingBottom: 'calc(0.75rem + env(safe-area-inset-bottom))' }}>
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <span className="eyebrow block">{balance > 0 && doc.payments.length ? 'Reste à payer' : noVat ? 'Total' : 'Total TTC'}</span>
            <span key={totals.totalTTCCents} className="total-pulse amount text-lg font-semibold text-sheet">
              {money(balance > 0 && doc.payments.length ? balance : totals.totalTTCCents)}
            </span>
          </div>
          {doc.status === 'brouillon' ? (
            <button className="btn-primary shrink-0 px-5 py-2.5" onClick={finalize}>Finaliser</button>
          ) : (
            <button className="btn-primary shrink-0 px-5 py-2.5" disabled={busy} onClick={share}>{busy ? '…' : 'Envoyer'}</button>
          )}
        </div>
      </div>
      {doc.type === 'facture' && doc.status === 'envoyee' && (
        <p className="text-xs text-faded">Échéance : {doc.due_on_receipt ? 'à réception' : formatDate(effectiveDueDate(doc))}</p>
      )}
    </div>
  );
}

export default function DocumentEditorPage() {
  return (
    <Suspense fallback={<p className="text-sepia">Chargement…</p>}>
      <Editor />
    </Suspense>
  );
}
