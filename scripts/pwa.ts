// Service worker généré au build : il met l'application en cache pour qu'elle s'ouvre hors ligne.
//
// Règles de sécurité (vérifiées par tests/pwa.test.ts) :
//  - il ne traite que les requêtes GET vers sa propre origine ; tout le reste lui échappe ;
//  - il ne contient aucune adresse externe ;
//  - il ne lit, n'écrit et ne transmet jamais de données saisies : il ne sert que les fichiers de l'application.

import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import type { Plugin } from 'vite';

/** Fichiers non mis en cache : le service worker lui-même. */
const EXCLUDED = new Set(['sw.js']);

export function versionOf(files: readonly { path: string; content: Buffer | string }[]): string {
  const hash = createHash('sha256');
  for (const f of [...files].sort((a, b) => a.path.localeCompare(b.path))) {
    hash.update(f.path).update('\0').update(f.content).update('\0');
  }
  return hash.digest('hex').slice(0, 12);
}

export function buildServiceWorker(paths: readonly string[], version: string): string {
  const urls = ['./', ...paths.filter((p) => !EXCLUDED.has(p)).map((p) => `./${p}`)];
  return `// Généré au build — ne pas modifier. Version : ${version}
const CACHE = 'filtre-ia-${version}';
const FILES = ${JSON.stringify(urls, null, 2)};

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(FILES))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('filtre-ia-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  if (new URL(request.url).origin !== self.location.origin) return;
  event.respondWith(
    caches.match(request, { ignoreSearch: true }).then((hit) => {
      if (hit) return hit;
      if (request.mode === 'navigate') return caches.match('./index.html');
      return fetch(request);
    }),
  );
});
`;
}

function listFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? listFiles(path) : [path];
  });
}

/** Écrit dist/sw.js une fois le build terminé. */
export function pwa(): Plugin {
  let outDir = 'dist';
  return {
    name: 'filtre-ia-pwa',
    apply: 'build',
    configResolved(config) {
      outDir = config.build.outDir;
    },
    closeBundle() {
      const files = listFiles(outDir)
        .map((full) => ({ path: relative(outDir, full).split(sep).join('/'), full }))
        .filter((f) => !EXCLUDED.has(f.path));
      const withContent = files.map((f) => ({ path: f.path, content: readFileSync(f.full) }));
      writeFileSync(join(outDir, 'sw.js'), buildServiceWorker(files.map((f) => f.path), versionOf(withContent)), 'utf8');
    },
  };
}
