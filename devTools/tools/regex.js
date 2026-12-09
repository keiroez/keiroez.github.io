import { $, copyWithFeedback } from '../js/core/dom.js';
import { createRunner, TIMEOUT_MS } from '../js/shared/regex-runner.js';
import { REGEX_LIBRARY } from '../js/shared/regex-library.js';
import { explainRegex } from '../js/shared/regex-explain.js';

const FLAGS = [
    ['g', 'Global: todas as ocorrências'],
    ['i', 'Ignorar maiúsculas e minúsculas'],
    ['m', 'Multilinha: ^ e $ valem por linha'],
    ['s', 'Ponto (.) também casa quebra de linha'],
    ['u', 'Unicode'],
    ['y', 'Sticky: casa só a partir de lastIndex'],
];

const flagToggles = FLAGS.map(([f, title]) => `
            <input type="checkbox" class="btn-check" id="regex-f-${f}" autocomplete="off"${f === 'g' ? ' checked' : ''}>
            <label class="btn btn-sm btn-outline-secondary font-monospace regex-flag" for="regex-f-${f}" title="${title}">${f}<span class="visually-hidden"> — ${title}</span></label>`).join('');

const libraryButtons = REGEX_LIBRARY.map((p, i) =>
    `<button type="button" class="btn btn-sm btn-outline-secondary" data-action="usePattern" data-idx="${i}">${p.name}</button>`).join('');

const template = `
    <div>
        <label class="form-label fw-semibold small mb-1" for="regex-pattern">Expressão regular</label>
        <div class="d-flex flex-wrap gap-2 align-items-start">
            <div class="input-group input-group-sm regex-pattern-group">
                <span class="input-group-text font-monospace">/</span>
                <input type="text" id="regex-pattern" class="form-control font-monospace" autocomplete="off" spellcheck="false"
                    placeholder="(?<ano>\\d{4})-(\\d{2})" aria-describedby="regex-status">
                <span class="input-group-text font-monospace">/</span>
            </div>
            <div class="btn-group btn-group-sm" role="group" aria-label="Flags">${flagToggles}
            </div>
        </div>
    </div>
    <details class="regex-lib">
        <summary class="small fw-semibold">Padrões comuns</summary>
        <div class="d-flex flex-wrap gap-1 mt-2">${libraryButtons}</div>
    </details>
    <div id="regex-status" data-announce="always" class="alert py-1 px-2 mb-0 small d-none"></div>
    <div>
        <label class="form-label fw-semibold small mb-1" for="regex-text">Texto de teste</label>
        <textarea id="regex-text" class="form-control form-control-sm editor editor-mid" spellcheck="false"
            placeholder="Cole aqui o texto a ser testado..."></textarea>
    </div>
    <div>
        <div class="form-label fw-semibold small mb-1 d-flex align-items-center gap-2">
            Destaque <span id="regex-count" class="badge bg-secondary" aria-live="polite">0 matches</span>
        </div>
        <div id="regex-highlight" class="mono-box regex-highlight" tabindex="0" role="region" aria-label="Texto com os matches destacados">—</div>
    </div>
    <div>
        <div class="form-label fw-semibold small mb-1">Matches e grupos</div>
        <ol id="regex-matches" class="mono-box regex-matches list-unstyled mb-0 scroll-60" aria-label="Lista de matches"><li class="regex-empty-note">—</li></ol>
    </div>
    <div>
        <div class="form-check form-switch mb-1">
            <input class="form-check-input" type="checkbox" id="regex-replace-on">
            <label class="form-check-label fw-semibold small" for="regex-replace-on">Substituir</label>
        </div>
        <label class="form-label small mb-1" for="regex-replace">Texto de substituição <span class="text-body-secondary fw-normal">($1, $&lt;nome&gt;, $&amp;; vazio remove o match)</span></label>
        <div class="input-group input-group-sm mb-2">
            <input type="text" id="regex-replace" class="form-control font-monospace" autocomplete="off" spellcheck="false"
                placeholder="Ex.: $1-$2 (vazio = remover)">
            <button type="button" class="btn btn-outline-secondary" data-action="copyReplaced" disabled>
                <i class="bi bi-clipboard me-1" aria-hidden="true"></i>Copiar
            </button>
        </div>
        <pre id="regex-preview" class="mono-box regex-preview mb-0 d-none" aria-label="Prévia da substituição"></pre>
    </div>
    <details class="regex-explain">
        <summary class="small fw-semibold">Explicação da expressão</summary>
        <dl id="regex-explain" class="regex-explain-list small mt-2 mb-0"><dd class="regex-empty-note">—</dd></dl>
    </details>
    <button type="button" data-action="clear" class="btn btn-sm btn-outline-secondary align-self-start">
        <i class="bi bi-x-lg me-1" aria-hidden="true"></i>Limpar
    </button>`;

