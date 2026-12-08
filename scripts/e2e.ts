// Test de bout en bout dans un vrai Chrome sur le fichier unique (file://).
// Vérifie le parcours complet ET qu'aucune requête réseau n'est tentée.
// Usage : npm run build:single && npm run e2e   (CHROME_PATH pour choisir le navigateur)

import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { extname, join, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright-core';

const file = resolve('dist-single/filtre-ia.html');
if (!existsSync(file)) throw new Error('Lancez d\'abord : npm run build:single');

const candidates = [process.env['CHROME_PATH'], '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'];
const executablePath = candidates.find((p): p is string => !!p && existsSync(p));

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webmanifest': 'application/manifest+json',
};

/** Petit serveur statique sur dist/, pour tester la version « site web » (PWA). */
function serveDist(): Promise<{ url: string; close: () => void; hits: string[] }> {
  const root = resolve('dist');
  const hits: string[] = [];
  const server = createServer((req, res) => {
    const pathname = decodeURIComponent((req.url ?? '/').split('?')[0] ?? '/');
    hits.push(pathname);
    let file = resolve(join(root, pathname === '/' ? 'index.html' : pathname));
    if (!file.startsWith(root + sep) && file !== root) file = '';
    if (!file || !existsSync(file) || !statSync(file).isFile()) {
      res.writeHead(404).end('not found');
      return;
    }
    res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' }).end(readFileSync(file));
  });
  return new Promise((done) => {
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address() as AddressInfo;
      done({ url: `http://127.0.0.1:${port}/`, close: () => server.close(), hits });
    });
  });
}

const failures: string[] = [];
const check = (ok: boolean, label: string): void => {
  console.log(`${ok ? 'OK  ' : 'FAIL'} ${label}`);
  if (!ok) failures.push(label);
};

