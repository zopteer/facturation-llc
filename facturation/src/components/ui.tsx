'use client';
// Petits composants d'interface réutilisés partout.
import { useEffect, useRef, useState } from 'react';
import { centsToInput, formatNumber, parseDecimal, parseMoneyToCents } from '@/lib/money';
import type { DisplayStatus } from '@/lib/finance';
import { stampClass } from '@/lib/labels';

/**
 * Champ numérique qui accepte la virgule (clavier français / iPhone) :
 * le texte saisi est conservé tel quel pendant la frappe (on peut vider
 * le champ, taper « 12, » …) et la valeur est envoyée dès qu'elle est valide.
 */
export function DecimalInput({
  value, onChange, kind = 'number', className = 'field amount', placeholder, ariaLabel, disabled, min = 0, max,
}: {
  value: number;
  onChange: (n: number) => void;
  /** money : la valeur est en centimes. */
  kind?: 'number' | 'money';
  className?: string;
  placeholder?: string;
  ariaLabel?: string;
  disabled?: boolean;
  min?: number;
  max?: number;
}) {
  const display = (v: number) => (kind === 'money' ? centsToInput(v) : v ? formatNumber(v, 'fr').replace(/\u00A0/g, ' ') : '');
  const [text, setText] = useState(() => display(value));
  const focused = useRef(false);

  // Resynchronise si la valeur change ailleurs (et pas pendant la frappe).
  useEffect(() => {
    if (!focused.current) setText(display(value));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, kind]);

  function handle(raw: string) {
    setText(raw);
    if (!raw.trim()) { onChange(0); return; }
    const parsed = kind === 'money' ? parseMoneyToCents(raw) : parseDecimal(raw);
    if (parsed === null) return;
    let v = parsed;
    if (min !== undefined) v = Math.max(min, v);
    if (max !== undefined) v = Math.min(max, v);
    onChange(v);
  }

  return (
    <input type="text" inputMode="decimal" autoComplete="off" className={className}
      value={text} placeholder={placeholder ?? (kind === 'money' ? '0,00' : '0')} aria-label={ariaLabel}
      disabled={disabled}
      onFocus={(e) => { focused.current = true; e.currentTarget.select(); }}
      onBlur={() => { focused.current = false; setText(display(value)); }}
      onChange={(e) => handle(e.target.value)} />
  );
}

export function StatusBadge({ status }: { status: DisplayStatus }) {
  return <span className={stampClass(status.key)}>{status.label}</span>;
}

/** Bandeau d'information discret. */
export function Notice({ children, tone = 'info' }: { children: React.ReactNode; tone?: 'info' | 'warn' }) {
  return (
    <p className={`card border-l-2 p-3 text-sm text-sepia ${tone === 'warn' ? 'border-l-margin' : 'border-l-cyan'}`}>
      {children}
    </p>
  );
}

/** Petit message éphémère (« Enregistré ✓ », « Paiement ajouté »…). */
export function useFlash(): [string, (msg: string) => void] {
  const [msg, setMsg] = useState('');
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const flash = (m: string) => {
    setMsg(m);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setMsg(''), 2500);
  };
  return [msg, flash];
}

export function Flash({ message }: { message: string }) {
  if (!message) return null;
  return (
    <div role="status" className="fixed left-1/2 top-4 z-50 -translate-x-1/2 rounded-full border border-cyan/50 bg-rail/95 px-4 py-2 text-sm text-cyan shadow-xl backdrop-blur"
      style={{ top: 'calc(1rem + env(safe-area-inset-top))' }}>
      {message}
    </div>
  );
}