const runner = createRunner();
let lastReplaced = null;
let timer = null;
let busyTimer = null;

const getFlags = () => FLAGS.map(([f]) => f).filter(f => $(`regex-f-${f}`).checked).join('');

function showStatus(kind, message) {
    const el = $('regex-status');
    if (!message) { el.classList.add('d-none'); el.textContent = ''; return; }
    el.className = `alert alert-${kind} py-1 px-2 mb-0 small`;
    const icon = document.createElement('i');
    icon.className = `bi ${kind === 'danger' ? 'bi-x-circle-fill' : 'bi-exclamation-triangle-fill'} me-1`;
    icon.setAttribute('aria-hidden', 'true');
    el.replaceChildren(icon, document.createTextNode(message));
}

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

function renderHighlight(text, matches) {
    const box = $('regex-highlight');
    if (!text) { box.textContent = '—'; return; }
    const frag = document.createDocumentFragment();
    let pos = 0, n = 0;
    for (const m of matches) {
        if (m.end === m.index) continue;   // vazio: não há o que destacar (aparece na lista)
        if (m.index > pos) frag.append(text.slice(pos, m.index));
        const mark = document.createElement('mark');
        mark.className = `regex-mark regex-mark-${n++ % 2}`;
        mark.textContent = text.slice(m.index, m.end);
        frag.append(mark);
        pos = m.end;
    }
    frag.append(text.slice(pos));
    box.replaceChildren(frag);
}

const show = v => (v === '' ? '(vazio)' : v);

function renderMatches(matches, truncated) {
    const list = $('regex-matches');
    list.replaceChildren();
    if (!matches.length) {
        const li = document.createElement('li');
        li.className = 'regex-empty-note';
        li.textContent = 'Nenhum match.';
        list.append(li);
        return;
    }
    matches.slice(0, 200).forEach((m, i) => {
        const li = document.createElement('li');
        li.className = 'regex-match';
        const head = document.createElement('div');
        const idx = document.createElement('span');
        idx.className = 'regex-match-idx';
        idx.textContent = `#${i + 1}`;
        const pos = document.createElement('span');
        pos.className = 'regex-match-pos';
        pos.textContent = ` índice ${m.index}–${m.end} `;
        const val = document.createElement('code');
        val.textContent = show(m.text);
        head.append(idx, pos, val);
        li.append(head);
        if (m.groups.length) {
            const ul = document.createElement('ul');
            ul.className = 'regex-groups list-unstyled';
            for (const g of m.groups) {
                const row = document.createElement('li');
                const k = document.createElement('span');
                k.className = 'regex-group-k';
                k.textContent = g.name ? `${g.name} ($${g.n})` : `$${g.n}`;
                const v = document.createElement('code');
                if (g.value === null) { v.textContent = 'não participou'; v.className = 'regex-group-none'; }
                else v.textContent = show(g.value);
                row.append(k, ' ', v);
                ul.append(row);
            }
            li.append(ul);
        }
        list.append(li);
    });
    const hidden = matches.length - 200;
    if (hidden > 0 || truncated) {
        const li = document.createElement('li');
        li.className = 'regex-empty-note';
        li.textContent = truncated
            ? 'Limite de 1000 matches atingido: o restante não é listado.'
            : `+ ${plural(hidden, 'match oculto', 'matches ocultos')} (a lista mostra os 200 primeiros).`;
        list.append(li);
    }
}

function renderExplain(pattern) {
    const dl = $('regex-explain');
    dl.replaceChildren();
    if (!pattern) {
        const dd = document.createElement('dd');
        dd.className = 'regex-empty-note';
        dd.textContent = '—';
        dl.append(dd);
        return;
    }
    for (const [token, desc] of explainRegex(pattern)) {
        const dt = document.createElement('dt');
        dt.className = 'font-monospace';
        dt.textContent = token;
        const dd = document.createElement('dd');
        dd.textContent = desc;
        dl.append(dt, dd);
    }
}

function setReplaced(value) {
    lastReplaced = value;
    $('regex-preview').classList.toggle('d-none', value === null);
    if (value !== null) $('regex-preview').textContent = value;
    document.querySelector('#mod-regex [data-action="copyReplaced"]').disabled = value === null;
}

