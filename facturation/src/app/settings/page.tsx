'use client';
import { useEffect, useRef, useState } from 'react';
import { useStore } from '@/lib/useStore';
import { getSettings, importData, saveSettings, StorageFullError } from '@/lib/db';
import { downloadBackup, isInstalledApp, isIos, requestPersistentStorage } from '@/lib/backup';
import { formatDate } from '@/lib/dates';
import { CURRENCIES } from '@/lib/money';
import { preloadPdf, previewSample } from '@/lib/pdfExport';
import { isSepaIban, isValidIban, normalizeIban } from '@/lib/sepaQr';
import { TemplatePicker } from '@/components/TemplatePicker';
import type { SettingsRow } from '@/lib/types';
import { DecimalInput, Flash, Notice, useFlash } from '@/components/ui';

type TextKey = {
  [K in keyof SettingsRow]: SettingsRow[K] extends string ? K : never
}[keyof SettingsRow];

const COMPANY: Array<{ key: TextKey; label: string; type?: string; wide?: boolean; mono?: boolean }> = [
  { key: 'company_name', label: 'Nom de la société (ou votre nom)', wide: true },
  { key: 'address', label: 'Adresse', wide: true },
  { key: 'postal_code', label: 'Code postal / État' }, { key: 'city', label: 'Ville' },
  { key: 'country', label: 'Pays' },
  { key: 'company_id', label: 'N° d’entreprise (EIN, SIRET…)', mono: true },
  { key: 'vat_number', label: 'N° de TVA (si vous en avez un)', mono: true },
  { key: 'email', label: 'E-mail', type: 'email' },
  { key: 'phone', label: 'Téléphone', type: 'tel' },
  { key: 'website', label: 'Site internet', type: 'url' },
];

/** Explique, d'après l'IBAN saisi, si le QR code apparaîtra sur les factures. */
function QrHint({ iban }: { iban: string }) {
  const value = normalizeIban(iban);
  let text: string;
  let ok = false;
  if (!value) text = 'Ajoutez votre IBAN ci-dessus pour que le QR code apparaisse.';
  else if (/^[A-Z]{2}\d{2}/.test(value) && !isValidIban(value)) {
    text = 'Cet IBAN semble contenir une erreur de frappe : vérifiez-le, sinon le QR code n’apparaîtra pas.';
  } else if (!isSepaIban(value)) {
    text = 'Le QR code ne fonctionne qu’avec un IBAN européen : il n’apparaîtra pas avec ce numéro de compte.';
  } else {
    ok = true;
    text = 'Le QR code apparaîtra sur vos factures en euros payables par virement, tant qu’elles ne sont pas payées.';
  }
  return (
    <p data-testid="qr-hint" className={`text-xs ${ok ? 'text-faded' : 'text-margin'}`}>{text}</p>
  );
}

/** Redimensionne le logo (max 600 × 240 px) pour garder un stockage léger. */
async function resizeLogo(file: File): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = () => reject(new Error('Image illisible'));
      i.src = url;
    });
    const scale = Math.min(1, 600 / img.naturalWidth, 240 / img.naturalHeight);
    const w = Math.max(1, Math.round(img.naturalWidth * scale));
    const h = Math.max(1, Math.round(img.naturalHeight * scale));
    const canvas = Object.assign(document.createElement('canvas'), { width: w, height: h });
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas indisponible');
    ctx.drawImage(img, 0, 0, w, h);
    const png = canvas.toDataURL('image/png');
    if (png.length < 250_000) return png;
    // Photo ou logo très détaillé : JPEG sur fond blanc, bien plus léger.
    ctx.globalCompositeOperation = 'destination-over';
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);
    return canvas.toDataURL('image/jpeg', 0.85);
  } finally {
    URL.revokeObjectURL(url);
  }
}

function Section({ id, title, children }: { id?: string; title: string; children: React.ReactNode }) {
  return (
    <section id={id} className="card scroll-mt-20 space-y-4 p-5">
      <p className="eyebrow">{title}</p>
      {children}
    </section>
  );
}

