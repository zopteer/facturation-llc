// Modèles de PDF : une mise en page × une couleur.
// Inspirés des factures des grandes entreprises tech de 2025-2026 :
// fond blanc, typographie Inter, montant à payer mis en avant,
// filets fins, encadrés arrondis, une seule couleur d'accent.

export type TemplateLayout = 'essentiel' | 'carte' | 'impact' | 'tech' | 'signature';

export interface LayoutInfo {
  id: TemplateLayout;
  label: string;
  description: string;
}

export interface TemplateColor {
  id: string;
  label: string;
  /** Couleur d'accent : texte sur blanc ET fond sous du texte blanc (contraste ≥ 4,5:1). */
  accent: string;
  /** Fin du dégradé (modèle Impact), plus foncée : le texte blanc reste lisible partout. */
  accent2: string;
  /** Teinte très claire pour les fonds (l'accent reste lisible dessus). */
  tint: string;
}

export interface InvoiceTemplate {
  id: string;
  label: string;
  layout: TemplateLayout;
  color: TemplateColor;
}

export const LAYOUTS: LayoutInfo[] = [
  { id: 'essentiel', label: 'Essentiel', description: 'Sobre et net : le montant dû en avant, rien de superflu.' },
  { id: 'carte', label: 'Carte', description: 'Encadrés arrondis et résumé en haut, façon appli bancaire.' },
  { id: 'impact', label: 'Impact', description: 'Grand bandeau en dégradé avec le montant en très gros.' },
  { id: 'tech', label: 'Tech', description: 'Grille fine et chiffres à chasse fixe, style start-up.' },
  { id: 'signature', label: 'Signature', description: 'Grand titre à empattements, style magazine.' },
];

export const COLORS: TemplateColor[] = [
  { id: 'noir', label: 'Noir', accent: '#0B0B0F', accent2: '#3F3F46', tint: '#F4F4F5' },
  { id: 'indigo', label: 'Indigo', accent: '#4F46E5', accent2: '#6D28D9', tint: '#EEF2FF' },
  { id: 'bleu', label: 'Bleu', accent: '#1D4ED8', accent2: '#155E75', tint: '#EFF6FF' },
  { id: 'emeraude', label: 'Émeraude', accent: '#047857', accent2: '#115E59', tint: '#ECFDF5' },
  { id: 'violet', label: 'Violet', accent: '#6D28D9', accent2: '#86198F', tint: '#F5F3FF' },
  { id: 'corail', label: 'Corail', accent: '#C2410C', accent2: '#9F1239', tint: '#FFF7ED' },
];

export const DEFAULT_TEMPLATE = 'essentiel-indigo';

export const TEMPLATES: InvoiceTemplate[] = LAYOUTS.flatMap((l) => COLORS.map((c) => ({
  id: `${l.id}-${c.id}`,
  label: `${l.label} · ${c.label}`,
  layout: l.id,
  color: c,
})));

/** Anciens modèles (avant 2026-12) → équivalent moderne le plus proche. */
const OLD_LAYOUT: Record<string, TemplateLayout> = {
  moderne: 'essentiel', minimal: 'essentiel', bandeau: 'impact', laterale: 'carte', elegant: 'signature',
};
const OLD_COLOR: Record<string, string> = {
  noir: 'noir', creme: 'noir', sepia: 'noir', taupe: 'noir', bleu: 'bleu', ardoise: 'emeraude',
  vert: 'emeraude', bordeaux: 'corail', rouge: 'corail', prune: 'violet',
};

/** Identifiant valide : inchangé, converti depuis un ancien modèle, ou modèle par défaut. */
export function normalizeTemplateId(id: string | null | undefined): string {
  if (id && TEMPLATES.some((t) => t.id === id)) return id;
  const [layout, color] = String(id ?? '').split('-');
  if (OLD_LAYOUT[layout] && OLD_COLOR[color]) return `${OLD_LAYOUT[layout]}-${OLD_COLOR[color]}`;
  return DEFAULT_TEMPLATE;
}

export function getTemplate(id: string | null | undefined): InvoiceTemplate {
  const norm = normalizeTemplateId(id);
  return TEMPLATES.find((t) => t.id === norm) ?? TEMPLATES[0];
}

export function templateId(layout: TemplateLayout, color: string): string {
  return normalizeTemplateId(`${layout}-${color}`);
}
