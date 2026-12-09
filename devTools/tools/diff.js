import { $ } from '../js/core/dom.js';
import { describeJsonError, sortJsonKeys } from '../js/shared/json.js';
import { diffJson, parseJsonSide, formatJsonValue } from '../js/shared/diff-semantic.js';
import { inlineDiff } from '../js/shared/diff-inline.js';

const DIFF_CONTEXT = 3;        // linhas iguais mantidas ao redor de cada mudança
const DIFF_CELL_LIMIT = 4e6;   // teto da matriz LCS (~16 MB) antes do modo simplificado

const template = `
    <div class="row g-2">
        <div class="col-md-6">
            <label class="form-label small fw-semibold mb-1" for="diff-left">Original</label>
            <textarea id="diff-left" class="form-control form-control-sm editor diff-editor" spellcheck="false"
                placeholder="Cole aqui o texto/JSON original..."></textarea>
        </div>
        <div class="col-md-6">
            <label class="form-label small fw-semibold mb-1" for="diff-right">Modificado</label>
            <textarea id="diff-right" class="form-control form-control-sm editor diff-editor" spellcheck="false"
                placeholder="Cole aqui a versão para comparar..."></textarea>
        </div>
    </div>

    <div class="d-flex gap-3 flex-wrap align-items-center small">
        <div class="d-flex align-items-center gap-2">
            <label class="fw-semibold" for="diff-mode">Modo</label>
            <select id="diff-mode" class="form-select form-select-sm w-auto">
                <option value="text">Texto (por linha)</option>
                <option value="json">JSON (por caminho)</option>
            </select>
        </div>
        <div class="d-flex align-items-center gap-2">
            <label class="fw-semibold" for="diff-view">Visão</label>
            <select id="diff-view" class="form-select form-select-sm w-auto" title="Vale para o modo Texto">
                <option value="unified">Unificada</option>
                <option value="split">Lado a lado</option>
            </select>
        </div>
        <div class="d-flex align-items-center gap-2">
            <label class="fw-semibold" for="diff-array-key">Chave de array</label>
            <input id="diff-array-key" type="text" class="form-control form-control-sm diff-key-input" placeholder="ex.: id" spellcheck="false" autocomplete="off"
                title="Modo JSON: em arrays de objetos que têm esta chave, a ordem dos itens é ignorada (itens casados pelo valor da chave)">
        </div>
    </div>

    <div class="d-flex gap-3 flex-wrap small">
        <div class="form-check">
            <input class="form-check-input" type="checkbox" id="diff-opt-ws">
            <label class="form-check-label" for="diff-opt-ws" title="Modo Texto">Ignorar espaços</label>
        </div>
        <div class="form-check">
            <input class="form-check-input" type="checkbox" id="diff-opt-case">
            <label class="form-check-label" for="diff-opt-case" title="Modo Texto">Ignorar maiúsc./minúsc.</label>
        </div>
        <div class="form-check">
            <input class="form-check-input" type="checkbox" id="diff-opt-sort" checked>
            <label class="form-check-label" for="diff-opt-sort" title="Ao formatar, ordena as chaves do JSON alfabeticamente">Ordenar chaves (JSON)</label>
        </div>
    </div>

    <div class="d-flex gap-2 align-items-center flex-wrap">
        <button type="button" data-action="run" class="btn btn-sm btn-accent">
            <i class="bi bi-arrow-left-right me-1" aria-hidden="true"></i>Comparar
        </button>
        <button type="button" data-action="formatJson" class="btn btn-sm btn-outline-success" title="Formata os dois lados como JSON antes de comparar">
            <i class="bi bi-braces me-1" aria-hidden="true"></i>Formatar JSON
        </button>
        <button type="button" data-action="swap" class="btn btn-sm btn-outline-secondary" title="Trocar os lados" aria-label="Trocar os lados">
            <i class="bi bi-arrow-down-up" aria-hidden="true"></i>
        </button>
        <button type="button" data-action="clear" class="btn btn-sm btn-outline-danger">
            <i class="bi bi-x-lg me-1" aria-hidden="true"></i>Limpar
        </button>
        <span id="diff-add-badge" data-announce class="badge bg-success ms-auto" style="display:none!important"></span>
        <span id="diff-chg-badge" data-announce class="badge bg-warning text-dark" style="display:none!important"></span>
        <span id="diff-del-badge" data-announce class="badge bg-danger" style="display:none!important"></span>
    </div>

    <div id="diff-status" data-announce="always" class="small"></div>

    <div id="diff-output" class="diff-out mono-box d-none"></div>`;