const browser = await chromium.launch(executablePath ? { executablePath } : {});
try {
  const context = await browser.newContext({ viewport: { width: 420, height: 900 }, acceptDownloads: true, locale: 'fr-FR' });
  const requests: string[] = [];
  const problems: string[] = [];
  await context.route('**/*', (route) => {
    const url = route.request().url();
    requests.push(url);
    return url.startsWith('file://') || url.startsWith('data:') || url.startsWith('blob:') ? route.continue() : route.abort();
  });
  await context.addInitScript(() => {
    document.addEventListener('securitypolicyviolation', (e) => console.error('CSP violation: ' + e.violatedDirective));
  });
  const page = await context.newPage();
  page.on('console', (m) => m.type() === 'error' && problems.push(m.text()));
  page.on('pageerror', (e) => problems.push(String(e)));

  await page.goto(pathToFileURL(file).href);
  check((await page.title()) === 'Filtre IA', 'la page se charge depuis file://');
  check((await page.locator('.banner').textContent())?.includes('pas de garantie absolue') === true, 'bandeau d\'avertissement visible');

  const original =
    'Bonjour, écrire à jean.dupont@example.com ou au 06 12 34 56 78. IBAN FR76 3000 6000 0112 3456 7890 189. Serveur 192.168.1.14.';
  await page.fill('#input', original);
  await page.click('#analyze');
  check((await page.locator('#counter').textContent()) === '4 éléments masqués', '4 éléments détectés');
  await page.click('#validate');
  const cleaned = await page.inputValue('#cleaned');
  check(!/jean\.dupont|06 12|FR76|192\.168/.test(cleaned), 'aucune donnée sensible dans le texte nettoyé');
  check(/\[EMAIL_1\].*\[TEL_1\].*\[IBAN_1\].*\[IP_1\]/.test(cleaned), 'jetons attendus présents');

  await page.fill('#reply', cleaned.replace('Bonjour', 'Salut'));
  await page.click('#restore');
  check((await page.inputValue('#restored')) === original.replace('Bonjour', 'Salut'), 'restauration exacte');

  // Annuaire : ajout puis export (téléchargement local).
  await page.click('#directory summary');
  await page.fill('#dir-term', 'Dupont SA');
  await page.click('#dir-add');
  const [download] = await Promise.all([page.waitForEvent('download'), page.click('#dir-export-json')]);
  check(download.suggestedFilename() === 'annuaire.json', 'export JSON de l\'annuaire');

  // Session chiffrée : enregistrer puis recharger la page et recharger la session.
  await page.click('#session summary');
  await page.fill('#passphrase', 'phrase de passe e2e');
  await page.click('#session-save');
  await page.waitForFunction(() => document.getElementById('session-status')?.textContent?.includes('enregistrée'), null, { timeout: 15000 });
  await page.reload();
  await page.click('#session summary');
  await page.fill('#passphrase', 'phrase de passe e2e');
  await page.click('#session-load');
  await page.waitForFunction(() => document.getElementById('session-status')?.textContent?.includes('chargée'), null, { timeout: 15000 });
  await page.fill('#reply', 'Contact : [EMAIL_1]');
  await page.click('#restore');
  check((await page.inputValue('#restored')) === 'Contact : jean.dupont@example.com', 'session chiffrée rechargée après rechargement de la page');
  check((await page.inputValue('#restored')).length > 0, 'restauration depuis la session rechargée');

  const external = requests.filter((u) => !u.startsWith('file://') && !u.startsWith('data:') && !u.startsWith('blob:'));
  check(external.length === 0, `aucune requête réseau (${requests.length} requêtes locales)`);
  check(problems.length === 0, `aucune erreur console ni violation CSP${problems.length ? ' : ' + problems.join(' | ') : ''}`);

  // Langue du navigateur anglaise : interface et jetons en anglais.
  const en = await browser.newContext({ locale: 'en-US' });
  const enPage = await en.newPage();
  await enPage.goto(pathToFileURL(file).href);
  check((await enPage.textContent('#analyze')) === 'Analyze', 'interface en anglais avec un navigateur anglais');
  await enPage.fill('#input', 'Call 415-555-2671 or 07911 123456, SSN 123-45-6789, NI AB123456C');
  await enPage.click('#analyze');
  await enPage.click('#validate');
  check(
    (await enPage.inputValue('#cleaned')) === 'Call [PHONE_1] or [PHONE_2], SSN [SSN_1], NI [NINO_1]',
    'détecteurs US/UK et jetons anglais',
  );
  await enPage.selectOption('#lang', 'fr');
  check((await enPage.textContent('#analyze')) === 'Analyser', 'changement de langue à chaud');

  // Version « site web » (dist/) : installable et utilisable hors ligne grâce au service worker.
  if (!existsSync(resolve('dist/sw.js'))) throw new Error('dist/sw.js absent : lancez npm run build:single');
  const site = await serveDist();
  try {
    // Contexte persistant (non privé) : Chrome refuse toute installation en navigation privée.
    const profile = mkdtempSync(join(tmpdir(), 'filtre-ia-e2e-'));
    const pwa = await chromium.launchPersistentContext(profile, { locale: 'fr-FR', ...(executablePath ? { executablePath } : {}) });
    const pwaProblems: string[] = [];
    const pwaPage = await pwa.newPage();
    pwaPage.on('console', (m) => m.type() === 'error' && pwaProblems.push(m.text()));
    pwaPage.on('pageerror', (e) => pwaProblems.push(String(e)));
    await pwa.addInitScript(() => {
      document.addEventListener('securitypolicyviolation', (e) => console.error('CSP violation: ' + e.violatedDirective));
    });
    await pwaPage.goto(site.url);
    await pwaPage.evaluate(() => navigator.serviceWorker.ready.then(() => true));
    check(true, 'service worker enregistré et actif');

    const manifest = (await (await pwaPage.request.get(site.url + 'manifest.webmanifest')).json()) as { name: string; icons: unknown[] };
    check(manifest.name === 'Filtre IA' && manifest.icons.length >= 3, 'manifeste lu avec ses icônes');
    check((await pwaPage.locator('link[rel="manifest"]').count()) === 1, 'page liée au manifeste');

    // Chrome lui-même juge si la page est installable (manifeste, icônes, service worker).
    const cdp = await pwa.newCDPSession(pwaPage);
    const installability = (await cdp.send('Page.getInstallabilityErrors')) as { installabilityErrors: { errorId: string }[] };
    const errorIds = installability.installabilityErrors.map((e) => e.errorId);
    check(errorIds.length === 0, `Chrome juge la page installable${errorIds.length ? ' (erreurs : ' + errorIds.join(', ') + ')' : ''}`);

    const cached = await pwaPage.evaluate(async () => {
      const [name] = await caches.keys();
      return name ? (await (await caches.open(name)).keys()).length : 0;
    });
    check(cached >= 8, `${cached} fichiers mis en cache`);

    await pwa.setOffline(true);
    await pwaPage.reload();
    check((await pwaPage.textContent('#analyze')) === 'Analyser', 'la page se recharge hors ligne');
    await pwaPage.fill('#input', 'Hors ligne : jean@example.com et 06 12 34 56 78');
    await pwaPage.click('#analyze');
    await pwaPage.click('#validate');
    check((await pwaPage.inputValue('#cleaned')) === 'Hors ligne : [EMAIL_1] et [TEL_1]', 'l\'outil fonctionne hors ligne');
    check(pwaProblems.length === 0, `PWA : aucune erreur console ni violation CSP${pwaProblems.length ? ' : ' + pwaProblems.join(' | ') : ''}`);
    await pwa.close();
    rmSync(profile, { recursive: true, force: true });
  } finally {
    site.close();
  }
} finally {
  await browser.close();
}

if (failures.length > 0) {
  console.error(`\n${failures.length} vérification(s) en échec.`);
  process.exit(1);
}
console.log('\nTous les contrôles e2e sont passés.');