// Esmaece o resultado antigo enquanto o Worker roda (com atraso, para não piscar em avaliações rápidas)
function setBusy(on) {
    clearTimeout(busyTimer);
    const root = $('mod-regex');
    if (!on) { root.classList.remove('regex-busy'); return; }
    busyTimer = setTimeout(() => {
        root.classList.add('regex-busy');
        $('regex-count').textContent = 'Avaliando…';
    }, 120);
}

function clearResults(text = '') {
    const li = document.createElement('li');
    li.className = 'regex-empty-note';
    li.textContent = '—';
    $('regex-matches').replaceChildren(li);
    $('regex-highlight').textContent = text || '—';
    $('regex-count').textContent = '0 matches';
    setReplaced(null);
}

// O campo de substituição só vale com o switch ligado
function syncReplaceField() {
    $('regex-replace').disabled = !$('regex-replace-on').checked;
}

async function evaluate() {
    const pattern = $('regex-pattern').value;
    const text = $('regex-text').value;
    const replacement = $('regex-replace').value;
    renderExplain(pattern);
    if (!pattern) { runner.cancel(); setBusy(false); showStatus(); clearResults(text); return; }

    setBusy(true);
    const res = await runner.run({ pattern, flags: getFlags(), text, replacement: $('regex-replace-on').checked ? replacement : null });
    if (res.superseded) return;
    setBusy(false);

    if (res.timeout) {
        showStatus('warning', `A avaliação passou de ${TIMEOUT_MS / 1000} s e foi interrompida: a regex provavelmente causa backtracking catastrófico (ex.: grupos com repetição aninhada, como (a+)+$). Simplifique o padrão.`);
        clearResults(text);
        return;
    }
    if (res.error) {
        showStatus('danger', res.error);
        clearResults(text);
        return;
    }
    showStatus();
    const n = res.matches.length;
    $('regex-count').textContent = res.truncated ? `${n}+ matches` : plural(n, 'match', 'matches');
    renderHighlight(text, res.matches);
    renderMatches(res.matches, res.truncated);

    setReplaced(res.replaced);
}

const schedule = () => { clearTimeout(timer); timer = setTimeout(evaluate, 200); };

function usePattern(btn) {
    const p = REGEX_LIBRARY[+btn.dataset.idx];
    if (!p) return;
    $('regex-pattern').value = p.pattern;
    FLAGS.forEach(([f]) => { $(`regex-f-${f}`).checked = p.flags.includes(f); });
    $('regex-pattern').dispatchEvent(new Event('input', { bubbles: true }));
    $('regex-pattern').focus();
}

function copyReplaced(btn) {
    if (lastReplaced === null) return;
    copyWithFeedback(btn, lastReplaced);
}

function clear() {
    clearTimeout(timer);
    runner.cancel();
    ['regex-pattern', 'regex-text', 'regex-replace'].forEach(id => { $(id).value = ''; });
    $('regex-replace-on').checked = false;
    syncReplaceField();
    setBusy(false);
    $('regex-f-g').checked = true;
    ['i', 'm', 's', 'u', 'y'].forEach(f => { $(`regex-f-${f}`).checked = false; });
    showStatus();
    clearResults();
    renderExplain('');
}

export default {
    id: 'regex',
    name: 'Regex',
    icon: 'bi-regex',
    category: 'formatar',
    keywords: 'regex regexp expressao regular teste match grupos replace substituir',
    info: 'A avaliação roda num Web Worker: se a regex demorar demais (backtracking catastrófico), ela é interrompida e a página continua responsiva.',
    template,
    persist: ['regex-pattern', 'regex-text', 'regex-replace', 'regex-replace-on', ...FLAGS.map(([f]) => `regex-f-${f}`)],
    shortcuts: { copy: '#regex-pattern', clear: '[data-action="clear"]' },
    actions: { usePattern, copyReplaced, clear },
    init(el) {
        el.addEventListener('input', e => { if (e.target.closest('#regex-pattern, #regex-text, #regex-replace')) schedule(); });
        el.addEventListener('change', e => {
            if (e.target.closest('#regex-replace-on')) syncReplaceField();
            if (e.target.closest('.btn-check, #regex-replace-on')) schedule();
        });
        syncReplaceField();
        // A restauração dos campos roda depois do init
        setTimeout(syncReplaceField, 0);
        // A persistência restaura os campos disparando input/change, que reavalia sozinho
    },
};
