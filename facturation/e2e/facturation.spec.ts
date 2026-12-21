// Parcours complets dans un vrai navigateur : réglages, clients, catalogue,
// factures (prix « 12,50 », suppression de ligne), paiements, devis, avoirs,
// PDF (texte vérifié), export CSV, hors ligne et affichage iPhone (rien ne dépasse).
import { readFileSync } from 'node:fs';
import { devices, expect, test, type Page } from '@playwright/test';

const YEAR = new Date().getFullYear();
/** Les montants utilisent des espaces insécables : on les normalise pour comparer. */
const norm = (t: string) => t.replace(/[\u00A0\u202F]/g, ' ');
const mainText = async (page: Page) => norm(await page.locator('main').innerText());

async function pdfText(path: string): Promise<string> {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const doc = await pdfjs.getDocument({ data: new Uint8Array(readFileSync(path)), verbosity: 0 }).promise;
  let text = '';
  for (let i = 1; i <= doc.numPages; i++) {
    const content = await (await doc.getPage(i)).getTextContent();
    text += content.items.map((it) => ('str' in it ? it.str : '')).join(' ') + '\n';
  }
  return norm(text);
}

async function downloadPdf(page: Page) {
  const [dl] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Télécharger le PDF' }).first().click(),
  ]);
  return { name: dl.suggestedFilename(), text: await pdfText((await dl.path())!) };
}

test.beforeEach(async ({ page }) => {
  page.on('dialog', (d) => d.accept()); // confirmations (« Finaliser ? »…)
  page.on('pageerror', (e) => { throw e; });
});

test('facture en euros : saisie à virgule, lignes, catalogue, paiement partiel, PDF et CSV', async ({ page }) => {
  await page.goto('settings/');
  await page.getByLabel('Nom de la société (ou votre nom)').fill('Wail Consulting LLC');
  await page.getByLabel('IBAN / numéro de compte').fill('FR76 3000 6000 0112 3456 7890 189');
  await page.getByRole('button', { name: 'Enregistrer', exact: true }).click();
  await expect(page.getByText('Réglages enregistrés')).toBeVisible();

  await page.goto('clients/');
  await page.getByLabel('Société (laisser vide pour un particulier)').fill('Acme SARL');
  await page.getByLabel('Ville').fill('Paris');
  await page.getByRole('button', { name: 'Ajouter le client' }).click();
  await expect(page.getByText('Acme SARL')).toBeVisible();

  await page.goto('catalogue/');
  await page.getByLabel('Désignation').fill('Audit SEO');
  await page.getByLabel('Prix unitaire HT').fill('450');
  await page.getByLabel('Unité').fill('jour');
  await page.getByLabel('Taux de TVA').fill('20');
  await page.getByRole('button', { name: 'Ajouter au catalogue' }).click();
  await expect(page.locator('li', { hasText: 'Audit SEO' })).toContainText('450,00');

  await page.goto('./');
  await page.getByRole('button', { name: '+ Facture' }).click();
  await page.waitForURL(/documents\/edit/);
  await page.getByRole('combobox').first().selectOption({ label: 'Acme SARL' });
  await page.getByLabel('Désignation ligne 1').fill('Développement');
  await page.getByLabel('Quantité').first().fill('3');

  // Le prix accepte la virgule, peut être vidé, et « 12.5 » devient « 12,50 ».
  const price = page.getByLabel('Prix unitaire HT').first();
  await price.fill('12,50');
  await page.getByLabel('Désignation ligne 1').click();
  await expect(price).toHaveValue('12,50');
  await price.fill('');
  await expect(price).toHaveValue('');
  await price.fill('12.5');
  await page.getByLabel('Désignation ligne 1').click();
  await expect(price).toHaveValue('12,50');

  // Ajouter puis supprimer une ligne.
  await page.getByRole('button', { name: '+ Ajouter une ligne' }).click();
  await page.getByLabel('Désignation ligne 2').fill('Ligne à supprimer');
  await page.getByRole('button', { name: 'Supprimer la ligne' }).nth(1).click();
  await expect(page.getByLabel(/Désignation ligne/)).toHaveCount(1);

  // Ligne depuis le catalogue (TVA 20 %).
  await page.getByLabel('Ajouter depuis le catalogue').selectOption({ index: 1 });
  await expect(page.getByLabel('Désignation ligne 2')).toHaveValue('Audit SEO');
  expect(await mainText(page)).toContain('487,50 €'); // HT
  expect(await mainText(page)).toContain('577,50 €'); // TTC

  await page.getByRole('button', { name: 'Finaliser et numéroter' }).click();
  await expect(page.getByRole('heading', { name: `Facture ${YEAR}-001` })).toBeVisible();

  // Acompte de 100 €.
  await page.locator('#paiements').getByLabel('Montant').fill('100');
  await page.locator('#paiements').getByRole('button', { name: 'Ajouter' }).click();
  await expect(page.getByText('Paiement partiel', { exact: true }).first()).toBeVisible();
  expect(norm(await page.locator('#paiements').innerText())).toContain('477,50 €');

  const pdf = await downloadPdf(page);
  expect(pdf.name).toBe(`Facture-${YEAR}-001-Acme-SARL.pdf`);
  for (const s of ['Wail Consulting LLC', 'Acme SARL', `${YEAR}-001`, '12,50 €', '37,50 €', '450,00 €', '577,50 €', '477,50 €', 'FR76 3000']) {
    expect(pdf.text).toContain(s);
  }
  expect(pdf.text).not.toContain('Ligne à supprimer');
  expect(pdf.text).not.toMatch(/12\.5\b/);
  expect(pdf.text).toContain('Scannez ce code'); // QR de paiement (facture en euros)

  await page.goto('documents/');
  expect(await mainText(page)).toContain('577,50 €');
  const [csv] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Exporter (CSV)' }).click()]);
  const csvText = readFileSync((await csv.path())!, 'utf8');
  expect(csvText.charCodeAt(0)).toBe(0xfeff); // Excel reconnaît les accents
  expect(csvText).toContain('577,50');

  await page.goto('./');
  const dash = await mainText(page);
  expect(dash).toContain('477,50 €'); // à encaisser
  expect(dash).toContain('100,00 €'); // encaissé ce mois

  await page.goto('stats/');
  await expect(page.locator('svg[role="img"]')).toBeVisible();
  await page.locator('svg[role="img"] rect[role="button"]').last().hover();
  await expect(page.getByRole('status').filter({ hasText: 'Encaissé' })).toBeVisible();
});