function splitDiffLines(text) {
    return text.replace(/\r\n?/g, '\n').split('\n');
}

function diffNormalizer() {
    const ignoreWs   = $('diff-opt-ws').checked;
    const ignoreCase = $('diff-opt-case').checked;
    return line => {
        let s = line;
        if (ignoreWs)   s = s.replace(/\s+/g, ' ').trim();
        if (ignoreCase) s = s.toLowerCase();
        return s;
    };
}

// LCS por linha, com corte de prefixo/sufixo comum para segurar o custo
function diffLines(aKeys, bKeys) {
    const ops = [];
    const aLen = aKeys.length, bLen = bKeys.length;

    let start = 0;
    while (start < aLen && start < bLen && aKeys[start] === bKeys[start]) start++;

    let aEnd = aLen, bEnd = bLen;
    while (aEnd > start && bEnd > start && aKeys[aEnd - 1] === bKeys[bEnd - 1]) { aEnd--; bEnd--; }

    for (let i = 0; i < start; i++) ops.push({ t: 'eq', a: i, b: i });

    const m = aEnd - start, n = bEnd - start;
    let simplified = false;

    if (m === 0 || n === 0 || m * n > DIFF_CELL_LIMIT) {
        simplified = m > 0 && n > 0;
        for (let i = start; i < aEnd; i++) ops.push({ t: 'del', a: i });
        for (let j = start; j < bEnd; j++) ops.push({ t: 'add', b: j });
    } else {
        const w  = n + 1;
        const dp = new Uint32Array((m + 1) * w);
        for (let i = m - 1; i >= 0; i--) {
            for (let j = n - 1; j >= 0; j--) {
                dp[i * w + j] = aKeys[start + i] === bKeys[start + j]
                    ? dp[(i + 1) * w + j + 1] + 1
                    : Math.max(dp[(i + 1) * w + j], dp[i * w + j + 1]);
            }
        }
        let i = 0, j = 0;
        while (i < m && j < n) {
            if (aKeys[start + i] === bKeys[start + j]) { ops.push({ t: 'eq', a: start + i, b: start + j }); i++; j++; }
            else if (dp[(i + 1) * w + j] >= dp[i * w + j + 1]) { ops.push({ t: 'del', a: start + i }); i++; }
            else { ops.push({ t: 'add', b: start + j }); j++; }
        }
        while (i < m) { ops.push({ t: 'del', a: start + i }); i++; }
        while (j < n) { ops.push({ t: 'add', b: start + j }); j++; }
    }

    for (let i = aEnd; i < aLen; i++) ops.push({ t: 'eq', a: i, b: bEnd + (i - aEnd) });

    return { ops, simplified };
}

function setBadge(id, text) {
    const el = $(id);
    if (text === null) { el.style.display = 'none'; return; }
    el.textContent = text;
    el.style.removeProperty('display');
}

function statusError(message) {
    const statusEl = $('diff-status');
    statusEl.innerHTML = '<span class="text-danger"><i class="bi bi-x-circle-fill me-1" aria-hidden="true"></i></span>';
    statusEl.firstChild.appendChild(document.createTextNode(message));
}

function runDiff() {
    const statusEl = $('diff-status');
    const outEl    = $('diff-output');

    statusEl.innerHTML = '';
    outEl.classList.add('d-none');
    outEl.innerHTML = '';
    setBadge('diff-add-badge', null);
    setBadge('diff-del-badge', null);
    setBadge('diff-chg-badge', null);

    if (!$('diff-left').value.trim() && !$('diff-right').value.trim()) {
        statusEl.innerHTML = '<span class="text-muted fst-italic">Cole conteúdo nos dois lados para comparar.</span>';
        return;
    }

    if ($('diff-mode').value === 'json') runJsonDiff();
    else runTextDiff();
}

// ── Modo JSON: lista de mudanças por caminho ─────────────────────────────

