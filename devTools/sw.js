// Service worker do Dev Workstation: funciona offline depois da primeira visita.
//
// Instalação: baixa o app inteiro. A lista não é mantida à mão: sai do index.html (CSS, scripts,
// CDN com SRI) e dos imports dos módulos ES, seguidos recursivamente a partir deles.
// Arquivos do app: stale-while-revalidate. Responde do cache na hora e confere a rede em
// segundo plano; se algo mudou, a página mostra "Nova versão disponível — Recarregar".
// CDN: endereços com versão fixa e SRI, então cache-first.
// Qualquer outra requisição (ex.: o API Tester chamando outros domínios) vai direto para a
// rede, sem passar pelo cache.
const CACHE = 'devtools-v1';   // trocar o nome força rebaixar tudo e apaga o cache antigo
const CDN = 'https://cdn.jsdelivr.net/';
const SCOPE = new URL(self.registration.scope);
const INDEX = new URL('index.html', SCOPE).href;
const EXTRA = ['manifest.webmanifest', 'icons/icon.svg', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png', 'icons/apple-touch-icon.png',
    // O Worker do Regex não é importado por nenhum módulo: sem esta linha ficaria fora do cache offline
    'js/shared/regex-worker.js'];

const attr = (tag, name) => (tag.match(new RegExp(`\\s${name}="([^"]*)"`)) || [])[1];

// Imports relativos de um módulo: import … from './x.js', import './x.js', import('./x.js')
const IMPORT_RE = /(?:\bfrom\s*|\bimport\s*\(?\s*)['"](\.{1,2}\/[^'"]+)['"]/g;

async function precache() {
    const cache = await caches.open(CACHE);
    const kept = new Set();
    const put = async (url, init) => {
        const res = await fetch(url, init);
        if (!res.ok) throw new Error(`${res.status} ${url}`);
        await cache.put(url, res.clone());
        kept.add(url);
        return res;
    };

    const html = await (await put(INDEX, { cache: 'no-cache' })).text();
    const local = new Set(EXTRA.map(p => new URL(p, SCOPE).href));
    const cdn = [];
    for (const [tag] of html.matchAll(/<(?:link|script)\b[^>]*>/g)) {
        const ref = attr(tag, 'href') || attr(tag, 'src');
        if (!ref || ref.startsWith('#')) continue;
        if (ref.startsWith(CDN)) cdn.push({ url: ref, integrity: attr(tag, 'integrity') || '' });
        else if (!/^[a-z]+:/i.test(ref)) local.add(new URL(ref, INDEX).href);
    }

    // Módulos ES: segue os imports a partir dos scripts do index
    const queue = [...local].filter(u => u.endsWith('.js'));
    const seen = new Set(queue);
    while (queue.length) {
        const url = queue.shift();
        const code = await (await put(url, { cache: 'no-cache' })).text();
        for (const [, rel] of code.matchAll(IMPORT_RE)) {
            const dep = new URL(rel, url).href;
            if (!seen.has(dep)) { seen.add(dep); local.add(dep); queue.push(dep); }
        }
    }
    await Promise.all([...local].filter(u => !seen.has(u)).map(u => put(u, { cache: 'no-cache' })));

    // CDN com o mesmo SRI do index: conteúdo adulterado nunca entra no cache
    for (const { url, integrity } of cdn) {
        const res = await put(url, { mode: 'cors', credentials: 'omit', integrity });
        // Fontes dos ícones são referenciadas dentro do CSS
        if (url.endsWith('.css')) {
            const css = await res.text();
            for (const [, font] of css.matchAll(/url\(["']?([^"')]+\.woff2[^"')]*)["']?\)/g)) {
                await put(new URL(font, url).href, { mode: 'cors', credentials: 'omit' });
            }
        }
    }

    // Arquivos que saíram do app (ex.: uma ferramenta removida) não ficam no cache para sempre
    for (const req of await cache.keys()) if (!kept.has(req.url)) await cache.delete(req);
}

self.addEventListener('install', event => {
    event.waitUntil(precache().then(() => self.skipWaiting()));
});

self.addEventListener('activate', event => {
    event.waitUntil((async () => {
        const keys = await caches.keys();
        await Promise.all(keys.filter(k => k.startsWith('devtools-') && k !== CACHE).map(k => caches.delete(k)));
        await self.clients.claim();
    })());
});

// ── ESTRATÉGIAS ───────────────────────────────────────────────────
let notified = false;
async function notifyUpdate() {
    if (notified) return;   // uma publicação muda vários arquivos: um aviso só
    notified = true;
    setTimeout(() => { notified = false; }, 10_000);
    for (const client of await self.clients.matchAll({ type: 'window' })) client.postMessage({ type: 'update-available' });
}

async function staleWhileRevalidate(event, key) {
    const cache = await caches.open(CACHE);
    const cached = await cache.match(key);
    // no-cache: revalida no servidor (304 é barato) em vez de aceitar o cache HTTP de 10 min do GitHub Pages
    const network = fetch(key, { cache: 'no-cache', credentials: 'same-origin' }).then(async res => {
        if (res.ok && res.type === 'basic') {
            const changed = cached && (await cached.clone().text()) !== (await res.clone().text());
            await cache.put(key, res.clone());
            if (changed) notifyUpdate();
        }
        return res;
    });
    if (cached) {
        event.waitUntil(network.catch(() => {}));   // offline: fica com o cache, sem erro
        // Entrega uma cópia: o corpo do original ainda é lido acima para comparar versões
        return cached.clone();
    }
    return network;
}

async function cacheFirst(request) {
    const cache = await caches.open(CACHE);
    const cached = await cache.match(request.url);
    if (cached) return cached;
    const res = await fetch(request);
    if (res.ok) await cache.put(request.url, res.clone());
    return res;
}

self.addEventListener('fetch', event => {
    const { request } = event;
    if (request.method !== 'GET') return;
    const url = new URL(request.url);

    if (url.origin === SCOPE.origin && url.pathname.startsWith(SCOPE.pathname)) {
        // Navegação (/devTools/, /devTools/?x, /devTools/index.html) sempre recebe o index
        if (request.mode === 'navigate') { event.respondWith(staleWhileRevalidate(event, INDEX)); return; }
        // Os arquivos do app não usam query string: com ela, é outra coisa (ex.: o API Tester) e vai direto à rede
        if (url.search) return;
        event.respondWith(staleWhileRevalidate(event, url.origin + url.pathname));
    } else if (url.href.startsWith(CDN)) {
        event.respondWith(cacheFirst(request));
    }
    // Demais: sem respondWith, o navegador busca na rede normalmente
});
