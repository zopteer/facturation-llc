# Facturation Wail — code

Next.js (export statique, `output: 'export'`), React 19, Tailwind v4,
`@react-pdf/renderer` pour les PDF. Aucune base de données : tout est dans le
`localStorage` du navigateur (`src/lib/db.ts`).

## Commandes

```bash
npm install
npm run dev      # http://localhost:3000
npm test         # tests unitaires + rendu des 30 modèles de PDF (vitest)
npm run e2e      # parcours complets dans Chromium (Playwright, sur le site exporté)
npm run lint
npm run build    # export statique dans out/ (+ liste des fichiers pour le hors-ligne)
npm run thumbnails  # régénère les vignettes des modèles (public/templates/, nécessite pdftoppm)
```

`npm run e2e` construit le site avec le chemin de base `/facturation-wail`, puis le
sert comme GitHub Pages. Si Chromium est déjà installé ailleurs :
`PW_CHROMIUM=/chemin/vers/chromium npm run e2e`.

## Organisation

| Fichier | Rôle |
|---|---|
| `src/lib/db.ts` | Stockage, migration des anciennes données, numérotation, paiements, avoirs, sauvegarde |
| `src/lib/money.ts` | Montants en centimes, formatage FR/EN, saisie à virgule, totaux et TVA |
| `src/lib/finance.ts` | Reste à payer, échéance, statut affiché (en retard, partiel…) |
| `src/lib/pdfModel.ts` | Tous les textes du PDF, déjà formatés (commun aux 30 modèles) |
| `src/components/DocumentPdf.tsx` | Les 5 mises en page PDF |
| `src/lib/report.ts` | Tableau de bord, statistiques, export CSV |
| `src/lib/templates.ts` | Les 30 modèles (mise en page × couleur) et la conversion des anciens |
| `src/lib/pdfFonts.ts` | Polices des PDF (Inter, Geist Mono, Instrument Serif, dans `public/fonts/`) |
| `public/sw.js` | Service worker : tout le site en cache, appli utilisable hors ligne |
| `scripts/precache.mjs` | Après le build : écrit dans `out/sw.js` la liste des fichiers et la version |

## Déploiement

`.github/workflows/deploy-pages.yml` publie sur GitHub Pages à chaque push sur
`master`. Le chemin de base suit le nom du dépôt (`/${{ github.event.repository.name }}`).
