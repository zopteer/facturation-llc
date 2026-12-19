// Polices des PDF (licence SIL Open Font, voir public/fonts/) :
//   - Inter : texte (chiffres tabulaires intégrés → colonnes alignées) ;
//   - Geist Mono : chiffres et libellés du modèle « Tech » ;
//   - Instrument Serif : grands titres du modèle « Signature ».
// Réduites aux caractères latins (français, anglais, européens) pour rester
// légères sur iPhone ; mises en cache par le service worker (hors ligne).
import { Font } from '@react-pdf/renderer';

export const SANS = 'Inter';
export const MONO = 'GeistMono';
export const SERIF = 'InstrumentSerif';

export const FONT_FILES = [
  'inter-400.ttf', 'inter-500.ttf', 'inter-600.ttf', 'inter-700.ttf',
  'geist-mono-400.ttf', 'geist-mono-500.ttf', 'instrument-serif-400.ttf',
];

/** Dossier des polices : adresse du site (navigateur) ou chemin disque (tests). */
function fontDir(): string {
  if (typeof window === 'undefined' && typeof process !== 'undefined' && process.env.PDF_FONT_DIR) {
    return process.env.PDF_FONT_DIR;
  }
  return `${process.env.NEXT_PUBLIC_BASE_PATH || ''}/fonts`;
}

let registered = false;

export function registerPdfFonts(): void {
  if (registered) return;
  registered = true;
  const dir = fontDir();
  Font.register({
    family: SANS,
    fonts: [400, 500, 600, 700].map((w) => ({ src: `${dir}/inter-${w}.ttf`, fontWeight: w })),
  });
  Font.register({
    family: MONO,
    fonts: [400, 500].map((w) => ({ src: `${dir}/geist-mono-${w}.ttf`, fontWeight: w })),
  });
  Font.register({ family: SERIF, src: `${dir}/instrument-serif-400.ttf` });

  // Pas de césure automatique (« Ré-gion ») : seuls les mots très longs
  // (adresse e-mail, référence sans espace) sont coupés pour ne pas déborder.
  Font.registerHyphenationCallback((word) => {
    if (word.length <= 22) return [word];
    const parts: string[] = [];
    for (let i = 0; i < word.length; i += 12) parts.push(word.slice(i, i + 12));
    return parts;
  });
}
