import { $, iconButton } from '../js/core/dom.js';
import { loadJSON, saveJSON } from '../js/core/storage.js';
import { toastUndo } from '../js/core/toast.js';

const KEY = 'dev_links';
let quickLinks = [];

const template = `
    <div class="row g-2">
        <div class="col-5">
            <input type="text" id="link-name" class="form-control form-control-sm" placeholder="Nome" aria-label="Nome do link" data-enter="add">
        </div>
        <div class="col-5">
            <input type="text" id="link-url" class="form-control form-control-sm" placeholder="URL" aria-label="URL do link" data-enter="add">
        </div>
        <div class="col-2">
            <button type="button" data-action="add" class="btn btn-sm btn-secondary w-100" title="Adicionar link" aria-label="Adicionar link">
                <i class="bi bi-plus-lg" aria-hidden="true"></i>
            </button>
        </div>
    </div>

    <div id="link-error" data-announce="always" class="alert alert-danger py-1 px-2 mb-0 small d-none"></div>

    <ul class="list-group overflow-auto flex-grow-1 scroll-60" id="link-list"></ul>
    <p id="link-empty" class="text-muted fst-italic small mb-0 d-none">
        Nenhum link salvo. Cadastre os atalhos que você mais usa (Redmine, Jenkins, wiki, ambientes).
    </p>`;

const saveQuickLinks = () => saveJSON(KEY, quickLinks);

// ── BLOCO NA BARRA LATERAL ────────────────────────────────────────
let sidebarSlot = null;

function renderSidebarLinks() {
    if (!sidebarSlot) return;
    sidebarSlot.innerHTML = '';
    if (!quickLinks.length) {
        const empty = document.createElement('a');
        empty.className = 'sidebar-empty';
        empty.href = '#/links';
        empty.textContent = 'Cadastrar links…';
        sidebarSlot.appendChild(empty);
        return;
    }
    quickLinks.forEach(link => {
        const row = document.createElement('div');
        row.className = 'sidebar-item';
        const a = document.createElement('a');
        a.className = 'sidebar-item-text';
        a.href = link.url; a.target = '_blank'; a.rel = 'noopener noreferrer';
        a.title = `${link.url} (abre em nova aba)`;
        a.textContent = link.name;
        const icon = document.createElement('i');
        icon.className = 'bi bi-box-arrow-up-right text-body-secondary small';
        icon.setAttribute('aria-hidden', 'true');
        row.append(a, icon);
        sidebarSlot.appendChild(row);
    });
}

// Só http/https: bloqueia javascript: e data: em href
function normalizeLinkUrl(raw) {
    const value = raw.trim();
    if (!value) return null;
    const withScheme = /^[a-z][a-z0-9+.-]*:/i.test(value) ? value : `https://${value}`;
    let url;
    try { url = new URL(withScheme); } catch { return null; }
    return ['http:', 'https:'].includes(url.protocol) ? url.href : null;
}

function showLinkError(msg) {
    const el = $('link-error');
    el.textContent = msg;
    el.classList.remove('d-none');
}

function addQuickLink() {
    const nameEl = $('link-name');
    const urlEl  = $('link-url');
    $('link-error').classList.add('d-none');

    const url = normalizeLinkUrl(urlEl.value);
    if (!url) return showLinkError('URL inválida — informe um endereço http:// ou https://.');

    const name = nameEl.value.trim() || new URL(url).hostname;
    quickLinks.push({ id: Date.now(), name, url });
    saveQuickLinks(); renderQuickLinks();

    nameEl.value = ''; urlEl.value = ''; nameEl.focus();
}

function deleteQuickLink(id) {
    const idx = quickLinks.findIndex(l => l.id === id);
    if (idx < 0) return;
    const [removed] = quickLinks.splice(idx, 1);
    saveQuickLinks(); renderQuickLinks();
    toastUndo(`Link "${removed.name}" excluído.`, () => {
        if (quickLinks.some(l => l.id === removed.id)) return;
        quickLinks.splice(Math.min(idx, quickLinks.length), 0, removed);
        saveQuickLinks(); renderQuickLinks();
    });
}

function moveQuickLink(id, delta) {
    const i = quickLinks.findIndex(l => l.id === id);
    const j = i + delta;
    if (i < 0 || j < 0 || j >= quickLinks.length) return;
    [quickLinks[i], quickLinks[j]] = [quickLinks[j], quickLinks[i]];
    saveQuickLinks(); renderQuickLinks();
}

function renderQuickLinks() {
    const list = $('link-list');
    list.innerHTML = '';
    $('link-empty').classList.toggle('d-none', quickLinks.length > 0);

    quickLinks.forEach((link, idx) => {
        const li = document.createElement('li');
        li.className = 'list-group-item quick-link-item d-flex justify-content-between align-items-center';

        const left = document.createElement('div');
        left.className = 'flex-grow-1 me-2 min-w-0';

        const a = document.createElement('a');
        a.href = link.url; a.target = '_blank'; a.rel = 'noopener noreferrer';
        a.className = 'text-decoration-none d-block text-break';
        a.textContent = link.name;

        const small = document.createElement('div');
        small.className = 'quick-link-url';
        small.textContent = link.url;

        left.append(a, small);

        const actions = document.createElement('div');
        actions.className = 'd-flex gap-1 flex-shrink-0';

        const up = iconButton('btn btn-link text-body-secondary p-0 border-0', `Subir "${link.name}"`, 'bi-arrow-up', () => moveQuickLink(link.id, -1));
        up.disabled = idx === 0;
        const down = iconButton('btn btn-link text-body-secondary p-0 border-0', `Descer "${link.name}"`, 'bi-arrow-down', () => moveQuickLink(link.id, 1));
        down.disabled = idx === quickLinks.length - 1;
        const del = iconButton('btn btn-link text-danger p-0 border-0', `Excluir "${link.name}"`, 'bi-trash3-fill', () => deleteQuickLink(link.id));

        actions.append(up, down, del);
        li.append(left, actions);
        list.appendChild(li);
    });

    renderSidebarLinks();
}

export default {
    id: 'links',
    name: 'Links Rápidos',
    icon: 'bi-link-45deg',
    category: 'contexto',
    placement: 'home',
    sidebar: {
        position: 'bottom',
        title: 'Links',
        href: '#/links',
        render({ slot }) { sidebarSlot = slot; renderSidebarLinks(); },
    },
    storageKeys: [KEY],
    template,
    actions: { add: addQuickLink },
    init() {
        quickLinks = loadJSON(KEY, []);
        if (!Array.isArray(quickLinks)) quickLinks = [];
        renderQuickLinks();
    },
};
