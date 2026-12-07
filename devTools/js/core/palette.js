// Paleta de comandos (Ctrl/⌘+K): busca aproximada por ferramentas, links e ações.
// Padrão ARIA combobox + listbox: o foco fica no campo e a opção ativa é indicada por
// aria-activedescendant. Setas navegam, Enter executa, Esc limpa a busca e depois fecha.
//
// Um comando: { id, title, group, icon?, hint?, keywords?, run(), immediate? }
//   immediate: roda ainda dentro do gesto do usuário (ex.: window.open), antes de fechar a paleta.
//   Os demais rodam depois que a paleta fecha, para poderem mover o foco à vontade.
//
// Modo "conteúdo colado": openWith(comandos) mostra só as sugestões para o que foi colado.
// Colar dentro da busca também entra nesse modo, se onPaste(texto) reconhecer o conteúdo.

const GROUP_ORDER = ['Ferramentas', 'Ações', 'Links'];
const MAX_RESULTS = 50;

const html = `
<div class="modal fade" id="paletteModal" tabindex="-1" aria-label="Paleta de comandos" aria-hidden="true">
    <div class="modal-dialog palette-dialog">
        <div class="modal-content">
            <div class="palette-search">
                <i class="bi bi-search" aria-hidden="true"></i>
                <input id="palette-input" type="text" class="form-control" autocomplete="off" spellcheck="false"
                    role="combobox" aria-expanded="true" aria-controls="palette-list" aria-autocomplete="list"
                    aria-label="Buscar ferramentas, links e ações, ou colar um conteúdo" placeholder="Buscar ferramentas, links e ações…">
                <kbd class="palette-kbd">Esc</kbd>
            </div>
            <ul id="palette-list" class="palette-list" role="listbox" aria-label="Resultados"></ul>
            <div class="palette-footer" aria-hidden="true">
                <span><kbd>↑</kbd><kbd>↓</kbd> navegar</span><span><kbd>Enter</kbd> abrir</span><span><kbd>Esc</kbd> fechar</span>
            </div>
            <div id="palette-status" class="visually-hidden" aria-live="polite"></div>
        </div>
    </div>
</div>`;

// Minúsculas e sem acento, caractere a caractere: os índices continuam batendo com o texto
// original, o que permite destacar as letras encontradas.
const fold = text => [...text].map(c => c.normalize('NFD')[0].toLowerCase());