test('client américain : devis → facture → avoir, en anglais et en dollars', async ({ page }) => {
  await page.goto('clients/');
  await page.getByLabel('Société (laisser vide pour un particulier)').fill('Globex Inc');
  await page.getByLabel('Devise par défaut').selectOption('USD');
  await page.getByLabel('Langue des documents').selectOption('en');
  await page.getByRole('button', { name: 'Ajouter le client' }).click();
  await page.locator('li', { hasText: 'Globex Inc' }).getByRole('button', { name: '+ Devis' }).click();
  await page.waitForURL(/edit/);

  await page.getByLabel('Désignation ligne 1').fill('Consulting');
  await page.getByLabel('Quantité').first().fill('2');
  await page.getByLabel('Prix unitaire HT').first().fill('1234,56');
  await page.getByLabel('Désignation ligne 1').click();
  await page.getByRole('button', { name: 'Finaliser et numéroter' }).click();
  await expect(page.getByRole('heading', { name: `Devis ${YEAR}-001` })).toBeVisible();

  let pdf = await downloadPdf(page);
  expect(pdf.name).toMatch(/^Quote-/);
  expect(pdf.text).toContain('$1,234.56');
  expect(pdf.text).toContain('$2,469.12');
  expect(pdf.text).not.toContain('€');
  expect(pdf.text).not.toMatch(/VAT 0/); // pas de TVA : un seul « Total »

  await page.getByRole('button', { name: 'Accepté → créer la facture' }).click();
  await page.getByRole('button', { name: 'Finaliser et numéroter' }).click();
  await expect(page.getByRole('heading', { name: `Facture ${YEAR}-001` })).toBeVisible();
  pdf = await downloadPdf(page);
  expect(pdf.name).toMatch(/^Invoice-/);
  expect(pdf.text).toContain(`quote ${YEAR}-001`);

  await page.getByRole('button', { name: 'Créer un avoir' }).click();
  await page.waitForURL(/edit/);
  await page.getByLabel('Quantité').first().fill('1');
  await page.getByLabel('Désignation ligne 1').click();
  await page.getByRole('button', { name: 'Finaliser et numéroter' }).click();
  await expect(page.getByRole('heading', { name: `Avoir ${YEAR}-001` })).toBeVisible();
  pdf = await downloadPdf(page);
  expect(pdf.name).toMatch(/^Credit-note-/);

  await page.goto('documents/');
  expect(await mainText(page)).toMatch(/reste\s+1 234,56 \$/); // facture : 2 469,12 $ − avoir 1 234,56 $
});

