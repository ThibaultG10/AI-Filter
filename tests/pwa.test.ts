import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildServiceWorker, versionOf } from '../scripts/pwa';

const PATHS = ['index.html', 'assets/index-abc.js', 'assets/index-abc.css', 'manifest.webmanifest', 'icon.svg', 'sw.js'];
const sw = buildServiceWorker(PATHS, 'v123');

describe('service worker généré', () => {
  it('met en cache les fichiers de l\'application, jamais lui-même', () => {
    for (const p of PATHS.filter((x) => x !== 'sw.js')) expect(sw).toContain(`"./${p}"`);
    expect(sw).not.toContain('"./sw.js"');
    expect(sw).toContain('"./"');
  });

  it('versionne le cache et supprime les anciens', () => {
    expect(sw).toContain("const CACHE = 'filtre-ia-v123'");
    expect(sw).toContain("k.startsWith('filtre-ia-') && k !== CACHE");
  });

  it('ne traite que les GET de sa propre origine', () => {
    expect(sw).toContain("request.method !== 'GET'");
    expect(sw).toContain('new URL(request.url).origin !== self.location.origin');
    // la garde d'origine précède tout respondWith
    expect(sw.indexOf('self.location.origin')).toBeLessThan(sw.indexOf('respondWith'));
  });

  it('ne contient aucune adresse externe, ni XHR, WebSocket ou envoi de données', () => {
    expect(sw).not.toMatch(/https?:\/\//);
    for (const re of [/XMLHttpRequest/, /WebSocket/, /sendBeacon/, /EventSource/, /\beval\s*\(/, /postMessage/, /indexedDB/, /localStorage/]) {
      expect(sw).not.toMatch(re);
    }
    // le seul appel réseau possible est fetch(request) : une requête de l'application vers sa propre origine
    expect(sw.match(/\bfetch\(/g)).toHaveLength(1);
    expect(sw).toContain('return fetch(request);');
  });

  it('sert index.html pour une navigation hors ligne', () => {
    expect(sw).toContain("request.mode === 'navigate'");
    expect(sw).toContain("caches.match('./index.html')");
  });

  it('est du JavaScript valide', () => {
    expect(() => new Function('self', 'caches', 'fetch', sw.replace(/self\.addEventListener/g, 'self.addEventListener'))).not.toThrow();
  });
});

describe('versionOf', () => {
  const files = [
    { path: 'a.js', content: 'x' },
    { path: 'b.css', content: 'y' },
  ];
  it('est stable et indépendante de l\'ordre', () => {
    expect(versionOf(files)).toBe(versionOf([...files].reverse()));
    expect(versionOf(files)).toMatch(/^[0-9a-f]{12}$/);
  });
  it('change quand un fichier change', () => {
    expect(versionOf(files)).not.toBe(versionOf([{ path: 'a.js', content: 'x2' }, files[1]!]));
    expect(versionOf(files)).not.toBe(versionOf([{ path: 'a2.js', content: 'x' }, files[1]!]));
  });
});

describe('manifeste et pages', () => {
  const manifest = JSON.parse(readFileSync('public/manifest.webmanifest', 'utf8')) as {
    name: string;
    display: string;
    start_url: string;
    scope: string;
    icons: { src: string; sizes: string; purpose?: string }[];
  };

  it('est installable : nom, mode autonome, adresses relatives', () => {
    expect(manifest.name).toBe('Filtre IA');
    expect(manifest.display).toBe('standalone');
    expect(manifest.start_url).toBe('./');
    expect(manifest.scope).toBe('./');
  });

  it('déclare des icônes 192 et 512 px et une icône « maskable »', () => {
    const sizes = manifest.icons.map((i) => i.sizes);
    expect(sizes).toContain('192x192');
    expect(sizes).toContain('512x512');
    expect(manifest.icons.some((i) => i.purpose === 'maskable')).toBe(true);
  });

  it('toutes les icônes déclarées existent', () => {
    for (const icon of manifest.icons) expect(() => readFileSync(`public/${icon.src}`)).not.toThrow();
  });

  it('index.html référence le manifeste et le thème', () => {
    const html = readFileSync('index.html', 'utf8');
    expect(html).toContain('rel="manifest"');
    expect(html).toContain('name="theme-color"');
  });

  it('la CSP de production autorise le manifeste et le worker de la même origine, rien de plus', () => {
    const config = readFileSync('vite.config.ts', 'utf8');
    expect(config).toContain("\"manifest-src 'self'\"");
    expect(config).toContain("\"worker-src 'self'\"");
    expect(config).toContain("\"connect-src 'none'\"");
    expect(config).toContain("\"default-src 'none'\"");
  });
});
