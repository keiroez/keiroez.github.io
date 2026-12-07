import { $, flagInvalid, bindActions, iconButton } from '../js/core/dom.js';
import { normalizeHttpUrl, describeTicketLink } from '../js/shared/url.js';
import { loadJSON, saveJSON } from '../js/core/storage.js';
import { toastUndo } from '../js/core/toast.js';

const KEY = 'dev_tasks';

let tasks = [];
let currentTaskId = null;
let taskDetailModal = null;

const template = `
    <div class="row g-2 mb-3">
        <div class="col-md-6">
            <input type="text" id="task-title" class="form-control form-control-sm" placeholder="O que precisa ser feito?"
                aria-label="Nova tarefa" data-enter="add">
        </div>
        <div class="col-md-4">
            <input type="url" id="task-link" class="form-control form-control-sm" placeholder="Link do ticket (opcional)"
                aria-label="Link do ticket, issue ou PR (opcional)" title="Jira, GitHub, GitLab, Redmine, Azure DevOps… qualquer endereço http(s)" data-enter="add">
        </div>
        <div class="col-md-2">
            <button type="button" class="btn btn-primary btn-sm w-100" data-action="add" title="Adicionar tarefa" aria-label="Adicionar tarefa">
                <i class="bi bi-plus-lg" aria-hidden="true"></i>
            </button>
        </div>
    </div>
    <div class="overflow-auto flex-grow-1 scroll-60">
        <h3 class="h6">A Fazer</h3>
        <ul class="list-group mb-3" id="todo-list"></ul>
        <hr>
        <h3 class="h6">Concluído</h3>
        <ul class="list-group" id="done-list"></ul>
    </div>`;

// ── BLOCO "HOJE" NA BARRA LATERAL ─────────────────────────────────
// Tarefas pendentes sempre à vista, em qualquer ferramenta
const SIDEBAR_MAX = 6;
let sidebarUi = null;

function renderSidebarTasks() {
    if (!sidebarUi) return;
    const { slot, badge } = sidebarUi;
    const pending = tasks.filter(t => !t.done);

    badge.textContent = pending.length;
    badge.title = pending.length === 1 ? '1 tarefa pendente' : `${pending.length} tarefas pendentes`;
    badge.classList.toggle('d-none', pending.length === 0);

    slot.innerHTML = '';
    if (!pending.length) {
        slot.innerHTML = '<span class="sidebar-empty">Nenhuma tarefa pendente.</span>';
        return;
    }

    pending.slice(0, SIDEBAR_MAX).forEach(task => {
        const row = document.createElement('div');
        row.className = 'sidebar-item';

        const cb = document.createElement('input');
        cb.type = 'checkbox';
        cb.className = 'form-check-input';
        cb.setAttribute('aria-label', `Concluir "${task.title}"`);
        cb.addEventListener('change', () => toggleTask(task.id));

        const open = document.createElement('button');
        open.type = 'button';
        open.className = 'sidebar-item-text';
        open.textContent = task.title;
        open.title = `${task.title} — abrir detalhes`;
        open.addEventListener('click', () => openTaskDetails(task.id));

        row.append(cb, open);
        slot.appendChild(row);
    });

    if (pending.length > SIDEBAR_MAX) {
        const more = document.createElement('a');
        more.className = 'sidebar-more';
        more.href = '#/';
        more.textContent = `+${pending.length - SIDEBAR_MAX} na página Hoje`;
        slot.appendChild(more);
    }
}