test('l’appli s’ouvre hors ligne une fois installée', async ({ page, context }) => {
  await page.goto('./');
  await page.evaluate(() => navigator.serviceWorker.ready);
  for (const p of ['./', 'documents/', 'stats/']) await page.goto(p);
  await context.setOffline(true);
  for (const p of ['./', 'documents/', 'stats/']) {
    await page.goto(p);
    await expect(page.locator('h1').first()).toBeVisible();
  }
  await context.setOffline(false);
});

test('hors ligne dès la première visite : client, facture et PDF', async ({ page, context }) => {
  await page.goto('./');
  await page.evaluate(() => navigator.serviceWorker.ready); // tout le site est alors en cache
  await context.setOffline(true);

  await page.goto('clients/'); // page jamais ouverte en ligne
  await page.getByLabel('Société (laisser vide pour un particulier)').fill('Hors Ligne SAS');
  await page.getByRole('button', { name: 'Ajouter le client' }).click();
  await page.locator('li', { hasText: 'Hors Ligne SAS' }).getByRole('button', { name: '+ Facture' }).click();
  await page.waitForURL(/edit/);
  await page.getByLabel('Désignation ligne 1').fill('Audit');
  await page.getByLabel('Prix unitaire HT').first().fill('800');
  await page.getByLabel('Désignation ligne 1').click();
  await page.reload(); // facture rouverte sans réseau

  await expect(page.getByLabel('Désignation ligne 1')).toHaveValue('Audit');
  const [dl] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Télécharger le PDF' }).click(),
  ]);
  const file = (await dl.path())!;
  const text = await pdfText(file);
  expect(text).toContain('Hors Ligne SAS');
  expect(text).toContain('800,00 €');
  expect(readFileSync(file).toString('latin1')).toContain('+Inter'); // police moderne intégrée

  await page.goto('settings/'); // vignettes des modèles disponibles hors ligne
  const img = page.getByRole('radiogroup', { name: 'Mise en page' }).locator('img').last();
  await img.scrollIntoViewIfNeeded();
  await expect.poll(() => img.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth > 0)).toBe(true);
  await context.setOffline(false);
});

test('aperçu du PDF : s’ouvre dans un nouvel onglet (facture et exemple des réglages)', async ({ page, context }) => {
  // Le moteur PDF est chargé à la demande : l'onglet doit quand même s'ouvrir
  // dès le clic (sinon bloqué comme pop-up), puis recevoir le PDF.
  const pdfOpens = async (button: string) => {
    const [tab] = await Promise.all([context.waitForEvent('page'), page.getByRole('button', { name: button }).click()]);
    // Navigateur avec lecteur PDF : l'onglet affiche le PDF (adresse blob:).
    // Sans lecteur PDF (navigateur sans écran des tests GitHub) : l'onglet télécharge le PDF.
    const never = new Promise<string>(() => {});
    const outcome = await Promise.race([
      tab.waitForURL(/^blob:/).then(() => 'affiché', () => never),
      tab.waitForEvent('download').then(async (d) => {
        const head = readFileSync((await d.path())!).subarray(0, 5).toString('latin1');
        return head === '%PDF-' ? 'téléchargé' : `fichier inattendu (${head})`;
      }, () => never),
    ]);
    expect(['affiché', 'téléchargé']).toContain(outcome);
    if (!tab.isClosed()) await tab.close();
  };
  await page.goto('clients/');
  await page.getByLabel('Société (laisser vide pour un particulier)').fill('Aperçu SARL');
  await page.getByRole('button', { name: 'Ajouter le client' }).click();
  await page.locator('li', { hasText: 'Aperçu SARL' }).getByRole('button', { name: '+ Facture' }).click();
  await page.waitForURL(/edit/);
  await pdfOpens('Aperçu'); // clic immédiat, moteur pas encore préchargé
  await page.goto('settings/');
  await pdfOpens('Aperçu d’une facture exemple');
});

