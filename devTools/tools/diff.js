import { $ } from '../js/core/dom.js';
import { describeJsonError, sortJsonKeys } from '../js/shared/json.js';

const DIFF_CONTEXT = 3;        // linhas iguais mantidas ao redor de cada mudança
const DIFF_CELL_LIMIT = 4e6;   // teto da matriz LCS (~16 MB) antes do modo simplificado

const template = `
    <div class="row g-2">
        <div class="col-md-6">
            <label class="form-label small fw-semibold mb-1" for="diff-left">Original</label>
            <textarea id="diff-left" class="form-control form-control-sm editor editor-mid" spellcheck="false"
                placeholder="Cole aqui o texto/JSON original..."></textarea>
        </div>
        <div class="col-md-6">
            <label class="form-label small fw-semibold mb-1" for="diff-right">Modificado</label>
            <textarea id="diff-right" class="form-control form-control-sm editor editor-mid" spellcheck="false"
                placeholder="Cole aqui a versão para comparar..."></textarea>
        </div>
    </div>

    <div class="d-flex gap-3 flex-wrap small">
        <div class="form-check">
            <input class="form-check-input" type="checkbox" id="diff-opt-ws">
            <label class="form-check-label" for="diff-opt-ws">Ignorar espaços</label>
        </div>
        <div class="form-check">
            <input class="form-check-input" type="checkbox" id="diff-opt-case">
            <label class="form-check-label" for="diff-opt-case">Ignorar maiúsc./minúsc.</label>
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
        <span id="diff-del-badge" data-announce class="badge bg-danger" style="display:none!important"></span>
    </div>

    <div id="diff-status" data-announce class="small"></div>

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

function runDiff() {
    const leftRaw  = $('diff-left').value;
    const rightRaw = $('diff-right').value;
    const statusEl = $('diff-status');
    const outEl    = $('diff-output');
    const addBadge = $('diff-add-badge');
    const delBadge = $('diff-del-badge');

    statusEl.innerHTML = '';
    outEl.classList.add('d-none');
    outEl.innerHTML = '';
    addBadge.style.display = 'none';
    delBadge.style.display = 'none';

    if (!leftRaw.trim() && !rightRaw.trim()) {
        statusEl.innerHTML = '<span class="text-muted fst-italic">Cole conteúdo nos dois lados para comparar.</span>';
        return;
    }

    // Lado vazio vira zero linhas (e não uma linha em branco), evitando ruído no diff
    const aLines = leftRaw.trim()  ? splitDiffLines(leftRaw)  : [];
    const bLines = rightRaw.trim() ? splitDiffLines(rightRaw) : [];
    const norm   = diffNormalizer();
    const { ops, simplified } = diffLines(aLines.map(norm), bLines.map(norm));

    const added   = ops.filter(o => o.t === 'add').length;
    const removed = ops.filter(o => o.t === 'del').length;

    if (!added && !removed) {
        statusEl.innerHTML = '<span class="text-success"><i class="bi bi-check-circle-fill me-1" aria-hidden="true"></i>Sem diferenças — os dois lados são idênticos.</span>';
        return;
    }

    addBadge.textContent = `+${added}`;
    delBadge.textContent = `−${removed}`;
    addBadge.style.removeProperty('display');
    delBadge.style.removeProperty('display');

    if (simplified) {
        statusEl.innerHTML = '<span class="text-warning"><i class="bi bi-exclamation-triangle-fill me-1" aria-hidden="true"></i>Conteúdo grande demais para alinhar linha a linha — exibindo remoções e inclusões em bloco.</span>';
    }

    renderDiff(ops, aLines, bLines);
    outEl.classList.remove('d-none');
}

function renderDiff(ops, aLines, bLines) {
    const outEl = $('diff-output');
    const frag  = document.createDocumentFragment();

    // Marca quais linhas iguais ficam visíveis (contexto ao redor das mudanças)
    const keep = new Array(ops.length).fill(false);
    ops.forEach((op, idx) => {
        if (op.t === 'eq') return;
        const from = Math.max(0, idx - DIFF_CONTEXT);
        const to   = Math.min(ops.length - 1, idx + DIFF_CONTEXT);
        for (let k = from; k <= to; k++) keep[k] = true;
    });

    const makeRow = (op) => {
        const row = document.createElement('div');
        row.className = 'diff-row' + (op.t === 'add' ? ' diff-add' : op.t === 'del' ? ' diff-del' : '');

        const lnA = document.createElement('span');
        lnA.className = 'diff-ln';
        lnA.textContent = op.a !== undefined ? op.a + 1 : '';

        const lnB = document.createElement('span');
        lnB.className = 'diff-ln';
        lnB.textContent = op.b !== undefined ? op.b + 1 : '';

        const sign = document.createElement('span');
        sign.className = 'diff-sign';
        sign.textContent = op.t === 'add' ? '+' : op.t === 'del' ? '−' : ' ';

        const text = document.createElement('span');
        text.className = 'diff-text';
        text.textContent = op.t === 'add' ? bLines[op.b] : aLines[op.a];

        row.append(lnA, lnB, sign, text);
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

    ops.forEach((op, idx) => {
        if (op.t === 'eq' && !keep[idx]) { skipped++; return; }
        flushSkip();
        frag.appendChild(makeRow(op));
    });
    flushSkip();

    outEl.appendChild(frag);
}

function formatDiffJson() {
    const sortKeys = $('diff-opt-sort').checked;
    const statusEl = $('diff-status');
    const sides = [
        ['diff-left',  'Original'],
        ['diff-right', 'Modificado'],
    ];

    for (const [id, label] of sides) {
        const el  = $(id);
        const raw = el.value.trim();
        if (!raw) continue;
        try {
            const parsed = JSON.parse(raw);
            el.value = JSON.stringify(sortKeys ? sortJsonKeys(parsed) : parsed, null, 2);
        } catch (err) {
            const info = describeJsonError(raw, err);
            statusEl.innerHTML = '<span class="text-danger"><i class="bi bi-x-circle-fill me-1" aria-hidden="true"></i></span>';
            statusEl.firstChild.appendChild(document.createTextNode(`Lado "${label}" não é um JSON válido — ${info.text}`));
            return;
        }
    }
    runDiff();
}

function swapDiffSides() {
    const left  = $('diff-left');
    const right = $('diff-right');
    [left.value, right.value] = [right.value, left.value];
    if (!$('diff-output').classList.contains('d-none')) runDiff();
}

function clearDiff() {
    $('diff-left').value = '';
    $('diff-right').value = '';
    $('diff-status').innerHTML = '';
    $('diff-output').classList.add('d-none');
    $('diff-output').innerHTML = '';
    $('diff-add-badge').style.display = 'none';
    $('diff-del-badge').style.display = 'none';
}

export default {
    id: 'diff',
    name: 'Diff de Texto / JSON',
    icon: 'bi-file-diff',
    category: 'formatar',
    keywords: 'comparar diferenca',
    template,
    persist: ['diff-left', 'diff-right', 'diff-opt-ws', 'diff-opt-case', 'diff-opt-sort'],
    shortcuts: { run: '[data-action="run"]', clear: '[data-action="clear"]' },
    actions: { run: runDiff, formatJson: formatDiffJson, swap: swapDiffSides, clear: clearDiff },
};
