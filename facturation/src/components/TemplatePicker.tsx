'use client';
// Choix du modèle de PDF : une couleur (pastilles) + une mise en page
// (vignettes de la vraie facture, générées par `npm run thumbnails`).
import { COLORS, LAYOUTS, getTemplate, templateId } from '@/lib/templates';

const BASE_PATH = process.env.NEXT_PUBLIC_BASE_PATH || '';

export function TemplatePicker({ value, onChange }: { value: string; onChange: (id: string) => void }) {
  const current = getTemplate(value);
  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-2" role="radiogroup" aria-label="Couleur du modèle">
        {COLORS.map((c) => {
          const selected = current.color.id === c.id;
          return (
            <button key={c.id} type="button" role="radio" aria-checked={selected} aria-label={c.label} title={c.label}
              onClick={() => onChange(templateId(current.layout, c.id))}
              className={`h-9 w-9 rounded-full border-2 transition-transform ${selected ? 'scale-110 border-cyan' : 'border-transparent hover:scale-105'}`}
              style={{ background: `linear-gradient(135deg, ${c.accent}, ${c.accent2})`, boxShadow: '0 0 0 1px rgba(255,255,255,0.18) inset' }} />
          );
        })}
        <span className="ml-1 text-sm text-sepia">{current.color.label}</span>
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5" role="radiogroup" aria-label="Mise en page">
        {LAYOUTS.map((l) => {
          const id = templateId(l.id, current.color.id);
          const selected = current.layout === l.id;
          return (
            <button key={l.id} type="button" role="radio" aria-checked={selected} onClick={() => onChange(id)}
              className={`rounded-xl border p-2 text-left transition-colors ${selected ? 'border-cyan bg-[rgba(61,240,228,0.08)]' : 'border-line hover:border-sepia'}`}>
              {/* eslint-disable-next-line @next/next/no-img-element -- site statique : images servies telles quelles */}
              <img src={`${BASE_PATH}/templates/${id}.jpg`} alt={`Aperçu du modèle ${l.label}`} width={360} height={509}
                loading="lazy" decoding="async"
                className="aspect-[1/1.414] w-full rounded-md bg-white object-cover object-top shadow-sm" />
              <span className={`mt-2 block text-sm font-semibold ${selected ? 'text-cyan' : 'text-sheet'}`}>{l.label}</span>
              <span className="block text-xs leading-snug text-faded">{l.description}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