function runJsonDiff() {
    const statusEl = $('diff-status');
    const outEl    = $('diff-output');
    const sides = [['diff-left', 'Original'], ['diff-right', 'Modificado']];
    const values = [];

    for (const [id, label] of sides) {
        const raw = $(id).value.trim();
        if (!raw) { statusError(`Lado "${label}" está vazio — no modo JSON os dois lados precisam de um JSON.`); return; }
        const res = parseJsonSide(raw, label);
        if (!res.ok) { statusError(res.message); return; }
        values.push(res.value);
    }

    const changes = diffJson(values[0], values[1], { arrayKey: $('diff-array-key').value });
    if (!changes.length) {
        statusEl.innerHTML = '<span class="diff-ok"><i class="bi bi-check-circle-fill me-1" aria-hidden="true"></i>Sem diferenças — os JSONs são equivalentes (ordem das chaves e formatação são ignoradas).</span>';
        return;
    }

    const count = op => changes.filter(c => c.op === op).length;
    setBadge('diff-add-badge', `+${count('add')}`);
    setBadge('diff-chg-badge', `~${count('chg')}`);
    setBadge('diff-del-badge', `−${count('del')}`);

    const frag = document.createDocumentFragment();
    const span = (cls, text) => { const s = document.createElement('span'); s.className = cls; s.textContent = text; return s; };

    for (const c of changes) {
        const row = document.createElement('div');
        const cls = c.op === 'add' ? 'diff-add' : c.op === 'del' ? 'diff-del' : 'diff-chg';
        row.className = `diff-row diff-change ${cls}`;
        const sign = span('diff-sign', c.op === 'add' ? '+' : c.op === 'del' ? '−' : '~');
        const body = document.createElement('span');
        body.className = 'diff-text';
        body.appendChild(span('diff-path', c.path));
        if (c.op === 'chg') {
            body.append(': ', span('diff-val diff-hl-del', formatJsonValue(c.from)), ' → ', span('diff-val diff-hl-add', formatJsonValue(c.to)));
        } else if (c.op === 'add') {
            body.append(': ', span('diff-val', formatJsonValue(c.value)));
        }
        row.append(sign, body);
        frag.appendChild(row);
    }
    outEl.classList.remove('diff-split-out');
    outEl.appendChild(frag);
    outEl.classList.remove('d-none');
}

// ── Modo Texto: por linha, unificado ou lado a lado ──────────────────────

function runTextDiff() {
    const leftRaw  = $('diff-left').value;
    const rightRaw = $('diff-right').value;
    const statusEl = $('diff-status');
    const outEl    = $('diff-output');

    // Lado vazio vira zero linhas (e não uma linha em branco), evitando ruído no diff
    const aLines = leftRaw.trim()  ? splitDiffLines(leftRaw)  : [];
    const bLines = rightRaw.trim() ? splitDiffLines(rightRaw) : [];
    const norm   = diffNormalizer();
    const { ops, simplified } = diffLines(aLines.map(norm), bLines.map(norm));

    const added   = ops.filter(o => o.t === 'add').length;
    const removed = ops.filter(o => o.t === 'del').length;

    if (!added && !removed) {
        statusEl.innerHTML = '<span class="diff-ok"><i class="bi bi-check-circle-fill me-1" aria-hidden="true"></i>Sem diferenças — os dois lados são idênticos.</span>';
        return;
    }

    setBadge('diff-add-badge', `+${added}`);
    setBadge('diff-del-badge', `−${removed}`);

    if (simplified) {
        statusEl.innerHTML = '<span class="text-warning"><i class="bi bi-exclamation-triangle-fill me-1" aria-hidden="true"></i>Conteúdo grande demais para alinhar linha a linha — exibindo remoções e inclusões em bloco.</span>';
    }

    const split = $('diff-view').value === 'split';
    outEl.classList.toggle('diff-split-out', split);
    renderDiff(ops, aLines, bLines, split);
    outEl.classList.remove('d-none');
}

// Compara token a token respeitando as opções de ignorar espaços/caixa
function tokenKey() {
    const ignoreWs   = $('diff-opt-ws').checked;
    const ignoreCase = $('diff-opt-case').checked;
    return t => {
        if (ignoreWs && /^\s+$/.test(t)) return ' ';
        return ignoreCase ? t.toLowerCase() : t;
    };
}