// O modal fica no <body> (fora do grid) para não herdar transformações/ocultação do card
const modalHtml = `
<div class="modal fade" id="taskDetailModal" tabindex="-1" aria-hidden="true" aria-labelledby="td-title">
    <div class="modal-dialog modal-dialog-centered modal-lg modal-dialog-scrollable">
        <div class="modal-content">
            <div class="modal-header">
                <h5 class="modal-title d-flex align-items-center gap-2">
                    <i class="bi bi-info-circle-fill text-info" aria-hidden="true"></i>
                    <span id="td-title">Detalhes da Tarefa</span>
                </h5>
                <button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="Fechar"></button>
            </div>
            <div class="modal-body">
                <div id="td-link-wrap" class="mb-3 d-none">
                    <a id="td-link" href="#" target="_blank" rel="noopener noreferrer" class="badge text-bg-secondary text-decoration-none task-link-badge"></a>
                </div>

                <label class="form-label fw-semibold small mb-1" for="td-notes">
                    <i class="bi bi-card-text me-1" aria-hidden="true"></i>Detalhes / observações
                </label>
                <textarea id="td-notes" class="form-control form-control-sm mb-3" rows="4"
                    placeholder="Contexto, links, passos de reprodução, payloads..."></textarea>

                <div class="d-flex justify-content-between align-items-center mb-2">
                    <label class="form-label fw-semibold small mb-0" for="td-subtask-input">
                        <i class="bi bi-list-check me-1" aria-hidden="true"></i>Subtarefas
                    </label>
                    <span id="td-progress-label" class="badge bg-secondary task-meta-badge">0/0</span>
                </div>

                <div class="progress task-progress mb-3">
                    <div id="td-progress-bar" class="progress-bar bg-primary" style="width:0%"></div>
                </div>

                <div class="input-group input-group-sm mb-3">
                    <input type="text" id="td-subtask-input" class="form-control" placeholder="Nova subtarefa..." data-enter="addSubtask">
                    <button type="button" class="btn btn-primary" data-action="addSubtask" title="Adicionar subtarefa" aria-label="Adicionar subtarefa">
                        <i class="bi bi-plus-lg" aria-hidden="true"></i>
                    </button>
                </div>

                <ul class="list-group" id="td-subtask-list"></ul>
                <p id="td-subtask-empty" class="text-muted fst-italic small mb-0 d-none">Nenhuma subtarefa ainda.</p>
            </div>
            <div class="modal-footer">
                <button type="button" class="btn btn-sm btn-outline-secondary" data-bs-dismiss="modal">Fechar</button>
            </div>
        </div>
    </div>
</div>`;

const saveTasks = () => saveJSON(KEY, tasks);

// Badge do link: nome do serviço + identificador (ex.: "Jira PROJ-123", "GitHub PR #42")
function fillLinkBadge(a, href, prefix = '') {
    const { label, icon } = describeTicketLink(href);
    a.href = href;
    a.title = `${href} (abre em nova aba)`;
    a.innerHTML = `<i class="bi ${icon} me-1" aria-hidden="true"></i>`;
    a.append(prefix + label);
}

// ── LISTA ─────────────────────────────────────────────────────────
function addTask() {
    const titleInput = $('task-title');
    const linkInput = $('task-link');
    const title = titleInput.value.trim();
    if (!title) return flagInvalid(titleInput);
    const link = normalizeHttpUrl(linkInput.value);
    if (linkInput.value.trim() && !link) return flagInvalid(linkInput);
    tasks.push({ id: Date.now(), title, link: link || '', done: false });
    saveTasks(); renderTasks();
    titleInput.value = ''; linkInput.value = ''; titleInput.focus();
}

function toggleTask(id) {
    tasks = tasks.map(t => t.id === id ? { ...t, done: !t.done } : t);
    saveTasks(); renderTasks();
}

function deleteTask(id) {
    const idx = tasks.findIndex(t => t.id === id);
    if (idx < 0) return;
    const [removed] = tasks.splice(idx, 1);
    saveTasks(); renderTasks();
    toastUndo(`Tarefa "${removed.title}" excluída.`, () => {
        if (tasks.some(t => t.id === removed.id)) return;
        tasks.splice(Math.min(idx, tasks.length), 0, removed);
        saveTasks(); renderTasks();
    });
}