test('sauvegarde : rappel, téléchargement en un clic, puis import sur un autre appareil', async ({ page, browser }) => {
  await page.goto('clients/');
  await page.getByLabel('Société (laisser vide pour un particulier)').fill('Sauvegarde SAS');
  await page.getByRole('button', { name: 'Ajouter le client' }).click();
  await page.locator('li', { hasText: 'Sauvegarde SAS' }).getByRole('button', { name: '+ Facture' }).click();
  await page.waitForURL(/edit/);
  await page.getByLabel('Désignation ligne 1').fill('Mission de conseil');
  await page.getByLabel('Désignation ligne 1').blur();

  await page.goto('./');
  await expect(page.getByText('Aucune sauvegarde de vos données')).toBeVisible();
  const [dl] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Télécharger une sauvegarde maintenant' }).click(),
  ]);
  expect(dl.suggestedFilename()).toMatch(/^facturation-wail-sauvegarde-\d{4}-\d{2}-\d{2}\.json$/);
  const file = (await dl.path())!;
  expect(readFileSync(file, 'utf8')).toContain('Mission de conseil');
  await expect(page.getByText('Aucune sauvegarde de vos données')).toBeHidden(); // rappel levé

  // « Autre appareil » : navigateur vierge, on importe le fichier.
  const other = await browser.newContext();
  const page2 = await other.newPage();
  page2.on('dialog', (d) => d.accept());
  await page2.goto('settings/');
  await expect(page2.getByLabel('Nom de la société (ou votre nom)')).toBeVisible(); // page prête
  // L'appli confirme l'import puis recharge la page : on attend les deux avant d'aller plus loin.
  const imported = page2.waitForEvent('dialog', (d) => d.message().startsWith('Import terminé'));
  await page2.locator('#sauvegarde input[type="file"]').setInputFiles(file);
  await imported;
  await page2.waitForEvent('load');
  await page2.goto('documents/');
  await expect(page2.locator('main')).toContainText('Sauvegarde SAS');
  await other.close();
});

test('protection des données : état affiché dans les réglages', async ({ page }) => {
  // Navigateur qui accorde la protection.
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'storage', {
      configurable: true,
      value: { persisted: async () => false, persist: async () => true, estimate: async () => ({}) },
    });
  });
  await page.goto('settings/');
  await expect(page.getByTestId('protection-stockage')).toContainText('Protection activée');
  await expect(page.getByTestId('protection-stockage')).not.toContainText('écran d’accueil'); // pas sur ordinateur
});

test('QR code de paiement : option et vérification de l’IBAN dans les réglages', async ({ page }) => {
  await page.goto('settings/');
  const option = page.getByRole('checkbox', { name: /QR code de paiement/ });
  const hint = page.getByTestId('qr-hint');
  const iban = page.getByLabel('IBAN / numéro de compte');
  await expect(option).toBeChecked(); // activé par défaut
  await expect(hint).toContainText('Ajoutez votre IBAN');
  await iban.fill('FR76 3000 6000 0112 3456 7890 188');
  await expect(hint).toContainText('erreur de frappe');
  await iban.fill('021000021 123456789');
  await expect(hint).toContainText('IBAN européen');
  await iban.fill('fr76 3000 6000 0112 3456 7890 189');
  await expect(hint).toContainText('Le QR code apparaîtra');
  await option.uncheck();
  await expect(hint).toBeHidden();
  await page.getByRole('button', { name: 'Enregistrer', exact: true }).click();
  await page.reload();
  await expect(page.getByRole('checkbox', { name: /QR code de paiement/ })).not.toBeChecked();
});