// Pareia remoções com inclusões do mesmo bloco de mudança (i-ésima com i-ésima) e calcula
// o destaque intra-linha. Devolve os blocos para a visão lado a lado.
function pairChanges(ops, aLines, bLines) {
    const key = tokenKey();
    const blocks = [];   // { start, end, dels: [op], adds: [op] } sobre índices de ops
    for (let i = 0; i < ops.length;) {
        if (ops[i].t === 'eq') { i++; continue; }
        const block = { start: i, dels: [], adds: [] };
        while (i < ops.length && ops[i].t !== 'eq') { (ops[i].t === 'del' ? block.dels : block.adds).push(ops[i]); i++; }
        block.end = i;
        const n = Math.min(block.dels.length, block.adds.length);
        for (let k = 0; k < n; k++) {
            const d = block.dels[k], a = block.adds[k];
            const res = inlineDiff(aLines[d.a], bLines[a.b], key);
            // Sem nenhum trecho em comum, destacar a linha toda não informa nada
            const hasCommon = res.a.some(s => !s.changed && s.text.trim());
            if (hasCommon) { d.segs = res.a; a.segs = res.b; }
        }
        blocks.push(block);
    }
    return blocks;
}

function fillText(el, text, segs, hlClass) {
    if (!segs) { el.textContent = text; return; }
    for (const seg of segs) {
        if (seg.changed) {
            const mark = document.createElement('span');
            mark.className = hlClass;
            mark.textContent = seg.text;
            el.appendChild(mark);
        } else {
            el.appendChild(document.createTextNode(seg.text));
        }
    }
}

function cell(cls, text) {
    const s = document.createElement('span');
    s.className = cls;
    if (text !== undefined) s.textContent = text;
    return s;
}

function renderDiff(ops, aLines, bLines, split) {
    const outEl  = $('diff-output');
    const frag   = document.createDocumentFragment();
    const blocks = pairChanges(ops, aLines, bLines);

    // Itens de exibição: unificada = uma op por linha; lado a lado = esquerda/direita lado a lado
    let items;
    if (!split) {
        items = ops.map(op => ({ eq: op.t === 'eq', op }));
    } else {
        items = [];
        let cursor = 0;
        const pushEq = upTo => { for (; cursor < upTo; cursor++) items.push({ eq: true, l: ops[cursor], r: ops[cursor] }); };
        for (const b of blocks) {
            pushEq(b.start);
            const rows = Math.max(b.dels.length, b.adds.length);
            for (let k = 0; k < rows; k++) items.push({ eq: false, l: b.dels[k], r: b.adds[k] });
            cursor = b.end;
        }
        pushEq(ops.length);
    }

    // Marca quais itens iguais ficam visíveis (contexto ao redor das mudanças)
    const keep = new Array(items.length).fill(false);
    items.forEach((it, idx) => {
        if (it.eq) return;
        const from = Math.max(0, idx - DIFF_CONTEXT);
        const to   = Math.min(items.length - 1, idx + DIFF_CONTEXT);
        for (let k = from; k <= to; k++) keep[k] = true;
    });

    const makeUnifiedRow = ({ op }) => {
        const row = document.createElement('div');
        row.className = 'diff-row' + (op.t === 'add' ? ' diff-add' : op.t === 'del' ? ' diff-del' : '');
        const text = cell('diff-text');
        if (op.t === 'add') fillText(text, bLines[op.b], op.segs, 'diff-hl-add');
        else fillText(text, aLines[op.a], op.segs, 'diff-hl-del');
        row.append(
            cell('diff-ln', op.a !== undefined ? op.a + 1 : ''),
            cell('diff-ln', op.b !== undefined ? op.b + 1 : ''),
            cell('diff-sign', op.t === 'add' ? '+' : op.t === 'del' ? '−' : ' '),
            text,
        );
        return row;
    };

    const makeHalf = (op, side) => {
        const half = document.createElement('div');
        half.className = 'diff-half' + (!op ? ' diff-empty' : op.t === 'add' ? ' diff-add' : op.t === 'del' ? ' diff-del' : '');
        if (!op) { half.append(cell('diff-ln'), cell('diff-sign'), cell('diff-text')); return half; }
        const text = cell('diff-text');
        if (side === 'l') fillText(text, aLines[op.a], op.t === 'del' ? op.segs : null, 'diff-hl-del');
        else fillText(text, bLines[op.b], op.t === 'add' ? op.segs : null, 'diff-hl-add');
        half.append(
            cell('diff-ln', (side === 'l' ? op.a : op.b) + 1),
            cell('diff-sign', op.t === 'add' ? '+' : op.t === 'del' ? '−' : ' '),
            text,
        );
        return half;
    };

    const makeSplitRow = ({ l, r }) => {
        const row = document.createElement('div');
        row.className = 'diff-srow';
        row.append(makeHalf(l, 'l'), makeHalf(r, 'r'));
        return row;
    };

    let skipped = 0;
    const flushSkip = () => {
        if (!skipped) return;
        const el = document.createElement('div');
        el.className = 'diff-skip';
        el.textContent = `⋯ ${skipped} linha${skipped > 1 ? 's' : ''} sem alteração`;
        frag.appendChild(el);
        skipped = 0;
    };

    items.forEach((it, idx) => {
        if (it.eq && !keep[idx]) { skipped++; return; }
        flushSkip();
        frag.appendChild(split ? makeSplitRow(it) : makeUnifiedRow(it));
    });
    flushSkip();

    outEl.appendChild(frag);
}

