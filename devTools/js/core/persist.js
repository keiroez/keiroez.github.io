// Conteúdo das ferramentas que sobrevive ao recarregar a página.
//
// No registro:
//   persist: ['json-input', …]  ids dos campos salvos (texto, select, checkbox) em state_<id>
//   ephemeral: 'motivo'         a ferramenta lida com dados sensíveis e não salva nada
// O header de cada ferramenta mostra qual é o caso ("Salvo" / "Não salva").
import { viewId } from './workbench.js';
import { toastUndo, showToast } from './toast.js';

export const stateKey = toolId => `state_${toolId}`;

const MAX_FIELD_CHARS = 200_000;   // ~400 KB em UTF-16 por campo: bem abaixo da quota de ~5 MB
const SAVE_DELAY = 400;

const $ = id => document.getElementById(id);
const isToggle = el => el.type === 'checkbox' || el.type === 'radio';
const readField = el => isToggle(el) ? el.checked : el.value;

function writeField(el, value) {
    if (isToggle(el)) el.checked = !!value; else el.value = value;
    // Avisa a ferramenta (ex.: o Encoder ajusta os botões ao trocar a operação)
    el.dispatchEvent(new Event(el.tagName === 'TEXTAREA' || el.type === 'text' ? 'input' : 'change', { bubbles: true }));
}

function defaultValue(el) {
    if (isToggle(el)) return el.defaultChecked;
    if (el.tagName === 'SELECT') return [...el.options].find(o => o.defaultSelected)?.value ?? el.options[0]?.value ?? '';
    return el.defaultValue;
}

// ── INDICADOR NO HEADER ───────────────────────────────────────────
function badge(tool) {
    const header = $(viewId(tool.id))?.querySelector('.tool-header');
    if (!header) return null;
    const el = document.createElement('span');
    el.className = 'tool-persist ms-auto';
    header.querySelector('.tool-info')?.classList.remove('ms-auto');
    header.querySelector('.tool-title').after(el);
    return el;
}

function setBadge(el, kind, title) {
    const look = {
        saved:   ['bi-floppy',              'Salvo'],
        tooBig:  ['bi-exclamation-triangle', 'Não salvo'],
        never:   ['bi-lock',                'Não salva'],
    }[kind];
    el.dataset.kind = kind;
    el.title = title;
    // Rótulo visível curto (some no celular); a explicação completa vai para o leitor de tela
    el.innerHTML = `<i class="bi ${look[0]}" aria-hidden="true"></i><span class="tool-persist-label">${look[1]}</span><span class="visually-hidden">: ${title}</span>`;
}

// ── SALVAR / RESTAURAR ────────────────────────────────────────────
function fieldsOf(tool) {
    return tool.persist.map(id => $(id)).filter(Boolean);
}

function save(tool, indicator) {
    const data = {};
    const skipped = [];
    fieldsOf(tool).forEach(el => {
        const v = readField(el);
        if (typeof v === 'string' && v.length > MAX_FIELD_CHARS) skipped.push(el); else data[el.id] = v;
    });
    try {
        localStorage.setItem(stateKey(tool.id), JSON.stringify(data));
    } catch {
        // Quota cheia: melhor perder o rascunho do que quebrar o resto do app
        localStorage.removeItem(stateKey(tool.id));
        setBadge(indicator, 'tooBig', 'Sem espaço no navegador para salvar este conteúdo: ele some ao recarregar');
        return;
    }
    if (skipped.length) setBadge(indicator, 'tooBig', 'Conteúdo grande demais para salvar: o texto maior some ao recarregar');
    else if (indicator.dataset.kind !== 'saved') setBadge(indicator, 'saved', 'O conteúdo fica salvo neste navegador e volta ao recarregar');
}

function restore(tool) {
    let data;
    try { data = JSON.parse(localStorage.getItem(stateKey(tool.id)) || 'null'); } catch { data = null; }
    if (!data || typeof data !== 'object') return;
    fieldsOf(tool).forEach(el => { if (el.id in data) writeField(el, data[el.id]); });
}

export function initPersistence(tools) {
    const savers = [];

    tools.forEach(tool => {
        if (tool.ephemeral) {
            const el = badge(tool);
            if (el) setBadge(el, 'never', tool.ephemeral);
            return;
        }
        if (!tool.persist?.length) return;
        const view = $(viewId(tool.id));
        const indicator = badge(tool);
        if (!view || !indicator) return;

        restore(tool);
        setBadge(indicator, 'saved', 'O conteúdo fica salvo neste navegador e volta ao recarregar');

        let timer = null;
        const flush = () => { clearTimeout(timer); timer = null; save(tool, indicator); };
        const schedule = () => { clearTimeout(timer); timer = setTimeout(flush, SAVE_DELAY); };
        savers.push(() => { if (timer) flush(); });

        view.addEventListener('input', schedule);
        view.addEventListener('change', schedule);
        // Botões (Formatar, Limpar, Trocar lados…) mudam os campos sem disparar input
        view.addEventListener('click', e => { if (e.target.closest('[data-action]')) setTimeout(schedule); });
    });

    // Fechar a aba no meio do debounce não perde a última digitação
    const flushAll = () => savers.forEach(s => s());
    window.addEventListener('pagehide', flushAll);
    document.addEventListener('visibilitychange', () => { if (document.hidden) flushAll(); });
}

// Menu ⚙: limpa o conteúdo salvo das ferramentas, sem tocar em tarefas, notas e links
export function clearToolState(tools) {
    const persisted = tools.filter(t => t.persist?.length);
    const snapshot = persisted.map(t => ({ tool: t, stored: localStorage.getItem(stateKey(t.id)), values: fieldsOf(t).map(el => [el, readField(el)]) }));
    if (snapshot.every(s => s.stored === null && s.values.every(([el, v]) => v === defaultValue(el)))) {
        showToast('Nenhum conteúdo salvo nas ferramentas.', { icon: 'bi-info-circle' });
        return;
    }
    persisted.forEach(t => {
        // O botão Limpar da própria ferramenta também apaga resultados e mensagens
        const clearBtn = t.shortcuts?.clear && $(viewId(t.id)).querySelector(t.shortcuts.clear);
        clearBtn?.click();
        fieldsOf(t).forEach(el => writeField(el, defaultValue(el)));
        localStorage.removeItem(stateKey(t.id));
    });
    toastUndo('Conteúdo das ferramentas apagado.', () => {
        snapshot.forEach(({ tool, stored, values }) => {
            values.forEach(([el, v]) => writeField(el, v));
            if (stored !== null) localStorage.setItem(stateKey(tool.id), stored);
        });
    });
}