test('choix du modèle : aperçus visibles et choix enregistré', async ({ page }) => {
  await page.goto('settings/');
  const layouts = page.getByRole('radiogroup', { name: 'Mise en page' });
  await expect(layouts.getByRole('radio')).toHaveCount(5);
  for (const img of await layouts.locator('img').all()) {
    await img.scrollIntoViewIfNeeded(); // images chargées à l'affichage
    await expect.poll(() => img.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth > 0)).toBe(true);
  }
  await layouts.getByRole('radio', { name: /Signature/ }).click();
  await page.getByRole('radiogroup', { name: 'Couleur du modèle' }).getByRole('radio', { name: 'Émeraude' }).click();
  await page.getByRole('button', { name: 'Enregistrer', exact: true }).click();
  await page.reload();
  await expect(page.getByRole('radiogroup', { name: 'Mise en page' }).getByRole('radio', { name: /Signature/ })).toBeChecked();
  await expect(page.getByRole('radiogroup', { name: 'Couleur du modèle' }).getByRole('radio', { name: 'Émeraude' })).toBeChecked();
});

// Dimensions et tactile d'un iPhone, rendu par Chromium.
const { defaultBrowserType: _webkit, ...iPhone } = devices['iPhone 13'];

/** Ce qui dépasse sur le côté : de sa carte, ou de l'écran (hors zones qui défilent exprès). */
async function sticksOut(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const vw = document.documentElement.clientWidth;
    const out: string[] = [];
    if (document.documentElement.scrollWidth > vw) out.push(`la page défile de côté (${document.documentElement.scrollWidth - vw} px)`);
    for (const el of document.querySelectorAll<HTMLElement>('main *')) {
      const r = el.getBoundingClientRect();
      if (r.width < 2 || r.height < 2) continue;
      let scrolls = false;
      for (let a = el.parentElement; a && !a.classList.contains('card'); a = a.parentElement) {
        if (/auto|scroll/.test(getComputedStyle(a).overflowX)) { scrolls = true; break; }
      }
      if (scrolls) continue;
      const card = el.parentElement?.closest('.card');
      const box = card ? card.getBoundingClientRect() : { left: 0, right: vw };
      if (r.right > box.right + 0.5 || r.left < box.left - 0.5) {
        const name = (el.getAttribute('aria-label') || el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 40);
        out.push(`${el.tagName.toLowerCase()} « ${name} » : ${Math.round(r.left)}→${Math.round(r.right)}, cadre ${Math.round(box.left)}→${Math.round(box.right)}`);
      }
    }
    return out;
  });
}

test.describe('iPhone', () => {
  test.use(iPhone);
  for (const p of ['./', 'documents/', 'clients/', 'catalogue/', 'stats/', 'settings/']) {
    test(`rien ne dépasse sur le côté : ${p}`, async ({ page }) => {
      await page.goto(p);
      await expect(page.locator('h1').first()).toBeVisible();
      expect(await sticksOut(page)).toEqual([]);
    });
  }

  test('Safari sur iPhone : conseil d’installer l’appli pour protéger les données', async ({ page }) => {
    await page.goto('settings/');
    await expect(page.getByTestId('protection-stockage')).toContainText('Sur l’écran d’accueil');
  });

  test('rien ne dépasse sur le côté : facture remplie (brouillon, puis finalisée)', async ({ page }) => {
    await page.goto('catalogue/');
    await page.getByLabel('Désignation').fill('Développement');
    await page.getByLabel('Prix unitaire HT').fill('80');
    await page.getByRole('button', { name: 'Ajouter au catalogue' }).click();
    await page.goto('clients/');
    await page.getByLabel('Société (laisser vide pour un particulier)').fill('Établissements Durand & Fils');
    await page.getByRole('button', { name: 'Ajouter le client' }).click();
    await page.locator('li', { hasText: 'Établissements Durand' }).getByRole('button', { name: '+ Facture' }).click();
    await page.waitForURL(/edit/);
    await page.getByLabel('Désignation ligne 1').fill('Refonte complète du site internet');
    await page.getByLabel('Prix unitaire HT').first().fill('1234,56');
    await page.getByLabel('Valeur de la remise').fill('10');
    await page.getByLabel('Désignation ligne 1').click();
    expect(await sticksOut(page)).toEqual([]);

    await page.getByRole('button', { name: /^Finaliser/ }).first().click();
    await expect(page.getByRole('heading', { name: `Facture ${YEAR}-001` })).toBeVisible();
    expect(await sticksOut(page)).toEqual([]);
    for (const p of ['./', 'documents/', 'clients/', 'catalogue/', 'stats/']) {
      await page.goto(p);
      await expect(page.locator('h1').first()).toBeVisible();
      expect(await sticksOut(page), p).toEqual([]);
    }
  });
});