function renderTasks() {
    const todoList = $('todo-list');
    const doneList = $('done-list');
    todoList.innerHTML = ''; doneList.innerHTML = '';

    tasks.forEach(task => {
        const li = document.createElement('li');
        li.className = 'list-group-item d-flex justify-content-between align-items-center py-2';

        const left = document.createElement('div');
        left.className = 'flex-grow-1 me-2 min-w-0';

        const topRow = document.createElement('div');
        topRow.className = 'd-flex align-items-center task-row-top';

        const cb = document.createElement('input');
        cb.type = 'checkbox'; cb.className = 'form-check-input me-2 mt-0 shadow-none flex-shrink-0';
        cb.checked = task.done; cb.addEventListener('click', () => toggleTask(task.id));
        cb.setAttribute('aria-label', `Concluir "${task.title}"`);

        const span = document.createElement('span');
        span.className = (task.done ? 'task-done ' : '') + 'text-break';
        span.textContent = task.title;

        topRow.appendChild(cb); topRow.appendChild(span);

        const subs = task.subtasks || [];
        if (subs.length) {
            const doneCount = subs.filter(s => s.done).length;
            const badge = document.createElement('span');
            badge.className = `badge ${doneCount === subs.length ? 'bg-success' : 'bg-secondary'} task-meta-badge ms-2 flex-shrink-0`;
            badge.title = 'Subtarefas concluídas';
            badge.innerHTML = `<i class="bi bi-list-check me-1" aria-hidden="true"></i>${doneCount}/${subs.length}`;
            topRow.appendChild(badge);
        }

        if (task.notes && task.notes.trim()) {
            const noteIcon = document.createElement('i');
            noteIcon.className = 'bi bi-card-text text-body-secondary ms-2 flex-shrink-0';
            noteIcon.title = 'Possui detalhes';
            noteIcon.setAttribute('role', 'img');
            noteIcon.setAttribute('aria-label', 'Possui detalhes');
            topRow.appendChild(noteIcon);
        }

        const link = normalizeHttpUrl(task.link);
        if (link) {
            const a = document.createElement('a');
            a.href = link; a.target = '_blank'; a.rel = 'noopener noreferrer';
            a.className = 'badge text-bg-secondary text-decoration-none ms-2 flex-shrink-0 task-link-badge';
            fillLinkBadge(a, link);
            topRow.appendChild(a);
        }

        left.appendChild(topRow);

        if (subs.length) {
            const doneCount = subs.filter(s => s.done).length;
            const bar = document.createElement('div');
            bar.className = 'progress task-progress';
            bar.innerHTML = `<div class="progress-bar ${doneCount === subs.length ? 'bg-success' : 'bg-primary'}" style="width:${(doneCount / subs.length) * 100}%"></div>`;
            left.appendChild(bar);
        }

        const actions = document.createElement('div');
        actions.className = 'd-flex gap-1 flex-shrink-0';
        actions.append(
            iconButton('btn btn-link text-info p-0 border-0', 'Detalhes e subtarefas', 'bi-info-circle-fill', () => openTaskDetails(task.id)),
            iconButton('btn btn-link text-body-secondary p-0 border-0', 'Editar tarefa', 'bi-pencil-fill', () => enterEditMode(li, task)),
            iconButton('btn btn-link text-danger p-0 border-0', 'Excluir tarefa', 'bi-trash3-fill', () => deleteTask(task.id)),
        );

        li.appendChild(left);
        li.appendChild(actions);
        (task.done ? doneList : todoList).appendChild(li);
    });

    renderSidebarTasks();
}

function enterEditMode(li, task) {
    li.innerHTML = '';
    li.className = 'list-group-item py-2';

    const titleInput = document.createElement('input');
    titleInput.type = 'text';
    titleInput.className = 'form-control form-control-sm mb-1';
    titleInput.value = task.title;
    titleInput.placeholder = 'Descrição da tarefa';
    titleInput.setAttribute('aria-label', 'Descrição da tarefa');

    const urlInput = document.createElement('input');
    urlInput.type = 'url';
    urlInput.className = 'form-control form-control-sm mb-2';
    urlInput.value = task.link || '';
    urlInput.placeholder = 'Link do ticket (opcional)';
    urlInput.setAttribute('aria-label', 'Link do ticket, issue ou PR (opcional)');

    const save = () => {
        if (!titleInput.value.trim()) return flagInvalid(titleInput);
        if (urlInput.value.trim() && !normalizeHttpUrl(urlInput.value)) return flagInvalid(urlInput);
        saveTaskEdit(task.id, titleInput.value, urlInput.value);
    };
    titleInput.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); urlInput.focus(); } });
    urlInput.addEventListener('keydown',   e => { if (e.key === 'Enter') { e.preventDefault(); save(); } });

    const saveBtn = document.createElement('button');
    saveBtn.type = 'button';
    saveBtn.className = 'btn btn-sm btn-success me-1';
    saveBtn.title = 'Salvar (Enter)';
    saveBtn.innerHTML = '<i class="bi bi-check-lg me-1" aria-hidden="true"></i>Salvar';
    saveBtn.addEventListener('click', save);

    const cancelBtn = document.createElement('button');
    cancelBtn.type = 'button';
    cancelBtn.className = 'btn btn-sm btn-outline-secondary';
    cancelBtn.innerHTML = '<i class="bi bi-x-lg me-1" aria-hidden="true"></i>Cancelar';
    cancelBtn.addEventListener('click', renderTasks);

    const btnRow = document.createElement('div');
    btnRow.append(saveBtn, cancelBtn);

    li.append(titleInput, urlInput, btnRow);
    titleInput.focus();
    titleInput.select();
}