/** Le navigateur a-t-il promis de ne jamais effacer les données ? Et conseil iPhone. */
function StorageProtection() {
  const [state, setState] = useState<{ granted: boolean | null; iosBrowser: boolean } | null>(null);
  useEffect(() => {
    let alive = true;
    requestPersistentStorage().then((granted) => {
      if (alive) setState({ granted, iosBrowser: isIos() && !isInstalledApp() });
    });
    return () => { alive = false; };
  }, []);
  if (!state) return null;
  return (
    <div className="mb-3 space-y-2" data-testid="protection-stockage">
      {state.granted ? (
        <Notice>Protection activée : le navigateur s’est engagé à ne pas effacer vos données pour faire de la place.</Notice>
      ) : (
        <Notice tone="warn">
          Le navigateur n’a pas activé la protection de vos données : il pourrait les effacer s’il manque de place.
          Téléchargez une sauvegarde régulièrement.
        </Notice>
      )}
      {state.iosBrowser && (
        <Notice tone="warn">
          Sur iPhone, Safari peut effacer les données d’un site resté plusieurs jours sans être ouvert.
          Installez l’appli : bouton Partager, puis « Sur l’écran d’accueil ». L’appli installée a son propre
          stockage : téléchargez d’abord une sauvegarde ici, puis importez-la dans l’appli installée.
        </Notice>
      )}
    </div>
  );
}