// Subsequência com pontuação: letras seguidas e início de palavra valem mais
// ("jwt" acha "Decodificador JWT"; "dfj" acha "Diff de Texto / JSON").
export function fuzzyMatch(query, text) {
    const q = fold(query.replace(/\s+/g, ''));
    if (!q.length) return { score: 0, indices: [] };
    const t = fold(text);
    const indices = [];
    let from = 0, prev = -2, score = 0;
    for (const ch of q) {
        const at = t.indexOf(ch, from);
        if (at < 0) return null;
        score += at === prev + 1 ? 3 : 1;
        if (at === 0 || /[\s\-/(.·]/.test(t[at - 1])) score += 2;
        indices.push(at);
        prev = at; from = at + 1;
    }
    return { score: score - t.length * 0.01, indices };
}

function rank(commands, query) {
    if (!query.trim()) {
        return [...commands].sort((a, b) => GROUP_ORDER.indexOf(a.group) - GROUP_ORDER.indexOf(b.group))
            .map(cmd => ({ cmd, indices: [] }));
    }
    const out = [];
    for (const cmd of commands) {
        const inTitle = fuzzyMatch(query, cmd.title);
        if (inTitle) { out.push({ cmd, score: inTitle.score + 1, indices: inTitle.indices }); continue; }
        const inKeywords = cmd.keywords && fuzzyMatch(query, `${cmd.title} ${cmd.keywords}`);
        // Só palavra-chave nunca passa à frente de quem casou pelo título
        if (inKeywords) out.push({ cmd, score: inKeywords.score - 1000, indices: [] });
    }
    return out.sort((a, b) => b.score - a.score).slice(0, MAX_RESULTS);
}

function highlight(el, text, indices) {
    const marks = new Set(indices);
    let run = '';
    let inMark = false;
    const flush = () => {
        if (!run) return;
        if (inMark) { const m = document.createElement('mark'); m.textContent = run; el.appendChild(m); }
        else el.append(run);
        run = '';
    };
    [...text].forEach((ch, i) => {
        const m = marks.has(i);
        if (m !== inMark) { flush(); inMark = m; }
        run += ch;
    });
    flush();
}

const PLACEHOLDER = 'Buscar ferramentas, links e ações…';

export function createPalette(getCommands, { onPaste } = {}) {
    document.body.insertAdjacentHTML('beforeend', html);
    const modalEl = document.getElementById('paletteModal');
    const input = document.getElementById('palette-input');
    const list = document.getElementById('palette-list');
    const status = document.getElementById('palette-status');
    const modal = new bootstrap.Modal(modalEl);

    let results = [];
    let pasted = null;   // sugestões do modo "conteúdo colado"
    let active = 0;
    let pending = null;
    let returnFocus = null;
    let shown = false;          // fim da animação de entrada
    let hideWhenShown = false;  // o Bootstrap ignora hide() durante a animação: adia para o fim dela

    const hide = () => { if (shown) modal.hide(); else hideWhenShown = true; };

    function setActive(i) {
        if (!results.length) { input.removeAttribute('aria-activedescendant'); return; }
        active = (i + results.length) % results.length;
        list.querySelectorAll('[role="option"]').forEach((li, idx) => li.setAttribute('aria-selected', idx === active));
        const li = document.getElementById(`palette-opt-${active}`);
        input.setAttribute('aria-activedescendant', li.id);
        li.scrollIntoView({ block: 'nearest' });
    }

    function render() {
        results = rank(pasted || getCommands(), input.value);
        list.innerHTML = '';
        let lastGroup = null;
        const grouped = !input.value.trim();

        results.forEach(({ cmd, indices }, i) => {
            if (grouped && cmd.group !== lastGroup) {
                const h = document.createElement('li');
                h.className = 'palette-group';
                h.setAttribute('role', 'presentation');
                h.textContent = cmd.group;
                list.appendChild(h);
                lastGroup = cmd.group;
            }
            const li = document.createElement('li');
            li.id = `palette-opt-${i}`;
            li.className = 'palette-item';
            li.setAttribute('role', 'option');
            if (cmd.category) li.dataset.category = cmd.category;

            const icon = document.createElement('i');
            icon.className = `bi ${cmd.icon || 'bi-dot'} palette-icon`;
            icon.setAttribute('aria-hidden', 'true');
            const title = document.createElement('span');
            title.className = 'palette-title';
            highlight(title, cmd.title, indices);
            li.append(icon, title);
            if (cmd.hint) {
                const hint = document.createElement('span');
                hint.className = 'palette-hint';
                hint.textContent = cmd.hint;
                li.appendChild(hint);
            }
            li.addEventListener('mousemove', () => { if (active !== i) setActive(i); });
            li.addEventListener('click', () => choose(i));
            list.appendChild(li);
        });

        if (!results.length) {
            const empty = document.createElement('li');
            empty.className = 'palette-empty';
            empty.setAttribute('role', 'presentation');
            empty.textContent = pasted ? 'Nenhuma sugestão para este filtro.' : 'Nada encontrado.';
            list.appendChild(empty);
        }
        status.textContent = results.length ? `${results.length} resultado${results.length > 1 ? 's' : ''}` : 'Nada encontrado';
        setActive(0);
    }

    function choose(i) {
        const item = results[i];
        if (!item) return;
        if (item.cmd.immediate) { item.cmd.run(); hide(); return; }
        pending = item.cmd;
        hide();
    }

    function onKey(e, buffered = false) {
        switch (e.key) {
            case 'ArrowDown': e.preventDefault(); setActive(active + 1); break;
            case 'ArrowUp':   e.preventDefault(); setActive(active - 1); break;
            case 'Home': if (e.ctrlKey) { e.preventDefault(); setActive(0); } break;
            case 'End':  if (e.ctrlKey) { e.preventDefault(); setActive(results.length - 1); } break;
            case 'Enter': e.preventDefault(); choose(active); break;
            case 'Escape':
                // Primeiro Esc limpa a busca; o segundo (campo vazio) segue para o modal e fecha
                if (input.value) { e.preventDefault(); e.stopPropagation(); input.value = ''; render(); }
                else if (buffered) { e.preventDefault(); hide(); }
                break;
        }
    }

    function enterPasteMode(commands) {
        pasted = commands;
        input.value = '';
        input.placeholder = 'Filtrar sugestões para o conteúdo colado…';
        render();
    }

    input.addEventListener('input', render);
    // A busca também serve de caixa "cole qualquer coisa"
    input.addEventListener('paste', e => {
        const commands = onPaste?.(e.clipboardData?.getData('text') ?? '');
        if (!commands?.length) return;   // não reconhecido: cola como texto de busca
        e.preventDefault();
        enterPasteMode(commands);
    });
    input.addEventListener('keydown', e => { if (!e.isComposing) onKey(e); });

    // O Bootstrap anima o fundo antes de exibir o modal: até lá o campo não pode receber foco.
    // Teclas digitadas nesse intervalo (logo após o Ctrl+K) são entregues à paleta, não à página.
    let opening = false;
    document.addEventListener('keydown', e => {
        if (!opening || e.target === input || e.isComposing || e.ctrlKey || e.metaKey || e.altKey) return;
        e.stopPropagation();
        if (e.key.length === 1) { e.preventDefault(); input.value += e.key; render(); }
        else onKey(e, true);
    }, true);

    // O Bootstrap foca o próprio modal ao fim da animação: devolve o foco ao campo na hora,
    // senão setas e Enter pressionados logo após o Ctrl+K se perdem
    modalEl.addEventListener('focusin', e => { if (e.target === modalEl) input.focus(); });
    modalEl.addEventListener('shown.bs.modal', () => {
        shown = true;
        opening = false;
        if (hideWhenShown) { hideWhenShown = false; modal.hide(); } else input.focus();
    });
    modalEl.addEventListener('hidden.bs.modal', () => {
        shown = false;
        opening = false;
        pasted = null;
        input.placeholder = PLACEHOLDER;
        const cmd = pending;
        pending = null;
        if (cmd) cmd.run();
        else if (returnFocus?.isConnected) returnFocus.focus();
        returnFocus = null;
    });

    return {
        open() {
            if (opening || modalEl.classList.contains('show')) return;
            returnFocus = document.activeElement;
            input.value = '';
            render();
            opening = true;
            modal.show();
        },
        // Abre já no modo "conteúdo colado"
        openWith(commands) {
            if (opening || modalEl.classList.contains('show')) { enterPasteMode(commands); return; }
            returnFocus = document.activeElement;
            opening = true;
            enterPasteMode(commands);
            modal.show();
        },
        close: hide,
        isOpen: () => opening || modalEl.classList.contains('show'),
    };
}