function saveTaskEdit(id, titleVal, urlVal) {
    const title = titleVal.trim();
    if (!title) return;
    tasks = tasks.map(t => t.id === id ? { ...t, title, link: normalizeHttpUrl(urlVal) || '' } : t);
    saveTasks();
    renderTasks();
}

// ── DETALHES DA TAREFA (MODAL + SUBTAREFAS) ───────────────────────
function openTaskDetails(id) {
    const task = tasks.find(t => t.id === id);
    if (!task) return;
    currentTaskId = id;

    $('td-title').textContent = task.title;
    $('td-notes').value = task.notes || '';

    const link = normalizeHttpUrl(task.link);
    $('td-link-wrap').classList.toggle('d-none', !link);
    if (link) fillLinkBadge($('td-link'), link, 'Abrir ');

    renderSubtasks();

    if (!taskDetailModal) {
        const el = $('taskDetailModal');
        taskDetailModal = new bootstrap.Modal(el);
        // Ao fechar, atualiza a lista principal (badges/progresso)
        el.addEventListener('hidden.bs.modal', () => { currentTaskId = null; renderTasks(); });
        el.addEventListener('shown.bs.modal', () => $('td-subtask-input').focus());
    }
    taskDetailModal.show();
}

const getCurrentTask = () => tasks.find(t => t.id === currentTaskId);

function renderSubtasks() {
    const task = getCurrentTask();
    if (!task) return;
    const subs = task.subtasks || [];
    const list = $('td-subtask-list');
    list.innerHTML = '';

    $('td-subtask-empty').classList.toggle('d-none', subs.length > 0);

    subs.forEach(sub => {
        const li = document.createElement('li');
        li.className = 'list-group-item subtask-item d-flex justify-content-between align-items-center';

        const left = document.createElement('div');
        left.className = 'd-flex align-items-center flex-grow-1 me-2 min-w-0';

        const cb = document.createElement('input');
        cb.type = 'checkbox';
        cb.className = 'form-check-input me-2 mt-0 shadow-none flex-shrink-0';
        cb.checked = sub.done;
        cb.setAttribute('aria-label', `Concluir subtarefa "${sub.text}"`);
        cb.addEventListener('change', () => toggleSubtask(sub.id));

        // Botão (e não span clicável): editar também funciona pelo teclado
        const span = document.createElement('button');
        span.type = 'button';
        span.className = (sub.done ? 'subtask-done ' : '') + 'subtask-text text-break small';
        span.textContent = sub.text;
        span.title = 'Editar subtarefa';
        span.setAttribute('aria-label', `Editar subtarefa "${sub.text}"`);
        span.addEventListener('click', () => editSubtask(li, sub));

        left.appendChild(cb); left.appendChild(span);

        const del = iconButton('btn btn-link text-danger p-0 border-0 flex-shrink-0', 'Excluir subtarefa', 'bi-trash3-fill', () => deleteSubtask(sub.id));

        li.appendChild(left); li.appendChild(del);
        list.appendChild(li);
    });

    updateSubtaskProgress(subs);
}

function updateSubtaskProgress(subs) {
    const total = subs.length;
    const done = subs.filter(s => s.done).length;
    const pct = total ? (done / total) * 100 : 0;

    const label = $('td-progress-label');
    label.textContent = `${done}/${total}`;
    label.className = `badge task-meta-badge ${total && done === total ? 'bg-success' : 'bg-secondary'}`;

    const bar = $('td-progress-bar');
    bar.style.width = `${pct}%`;
    bar.className = `progress-bar ${total && done === total ? 'bg-success' : 'bg-primary'}`;
}

