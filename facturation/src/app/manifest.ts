import type { MetadataRoute } from 'next';

// Rend l'appli installable (« Ajouter à l'écran d'accueil » sur iPhone,
// « Installer » sur PC). Le chemin de base est celui de GitHub Pages.
const base = process.env.NEXT_PUBLIC_BASE_PATH || '';

export const dynamic = 'force-static';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Facturation Wail',
    short_name: 'Facturation',
    description: 'Factures, devis et suivi des paiements — fonctionne hors ligne.',
    lang: 'fr',
    id: `${base}/`,
    start_url: `${base}/`,
    scope: `${base}/`,
    display: 'standalone',
    background_color: '#070a14',
    theme_color: '#070a14',
    icons: [
      { src: `${base}/icon-192.png`, sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: `${base}/icon-512.png`, sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: `${base}/icon-512.png`, sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
}
