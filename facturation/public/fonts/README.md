# Polices des PDF

Licence SIL Open Font License 1.1 (voir les fichiers `OFL-*.txt`).

| Fichier | Police | Source |
| --- | --- | --- |
| `inter-*.ttf` | Inter 4.0 (400, 500, 600, 700) | github.com/rsms/inter |
| `geist-mono-*.ttf` | Geist Mono (400, 500) | github.com/vercel/geist-font |
| `instrument-serif-400.ttf` | Instrument Serif | github.com/Instrument/instrument-serif |

Préparation (fontTools), pour rester légères et fiables dans les PDF :
- réduites aux caractères latins (français, anglais, langues d'Europe de l'Ouest et centrale) ;
- Inter : chiffres 0-9 à chasse fixe (colonnes de montants alignées) ;
- glyphes composites (é = e + accent) remplacés par des contours simples : sinon le
  moteur PDF peut perdre une lettre au copier-coller après un caractère accentué.