function addSubtask() {
    const task = getCurrentTask();
    if (!task) return;
    const input = $('td-subtask-input');
    const text = input.value.trim();
    if (!text) return;

    if (!task.subtasks) task.subtasks = [];
    // Evita colisão de ids em inserções no mesmo milissegundo
    let subId = Date.now();
    while (task.subtasks.some(s => s.id === subId)) subId++;
    task.subtasks.push({ id: subId, text, done: false });

    saveTasks(); renderSubtasks();
    input.value = ''; input.focus();
}

function toggleSubtask(subId) {
    const task = getCurrentTask();
    if (!task) return;
    task.subtasks = task.subtasks.map(s => s.id === subId ? { ...s, done: !s.done } : s);
    saveTasks(); renderSubtasks();
}

function deleteSubtask(subId) {
    const task = getCurrentTask();
    if (!task) return;
    const idx = task.subtasks.findIndex(s => s.id === subId);
    if (idx < 0) return;
    const [removed] = task.subtasks.splice(idx, 1);
    const taskId = task.id;
    saveTasks(); renderSubtasks();
    toastUndo(`Subtarefa "${removed.text}" excluída.`, () => {
        // Busca de novo: o objeto da tarefa pode ter sido recriado (toggle/edição)
        const t = tasks.find(x => x.id === taskId);
        if (!t) return;
        if (!t.subtasks) t.subtasks = [];
        if (t.subtasks.some(s => s.id === removed.id)) return;
        t.subtasks.splice(Math.min(idx, t.subtasks.length), 0, removed);
        saveTasks();
        if (currentTaskId === taskId) renderSubtasks();
        renderTasks();
    });
}

function editSubtask(li, sub) {
    const task = getCurrentTask();
    if (!task) return;

    li.innerHTML = '';
    const input = document.createElement('input');
    input.type = 'text';
    input.className = 'form-control form-control-sm';
    input.value = sub.text;
    input.setAttribute('aria-label', 'Texto da subtarefa');

    let closed = false; // evita commit duplicado (Enter/Escape disparam blur)
    const commit = () => {
        if (closed) return;
        closed = true;
        const text = input.value.trim();
        if (text) {
            task.subtasks = task.subtasks.map(s => s.id === sub.id ? { ...s, text } : s);
            saveTasks();
        }
        renderSubtasks();
    };

    input.addEventListener('keydown', e => {
        if (e.key === 'Enter') { e.preventDefault(); commit(); }
        if (e.key === 'Escape') { closed = true; renderSubtasks(); }
    });
    input.addEventListener('blur', commit);

    li.appendChild(input);
    input.focus(); input.select();
}

function saveTaskNotes() {
    const task = getCurrentTask();
    if (!task) return;
    task.notes = $('td-notes').value;
    saveTasks();
}

export default {
    id: 'tasks',
    name: 'Tarefas Diárias',
    icon: 'bi-check2-square',
    category: 'contexto',
    keywords: 'todo ticket issue jira github redmine',
    placement: 'home',
    bodyClass: 'd-flex flex-column',
    fixed: true,
    sidebar: {
        position: 'top',
        title: 'Hoje',
        href: '#/',
        render(ui) { sidebarUi = ui; renderSidebarTasks(); },
    },
    storageKeys: [KEY],
    template,
    actions: { add: addTask },
    init() {
        tasks = loadJSON(KEY, []);
        if (!Array.isArray(tasks)) tasks = [];
        // Versões anteriores guardavam o link em "redmine" (também em backups antigos, que
        // passam por aqui após a importação recarregar a página)
        if (tasks.some(t => 'redmine' in t)) {
            tasks = tasks.map(({ redmine, ...t }) => ({ ...t, link: normalizeHttpUrl(t.link || redmine) || '' }));
            saveTasks();
        }

        document.body.insertAdjacentHTML('beforeend', modalHtml);
        const modal = $('taskDetailModal');
        bindActions(modal, { addSubtask });
        $('td-notes').addEventListener('input', saveTaskNotes);

        renderTasks();
    },
};