export default function SettingsPage() {
  const stored = useStore(getSettings);
  // Modifications en cours (null = rien de modifié depuis le dernier enregistrement).
  const [draft, setDraft] = useState<SettingsRow | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, flash] = useFlash();
  const fileInput = useRef<HTMLInputElement>(null);
  const logoInput = useRef<HTMLInputElement>(null);
  useEffect(() => preloadPdf(), []); // pour « Aperçu » sans attente
  const settings = draft ?? stored;
  const dirty = draft !== null;

  // Prévient avant de quitter la page avec des modifications non enregistrées.
  useEffect(() => {
    if (!dirty) return;
    const h = (e: BeforeUnloadEvent) => { e.preventDefault(); };
    window.addEventListener('beforeunload', h);
    return () => window.removeEventListener('beforeunload', h);
  }, [dirty]);

  if (!settings) return <p className="text-sepia">Chargement…</p>;
  const s = settings;

  function set<K extends keyof SettingsRow>(key: K, value: SettingsRow[K]) {
    setDraft({ ...s, [key]: value });
  }

  function persist(next: SettingsRow, message = 'Réglages enregistrés ✓'): boolean {
    try {
      saveSettings(next);
      setDraft(null);
      flash(message);
      return true;
    } catch (err) {
      alert(err instanceof StorageFullError ? err.message : 'Enregistrement impossible.');
      return false;
    }
  }

  function save(e: React.FormEvent) {
    e.preventDefault();
    persist(s);
  }

  async function handleLogo(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/') || file.type === 'image/svg+xml') {
      alert('Choisissez une image PNG ou JPEG (le format SVG n’est pas pris en charge dans les PDF).');
      return;
    }
    try {
      const logo = await resizeLogo(file);
      persist({ ...s, logo }, 'Logo enregistré ✓');
    } catch {
      alert('Impossible de lire cette image.');
    }
  }

  function backup() {
    downloadBackup();
    setDraft((cur) => (cur ? { ...cur, last_backup_at: getSettings().last_backup_at } : cur));
    flash('Sauvegarde téléchargée ✓');
  }

  async function handleImport(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!confirm('Importer ce fichier remplacera toutes les données de cet appareil (factures, clients, réglages). Continuer ?')) return;
    try {
      const r = importData(await file.text());
      alert(`Import terminé : ${r.documents} document(s) et ${r.clients} client(s). La page va se recharger.`);
      window.location.reload();
    } catch (err) {
      alert(err instanceof StorageFullError ? err.message : 'Fichier invalide — rien n’a été modifié.');
    }
  }

  async function preview() {
    setBusy(true);
    try { await previewSample(s, s.default_template, s.default_lang); }
    catch { alert('Impossible de générer l’aperçu.'); }
    finally { setBusy(false); }
  }

  return (
    <div className="mx-auto max-w-2xl pb-24 sm:pb-0">
      <h1 className="page-title">Réglages</h1>
      <Flash message={msg} />

      <form onSubmit={save} className="space-y-6">
        <Section title="Votre société">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {COMPANY.map(({ key, label, type, wide, mono }) => (
              <label key={key} className={`block text-sm text-sepia ${wide ? 'sm:col-span-2' : ''}`}>
                {label}
                <input className={`field mt-1 ${mono ? 'amount' : ''}`} type={type ?? 'text'}
                  value={s[key] ?? ''} onChange={(e) => set(key, e.target.value)} />
              </label>
            ))}
          </div>
        </Section>

        <Section title="Logo">
          <div className="flex flex-wrap items-center gap-4">
            <div className="flex h-24 w-48 items-center justify-center rounded-lg border border-line bg-white p-2">
              {s.logo
                // eslint-disable-next-line @next/next/no-img-element
                ? <img src={s.logo} alt="Logo" className="max-h-full max-w-full object-contain" />
                : <span className="text-xs text-neutral-500">Aucun logo</span>}
            </div>
            <div className="flex flex-col gap-2">
              <button type="button" className="btn-ghost" onClick={() => logoInput.current?.click()}>
                {s.logo ? 'Changer le logo' : 'Ajouter un logo'}
              </button>
              {s.logo && (
                <button type="button" className="link text-left text-sm text-margin"
                  onClick={() => persist({ ...s, logo: '' }, 'Logo retiré')}>Retirer le logo</button>
              )}
              <input ref={logoInput} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={handleLogo} />
            </div>
          </div>
          <p className="text-xs text-faded">PNG ou JPEG. L’image est réduite automatiquement ; elle apparaît en haut de chaque PDF.</p>
        </Section>

        <Section title="Paiement">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <label className="block text-sm text-sepia sm:col-span-2">IBAN / numéro de compte
              <input className="field amount mt-1" value={s.iban} onChange={(e) => set('iban', e.target.value)} />
            </label>
            <label className="block text-sm text-sepia">BIC / SWIFT
              <input className="field amount mt-1" value={s.bic} onChange={(e) => set('bic', e.target.value)} />
            </label>
            <label className="block text-sm text-sepia sm:col-span-3">Autres moyens de paiement (une ligne chacun)
              <textarea className="field mt-1" rows={3} value={s.payment_other}
                placeholder={'ex. PayPal : contact@masociete.com\nZelle : +1 555 123 4567\nACH routing : 021000021'}
                onChange={(e) => set('payment_other', e.target.value)} />
            </label>
          </div>
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" className="accent-ledger mt-0.5" checked={s.payment_qr}
              onChange={(e) => set('payment_qr', e.target.checked)} />
            <span>QR code de paiement sur les factures en euros
              <span className="block text-xs text-faded">Votre client le scanne avec son appli bancaire : le virement se remplit tout seul (IBAN, montant, n° de facture).</span>
            </span>
          </label>
          {s.payment_qr && <QrHint iban={s.iban} />}
        </Section>

        <Section title="Valeurs par défaut des nouveaux documents">
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
            <label className="block text-sm text-sepia">Devise
              <select className="select mt-1" value={s.default_currency}
                onChange={(e) => set('default_currency', e.target.value as SettingsRow['default_currency'])}>
                {CURRENCIES.map((c) => <option key={c} value={c}>{c === 'EUR' ? '€ Euro' : '$ Dollar US'}</option>)}
              </select>
            </label>
            <label className="block text-sm text-sepia">Langue
              <select className="select mt-1" value={s.default_lang}
                onChange={(e) => set('default_lang', e.target.value as SettingsRow['default_lang'])}>
                <option value="fr">Français</option>
                <option value="en">English</option>
              </select>
            </label>
            <label className="block text-sm text-sepia">TVA par défaut %
              <span className="mt-1 block">
                <DecimalInput value={s.default_vat_rate} max={100} ariaLabel="TVA par défaut"
                  onChange={(n) => set('default_vat_rate', n)} />
              </span>
            </label>
            <label className="block text-sm text-sepia">Délai de paiement (jours)
              <span className="mt-1 block">
                <DecimalInput value={s.default_due_days} max={365} ariaLabel="Délai de paiement"
                  onChange={(n) => set('default_due_days', Math.round(n))} />
              </span>
            </label>
            <label className="block text-sm text-sepia">Validité des devis (jours)
              <span className="mt-1 block">
                <DecimalInput value={s.default_quote_days} max={365} ariaLabel="Validité des devis"
                  onChange={(n) => set('default_quote_days', Math.round(n))} />
              </span>
            </label>
          </div>
          <div>
            <p className="mb-2 text-sm text-sepia">Modèle de PDF</p>
            <TemplatePicker value={s.default_template} onChange={(id) => set('default_template', id)} />
          </div>
          <p className="text-xs text-faded">Délai 0 = paiement « à réception ». TVA 0 = pas de TVA (cas courant pour une LLC américaine).</p>
          <label className="block text-sm text-sepia">Pied de page
            <textarea className="field mt-1" rows={2} value={s.footer_default}
              placeholder="ex. Merci pour votre confiance !"
              onChange={(e) => set('footer_default', e.target.value)} />
          </label>
          <label className="block text-sm text-sepia">Mentions légales (imprimées en bas de chaque document)
            <textarea className="field mt-1" rows={2} value={s.legal_mentions}
              placeholder="ex. TVA non applicable, art. 293 B du CGI"
              onChange={(e) => set('legal_mentions', e.target.value)} />
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" className="accent-ledger" checked={s.late_penalty_enabled}
              onChange={(e) => set('late_penalty_enabled', e.target.checked)} />
            Afficher la mention de pénalités de retard sur les factures
          </label>
          <button type="button" className="btn-ghost" disabled={busy} onClick={preview}>
            {busy ? 'Génération…' : 'Aperçu d’une facture exemple'}
          </button>
        </Section>

        <div className="sticky bottom-0 z-10 -mx-1 flex items-center gap-3 rounded-xl border border-line bg-rail/95 p-3 backdrop-blur sm:static sm:border-0 sm:bg-transparent sm:p-0"
          style={{ paddingBottom: 'calc(0.75rem + env(safe-area-inset-bottom))' }}>
          <button className="btn-primary">Enregistrer</button>
          {dirty && <span className="text-sm text-sepia">Modifications non enregistrées</span>}
        </div>
      </form>

      <section id="sauvegarde" className="card mt-8 scroll-mt-20 p-5">
        <p className="eyebrow mb-2">Sauvegarde des données</p>
        <p className="mb-3 text-sm text-sepia">
          Vos données sont stockées uniquement dans ce navigateur. Téléchargez régulièrement une
          sauvegarde pour ne rien perdre, ou pour les transférer sur un autre appareil (PC ↔ iPhone).
        </p>
        <StorageProtection />
        <div className="mb-4">
          <Notice tone={s.last_backup_at ? 'info' : 'warn'}>
            {s.last_backup_at
              ? `Dernière sauvegarde : ${formatDate(s.last_backup_at.slice(0, 10))}`
              : 'Aucune sauvegarde téléchargée pour l’instant.'}
          </Notice>
        </div>
        <div className="flex flex-wrap gap-3">
          <button onClick={backup} className="btn-primary">Télécharger une sauvegarde</button>
          <button onClick={() => fileInput.current?.click()} className="btn-ghost">Importer une sauvegarde</button>
          <input ref={fileInput} type="file" accept="application/json,.json" hidden onChange={handleImport} />
        </div>
      </section>
    </div>
  );
}
