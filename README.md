# Facturation Wail

Application de facturation simple, en français et en anglais : factures, devis,
avoirs, suivi des paiements et statistiques. Elle s'installe sur iPhone et sur PC
comme une vraie appli, et fonctionne hors ligne.

**Adresse :** https://zopteer.github.io/facturation-wail/

## Ce que fait l'appli

- **Factures, devis, avoirs** : numérotation automatique par année (`2026-001`),
  devis transformé en facture en un clic, avoir total ou partiel.
- **30 modèles de PDF** (5 mises en page × 6 couleurs), au style des factures
  des grandes entreprises tech, avec votre logo et des polices modernes.
- **Français ou anglais, euros ou dollars**, choisis pour chaque document
  (`12,50 €` en français, `$1,234.56` en anglais).
- **Prestations** : quantité, unité, prix (avec une virgule ou un point), TVA
  et remise par ligne, remise globale, catalogue de prestations habituelles.
- **Paiements** : acomptes, paiements partiels, reste à payer, factures en retard,
  e-mail de relance pré-rempli.
- **Tableau de bord et statistiques** : à encaisser, en retard, encaissé,
  chiffre d'affaires mois par mois, meilleurs clients, export CSV pour Excel.
- **Partage** : envoi du PDF depuis l'iPhone (Mail, WhatsApp…) ou téléchargement.

## Où sont mes données ?

Uniquement **dans le navigateur de l'appareil** : rien n'est envoyé sur un serveur.
Pensez à télécharger une **sauvegarde** régulièrement (Réglages → Sauvegarde) :
elle sert aussi à passer vos données du PC à l'iPhone.

## Installer l'appli

- **iPhone** : ouvrir l'adresse dans Safari → bouton Partager → « Sur l'écran d'accueil ».
- **PC (Chrome / Edge)** : icône « Installer » dans la barre d'adresse.

## Pour les développeurs

Le code est dans [`facturation/`](facturation/) (Next.js, export statique) ;
voir [`facturation/README.md`](facturation/README.md). Chaque push sur `master`
publie le site sur GitHub Pages.
