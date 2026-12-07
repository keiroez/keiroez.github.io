// Monta o grid de cards a partir do registro de ferramentas: casca do card, menu
// "Gerenciar Módulos", visibilidade, ordem e drag & drop.
import { bindActions } from './dom.js';
import { loadJSON, saveJSON } from './storage.js';

export const ORDER_KEY = 'card_order';
export const cardId  = toolId => `mod-${toolId}`;          // ids/chaves mantidos do layout antigo
export const hideKey = toolId => `hide_${cardId(toolId)}`;

const WIDTHS = {
    quarter: 'col-12 col-md-6 col-xl-3',
    third:   'col-12 col-md-6 col-xl-4',
    half:    'col-12 col-xl-6',
};

const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function cardHtml(tool) {
    const closeBtn = tool.fixed ? '' : `
                <button type="button" class="btn btn-sm close-card" data-close="${esc(tool.id)}"
                    title="Ocultar card" aria-label="Ocultar ${esc(tool.name)}"><i class="bi bi-x-lg" aria-hidden="true"></i></button>`;
    return `
        <div class="card h-100 shadow-sm card-module">
            <div class="card-header ${tool.header} d-flex justify-content-between align-items-center">
                <h5 class="mb-0 d-flex align-items-center gap-2">
                    <i class="bi bi-grip-vertical drag-handle fs-5" aria-hidden="true"></i>
                    <i class="bi ${tool.icon}" aria-hidden="true"></i>${esc(tool.name)}
                </h5>${closeBtn}
            </div>
            <div class="card-body ${tool.bodyClass || 'd-flex flex-column gap-2'}">${tool.template}</div>
        </div>`;
}

function renderCard(grid, tool) {
    const col = document.createElement('div');
    col.className = WIDTHS[tool.width] || WIDTHS.half;
    col.id = cardId(tool.id);
    col.dataset.tool = tool.id;
    col.innerHTML = cardHtml(tool);
    grid.appendChild(col);

    // Falha numa ferramenta fica contida no próprio card
    try {
        if (tool.actions) bindActions(col, tool.actions);
        tool.init?.(col);
    } catch (err) {
        console.error(`[DevTools] falha ao iniciar "${tool.id}"`, err);
        const body = col.querySelector('.card-body');
        body.innerHTML = '<div class="alert alert-danger tool-error mb-0"><i class="bi bi-bug-fill me-1"></i></div>';
        body.firstChild.append(`Esta ferramenta não carregou: ${err.message}`);
    }
}

// ── MENU DE MÓDULOS + VISIBILIDADE ────────────────────────────────
function setHidden(tool, hidden) {
    document.getElementById(cardId(tool.id))?.classList.toggle('d-none', hidden);
    const chk = document.getElementById(`chk-${tool.id}`);
    if (chk) chk.checked = !hidden;
    localStorage.setItem(hideKey(tool.id), hidden);
}

function renderModuleMenu(menu, tools) {
    menu.innerHTML = '<li><h6 class="dropdown-header px-0">Ativar/Desativar Cards</h6></li>';
    tools.forEach((tool, i) => {
        const li = document.createElement('li');
        const last = i === tools.length - 1;
        li.innerHTML = `
            <div class="form-check form-switch${last ? '' : ' mb-2'}">
                <input class="form-check-input" type="checkbox" id="chk-${esc(tool.id)}" checked${tool.fixed ? ' disabled' : ''}>
                <label class="form-check-label" for="chk-${esc(tool.id)}">${esc(tool.name)}${tool.fixed ? ' (fixo)' : ''}</label>
            </div>`;
        li.querySelector('input').addEventListener('change', e => setHidden(tool, !e.target.checked));
        menu.appendChild(li);
    });
}

// ── ORDEM + DRAG & DROP ───────────────────────────────────────────
function saveOrder(grid) {
    saveJSON(ORDER_KEY, [...grid.children].map(c => c.id));
}

function loadOrder(grid) {
    const saved = loadJSON(ORDER_KEY, []);
    if (!Array.isArray(saved)) return;
    saved.forEach(id => { const el = document.getElementById(id); if (el?.parentElement === grid) grid.appendChild(el); });
}

function initDragDrop(grid) {
    let dragSrcId = null;
    const cols = [...grid.children];

    cols.forEach(col => {
        // draggable desativado por padrão; ativado só via alça
        col.draggable = false;
        col.querySelector('.drag-handle')?.addEventListener('mousedown', () => { col.draggable = true; });

        col.addEventListener('dragstart', e => {
            dragSrcId = col.id;
            e.dataTransfer.effectAllowed = 'move';
            e.dataTransfer.setData('text/plain', col.id);
            setTimeout(() => col.classList.add('col-dragging'), 0);
        });

        col.addEventListener('dragend', () => {
            col.draggable = false;
            col.classList.remove('col-dragging');
            grid.querySelectorAll('.drag-over').forEach(el => el.classList.remove('drag-over'));
            dragSrcId = null;
        });

        col.addEventListener('dragover', e => {
            if (!dragSrcId || col.id === dragSrcId) return;
            e.preventDefault();
            e.dataTransfer.dropEffect = 'move';
            col.classList.add('drag-over');
        });

        col.addEventListener('dragleave', e => {
            if (!col.contains(e.relatedTarget)) col.classList.remove('drag-over');
        });

        col.addEventListener('drop', e => {
            e.preventDefault();
            col.classList.remove('drag-over');
            if (!dragSrcId || dragSrcId === col.id) return;
            const src = document.getElementById(dragSrcId);
            const { left, width } = col.getBoundingClientRect();
            grid.insertBefore(src, e.clientX < left + width / 2 ? col : col.nextSibling);
            saveOrder(grid);
        });
    });

    // Garante reset se o usuário soltar sem arrastar
    window.addEventListener('mouseup', () => {
        if (!dragSrcId) cols.forEach(c => { c.draggable = false; });
    });
}

export function mountDashboard({ grid, menu, tools }) {
    tools.forEach(tool => renderCard(grid, tool));
    renderModuleMenu(menu, tools);

    tools.forEach(tool => {
        if (!tool.fixed && localStorage.getItem(hideKey(tool.id)) === 'true') setHidden(tool, true);
    });
    grid.addEventListener('click', e => {
        const btn = e.target.closest('[data-close]');
        const tool = btn && tools.find(t => t.id === btn.dataset.close);
        if (tool) setHidden(tool, true);
    });

    loadOrder(grid);
    initDragDrop(grid);
}