// Reexecuta sempre que já há resultado ou mensagem (inclusive "Sem diferenças" e erros)
function rerunIfShowing() {
    if (!$('diff-output').classList.contains('d-none') || $('diff-status').textContent.trim()) runDiff();
}

function formatDiffJson() {
    const sortKeys = $('diff-opt-sort').checked;
    const statusEl = $('diff-status');
    const sides = [
        ['diff-left',  'Original'],
        ['diff-right', 'Modificado'],
    ];

    // Valida os dois lados antes de reescrever qualquer campo
    const formatted = [];
    for (const [id, label] of sides) {
        const el  = $(id);
        const raw = el.value.trim();
        if (!raw) continue;
        try {
            const parsed = JSON.parse(raw);
            formatted.push([el, JSON.stringify(sortKeys ? sortJsonKeys(parsed) : parsed, null, 2)]);
        } catch (err) {
            const info = describeJsonError(raw, err);
            $('diff-output').classList.add('d-none');
            $('diff-output').innerHTML = '';
            setBadge('diff-add-badge', null);
            setBadge('diff-del-badge', null);
            setBadge('diff-chg-badge', null);
            statusEl.innerHTML = '<span class="text-danger"><i class="bi bi-x-circle-fill me-1" aria-hidden="true"></i></span>';
            statusEl.firstChild.appendChild(document.createTextNode(`Lado "${label}" não é um JSON válido — ${info.text}`));
            return;
        }
    }
    formatted.forEach(([el, text]) => { el.value = text; });
    runDiff();
}

function swapDiffSides() {
    const left  = $('diff-left');
    const right = $('diff-right');
    [left.value, right.value] = [right.value, left.value];
    rerunIfShowing();
}

function clearDiff() {
    $('diff-left').value = '';
    $('diff-right').value = '';
    $('diff-status').innerHTML = '';
    $('diff-output').classList.add('d-none');
    $('diff-output').innerHTML = '';
    setBadge('diff-add-badge', null);
    setBadge('diff-del-badge', null);
    setBadge('diff-chg-badge', null);
}

// Desabilita o que não vale para o modo atual (Visão/Ignorar só no Texto; Chave de array só no JSON)
function syncDiffControls() {
    const json = $('diff-mode').value === 'json';
    ['diff-view', 'diff-opt-ws', 'diff-opt-case'].forEach(id => { $(id).disabled = json; });
    $('diff-array-key').disabled = !json;
}

export default {
    id: 'diff',
    name: 'Diff de Texto / JSON',
    icon: 'bi-file-diff',
    category: 'formatar',
    keywords: 'comparar diferenca',
    template,
    persist: ['diff-left', 'diff-right', 'diff-opt-ws', 'diff-opt-case', 'diff-opt-sort', 'diff-mode', 'diff-view', 'diff-array-key'],
    shortcuts: { run: '[data-action="run"]', clear: '[data-action="clear"]' },
    init(el) {
        // Trocar de modo/visão redesenha o resultado já exibido, sem precisar clicar em Comparar
        el.addEventListener('change', e => {
            if (!e.target.closest('#diff-mode, #diff-view, #diff-opt-ws, #diff-opt-case, #diff-array-key')) return;
            syncDiffControls();
            rerunIfShowing();
        });
        syncDiffControls();
        // A restauração dos campos roda depois do init
        setTimeout(syncDiffControls, 0);
    },
    actions: { run: runDiff, formatJson: formatDiffJson, swap: swapDiffSides, clear: clearDiff },
};
