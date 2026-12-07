// Diff de texto e JSON:
//   Linhas: LCS por linha, visão unificada ou lado a lado, com a parte alterada destacada dentro da linha
//   JSON por caminho: lista de mudanças ($.config.timeout: 30 → 60), sem ruído de ordem de chaves e formatação
import { $, copyWithFeedback } from '../js/core/dom.js';
import { describeJsonError, sortJsonKeys } from '../js/shared/json.js';
import { diffSeq, splitLines, pairChanges, inlineDiff, jsonDiff, jsonDiffText, previewValue } from '../js/shared/diff.js';

const DIFF_CONTEXT = 3;   // linhas iguais mantidas ao redor de cada mudança

const radio = (name, id, value, label, checked = false) => `
    <input type="radio" class="btn-check" name="${name}" id="${id}" value="${value}" autocomplete="off"${checked ? ' checked' : ''}>
    <label class="btn btn-outline-secondary" for="${id}">${label}</label>`;

const template = `
    <div class="row g-2">
        <div class="col-md-6">
            <label class="form-label small fw-semibold mb-1" for="diff-left">Original</label>
            <textarea id="diff-left" class="form-control form-control-sm editor editor-diff" spellcheck="false"
                placeholder="Cole aqui o texto/JSON original..."></textarea>
        </div>
        <div class="col-md-6">
            <label class="form-label small fw-semibold mb-1" for="diff-right">Modificado</label>
            <textarea id="diff-right" class="form-control form-control-sm editor editor-diff" spellcheck="false"
                placeholder="Cole aqui a versão para comparar..."></textarea>
        </div>
    </div>

    <div class="d-flex gap-3 flex-wrap align-items-center small">
        <div class="btn-group btn-group-sm" role="group" aria-label="Modo de comparação">
            ${radio('diff-mode', 'diff-mode-lines', 'lines', '<i class="bi bi-list-ol me-1" aria-hidden="true"></i>Linhas', true)}
            ${radio('diff-mode', 'diff-mode-json', 'json', '<i class="bi bi-braces me-1" aria-hidden="true"></i>JSON por caminho')}
        </div>
        <div class="btn-group btn-group-sm" role="group" aria-label="Visão do diff" id="diff-view-group">
            ${radio('diff-view', 'diff-view-unified', 'unified', 'Unificado', true)}
            ${radio('diff-view', 'diff-view-split', 'split', 'Lado a lado')}
        </div>

        <div class="d-flex gap-3 flex-wrap" id="diff-opts-lines">
            <div class="form-check mb-0">
                <input class="form-check-input" type="checkbox" id="diff-opt-ws">
                <label class="form-check-label" for="diff-opt-ws">Ignorar espaços</label>
            </div>
            <div class="form-check mb-0">
                <input class="form-check-input" type="checkbox" id="diff-opt-case">
                <label class="form-check-label" for="diff-opt-case">Ignorar maiúsc./minúsc.</label>
            </div>
            <div class="form-check mb-0">
                <input class="form-check-input" type="checkbox" id="diff-opt-sort" checked>
                <label class="form-check-label" for="diff-opt-sort" title="Ao formatar, ordena as chaves do JSON alfabeticamente">Ordenar chaves (JSON)</label>
            </div>
        </div>
        <div class="d-flex gap-2 flex-wrap align-items-center d-none" id="diff-opts-json">
            <div class="form-check mb-0">
                <input class="form-check-input" type="checkbox" id="diff-opt-keyed" checked>
                <label class="form-check-label" for="diff-opt-keyed" title="Itens de arrays de objetos são casados pelo valor desta chave, em qualquer ordem">Casar itens de arrays pela chave</label>
            </div>
            <input type="text" id="diff-opt-key" class="form-control form-control-sm diff-key-input font-monospace" value="id" maxlength="40"
                aria-label="Chave para casar itens de arrays" spellcheck="false" autocomplete="off">
        </div>
    </div>

    <div class="d-flex gap-2 align-items-center flex-wrap">
        <button type="button" data-action="run" class="btn btn-sm btn-accent">
            <i class="bi bi-arrow-left-right me-1" aria-hidden="true"></i>Comparar
        </button>
        <button type="button" data-action="formatJson" class="btn btn-sm btn-outline-success" id="diff-format-btn" title="Formata os dois lados como JSON antes de comparar">
            <i class="bi bi-braces me-1" aria-hidden="true"></i>Formatar JSON
        </button>
        <button type="button" data-action="swap" class="btn btn-sm btn-outline-secondary" title="Trocar os lados" aria-label="Trocar os lados">
            <i class="bi bi-arrow-down-up" aria-hidden="true"></i>
        </button>
        <button type="button" data-action="copy" id="diff-copy-btn" class="btn btn-sm btn-outline-secondary" hidden>
            <i class="bi bi-clipboard" aria-hidden="true"></i> Copiar
        </button>
        <button type="button" data-action="clear" class="btn btn-sm btn-outline-danger">
            <i class="bi bi-x-lg me-1" aria-hidden="true"></i>Limpar
        </button>
        <span class="ms-auto d-flex gap-1" id="diff-summary" data-announce></span>
    </div>

    <div id="diff-status" data-announce class="small"></div>

    <div id="diff-output" class="diff-out mono-box" hidden></div>`;

// ── ESTADO DA ÚLTIMA COMPARAÇÃO (para copiar) ─────────────────────
let lastText = '';

const mode = () => document.querySelector('input[name="diff-mode"]:checked')?.value || 'lines';
const view = () => document.querySelector('input[name="diff-view"]:checked')?.value || 'unified';

function normalizer() {
    const ignoreWs = $('diff-opt-ws').checked;
    const ignoreCase = $('diff-opt-case').checked;
    return line => {
        let s = line;
        if (ignoreWs) s = s.replace(/\s+/g, ' ').trim();
        if (ignoreCase) s = s.toLowerCase();
        return s;
    };
}

// ── RESULTADO: RESUMO, STATUS, SAÍDA ──────────────────────────────
function resetOutput() {
    $('diff-status').replaceChildren();
    $('diff-output').hidden = true;
    $('diff-output').replaceChildren();
    $('diff-summary').replaceChildren();
    $('diff-copy-btn').hidden = true;
    lastText = '';
}

function setSummary(parts) {
    $('diff-summary').replaceChildren(...parts.filter(([n]) => n).map(([n, sign, cls, label]) => {
        const b = document.createElement('span');
        b.className = `badge ${cls}`;
        b.textContent = `${sign}${n}`;
        b.title = `${n} ${label}`;
        return b;
    }));
}

function setStatus(kind, text, action) {
    const icon = { ok: 'bi-check-circle-fill text-success', warn: 'bi-exclamation-triangle-fill text-warning', error: 'bi-x-circle-fill text-danger', hint: 'bi-lightbulb text-body-secondary' }[kind];
    const el = $('diff-status');
    const span = document.createElement('span');
    span.className = kind === 'error' ? 'text-danger' : kind === 'ok' ? 'text-success' : '';
    span.innerHTML = `<i class="bi ${icon} me-1" aria-hidden="true"></i>`;
    span.append(text);
    el.replaceChildren(span);
    if (action) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'btn btn-link btn-sm p-0 ms-2 align-baseline';
        btn.textContent = action.label;
        btn.addEventListener('click', action.run);
        el.append(btn);
    }
}

// Mantém só as linhas iguais próximas de alguma mudança; o resto vira "⋯ N linhas sem alteração"
function withContext(items, isEq, render, out, columns = 1) {
    const keep = new Array(items.length).fill(false);
    items.forEach((it, idx) => {
        if (isEq(it)) return;
        for (let k = Math.max(0, idx - DIFF_CONTEXT); k <= Math.min(items.length - 1, idx + DIFF_CONTEXT); k++) keep[k] = true;
    });
    let skipped = 0;
    const flush = () => {
        if (!skipped) return;
        const el = document.createElement('div');
        el.className = 'diff-skip';
        if (columns > 1) el.style.gridColumn = `1 / span ${columns}`;
        el.textContent = `⋯ ${skipped} linha${skipped > 1 ? 's' : ''} sem alteração`;
        out.append(el);
        skipped = 0;
    };
    items.forEach((it, idx) => {
        if (isEq(it) && !keep[idx]) { skipped++; return; }
        flush();
        out.append(...[render(it)].flat());
    });
    flush();
}

// Texto da linha, com a parte alterada em <mark> quando houver
function textCell(text, segments, cls = 'diff-text') {
    const el = document.createElement('span');
    el.className = cls;
    if (!segments) { el.textContent = text; return el; }
    for (const seg of segments) {
        if (seg.changed) {
            const mark = document.createElement('mark');
            mark.className = 'diff-word';
            mark.textContent = seg.text;
            el.append(mark);
        } else el.append(seg.text);
    }
    return el;
}

function lnCell(n) {
    const el = document.createElement('span');
    el.className = 'diff-ln';
    el.textContent = n === undefined ? '' : n + 1;
    return el;
}

// ── MODO LINHAS ───────────────────────────────────────────────────
function runLines(leftRaw, rightRaw) {
    // Lado vazio vira zero linhas (e não uma linha em branco), evitando ruído no diff
    const aLines = leftRaw.trim() ? splitLines(leftRaw) : [];
    const bLines = rightRaw.trim() ? splitLines(rightRaw) : [];
    const norm = normalizer();
    const { ops, simplified } = diffSeq(aLines.map(norm), bLines.map(norm));

    const added = ops.filter(o => o.t === 'add').length;
    const removed = ops.filter(o => o.t === 'del').length;
    if (!added && !removed) { setStatus('ok', 'Sem diferenças: os dois lados são idênticos.'); return; }

    // Destaque intra-linha: pares removido/incluído do mesmo bloco que são parecidos
    const segA = new Map(), segB = new Map();
    const rows = pairChanges(ops, (a, b) => {
        const inline = inlineDiff(aLines[a], bLines[b]);
        if (inline) { segA.set(a, inline.left); segB.set(b, inline.right); }
        return !!inline;
    });
    const modified = rows.filter(r => r.t === 'mod').length;
    // Segmentos de tentativas que não viraram par não valem
    const paired = new Set(rows.filter(r => r.t === 'mod').flatMap(r => [`a${r.a}`, `b${r.b}`]));
    for (const k of segA.keys()) if (!paired.has(`a${k}`)) segA.delete(k);
    for (const k of segB.keys()) if (!paired.has(`b${k}`)) segB.delete(k);

    setSummary([[added, '+', 'text-bg-success', 'linhas incluídas'], [removed, '−', 'text-bg-danger', 'linhas removidas']]);
    if (simplified) setStatus('warn', 'Conteúdo grande demais para alinhar linha a linha: exibindo remoções e inclusões em bloco.');
    else if (bothJson(leftRaw, rightRaw)) {
        setStatus('hint', 'Os dois lados são JSON: o modo por caminho ignora a ordem das chaves e a formatação.',
            { label: 'Comparar por caminho', run: () => { $('diff-mode-json').checked = true; onModeChange(); runDiff(); } });
    }

    const out = $('diff-output');
    out.className = `diff-out mono-box ${view() === 'split' ? 'diff-split' : 'diff-unified'}`;
    out.setAttribute('aria-label', `Diferenças ${view() === 'split' ? 'lado a lado' : 'unificadas'}: ${added} incluídas, ${removed} removidas, ${modified} com destaque da parte alterada`);

    if (view() === 'split') {
        withContext(rows, r => r.t === 'eq', r => {
            const leftCls = r.t === 'del' || r.t === 'mod' ? ' diff-del' : r.t === 'add' ? ' diff-empty' : '';
            const rightCls = r.t === 'add' || r.t === 'mod' ? ' diff-add' : r.t === 'del' ? ' diff-empty' : '';
            const a = document.createElement('div');
            a.className = `diff-cell${leftCls}`;
            a.append(lnCell(r.a), textCell(r.a === undefined ? '' : aLines[r.a], segA.get(r.a)));
            const b = document.createElement('div');
            b.className = `diff-cell${rightCls}`;
            b.append(lnCell(r.b), textCell(r.b === undefined ? '' : bLines[r.b], segB.get(r.b)));
            if (r.a === undefined) a.setAttribute('aria-hidden', 'true');
            if (r.b === undefined) b.setAttribute('aria-hidden', 'true');
            return [a, b];
        }, out, 2);
    } else {
        withContext(ops, o => o.t === 'eq', o => {
            const row = document.createElement('div');
            row.className = 'diff-row' + (o.t === 'add' ? ' diff-add' : o.t === 'del' ? ' diff-del' : '');
            const sign = document.createElement('span');
            sign.className = 'diff-sign';
            sign.textContent = o.t === 'add' ? '+' : o.t === 'del' ? '−' : ' ';
            const text = o.t === 'add' ? textCell(bLines[o.b], segB.get(o.b)) : textCell(aLines[o.a], o.t === 'del' ? segA.get(o.a) : null);
            row.append(lnCell(o.a), lnCell(o.b), sign, text);
            return row;
        }, out);
    }

    lastText = ops.map(o => o.t === 'add' ? `+ ${bLines[o.b]}` : o.t === 'del' ? `- ${aLines[o.a]}` : `  ${aLines[o.a]}`).join('\n');
    out.hidden = false;
    $('diff-copy-btn').hidden = false;
}

function bothJson(a, b) {
    if (!/^\s*[[{]/.test(a) || !/^\s*[[{]/.test(b)) return false;
    try { JSON.parse(a); JSON.parse(b); return true; } catch { return false; }
}

// ── MODO JSON POR CAMINHO ─────────────────────────────────────────
function parseSide(raw, label) {
    try { return { value: JSON.parse(raw) }; }
    catch (err) { return { error: `Lado "${label}" não é um JSON válido: ${describeJsonError(raw, err).text}` }; }
}

function runJson(leftRaw, rightRaw) {
    const a = parseSide(leftRaw.trim() || 'null', 'Original');
    const b = parseSide(rightRaw.trim() || 'null', 'Modificado');
    const error = a.error || b.error;
    if (error) {
        setStatus('error', error, { label: 'Comparar por linhas', run: () => { $('diff-mode-lines').checked = true; onModeChange(); runDiff(); } });
        return;
    }

    const arrayKey = $('diff-opt-keyed').checked ? $('diff-opt-key').value.trim() : '';
    const changes = jsonDiff(a.value, b.value, { arrayKey });
    if (!changes.length) { setStatus('ok', 'Sem diferenças: os dois JSON têm o mesmo conteúdo (ordem das chaves e formatação não contam).'); return; }

    const count = op => changes.filter(c => c.op === op).length;
    setSummary([[count('+'), '+', 'text-bg-success', 'incluídos'], [count('-'), '−', 'text-bg-danger', 'removidos'], [count('~'), '~', 'text-bg-warning', 'alterados']]);

    const out = $('diff-output');
    out.className = 'diff-out mono-box diff-json';
    out.setAttribute('aria-label', `${changes.length} mudança${changes.length > 1 ? 's' : ''} por caminho`);
    const list = document.createElement('ul');
    list.className = 'list-unstyled mb-0';
    for (const c of changes) {
        const li = document.createElement('li');
        li.className = `diff-change diff-change-${{ '+': 'add', '-': 'del', '~': 'mod' }[c.op]}`;
        const sign = document.createElement('span');
        sign.className = 'diff-sign';
        sign.textContent = c.op === '-' ? '−' : c.op;
        sign.setAttribute('aria-label', { '+': 'incluído', '-': 'removido', '~': 'alterado' }[c.op]);
        const path = document.createElement('span');
        path.className = 'diff-path';
        path.textContent = c.path;
        li.append(sign, path);
        const val = (text, cls) => { const s = document.createElement('span'); s.className = cls; s.textContent = text; return s; };
        if (c.op === '~') li.append(': ', val(previewValue(c.from), 'diff-from'), ' → ', val(previewValue(c.to), 'diff-to'));
        else if (c.op === '+') li.append(': ', val(previewValue(c.to), 'diff-to'));
        else li.append(': ', val(previewValue(c.from), 'diff-from'));
        // Valor completo no title quando a prévia foi cortada
        const full = c.op === '~' ? `${JSON.stringify(c.from)} → ${JSON.stringify(c.to)}` : JSON.stringify(c.op === '+' ? c.to : c.from);
        if (full.length > 80) li.title = full;
        list.append(li);
    }
    out.append(list);
    lastText = jsonDiffText(changes);
    out.hidden = false;
    $('diff-copy-btn').hidden = false;
}

// ── AÇÕES ─────────────────────────────────────────────────────────
function runDiff() {
    const leftRaw = $('diff-left').value;
    const rightRaw = $('diff-right').value;
    resetOutput();
    if (!leftRaw.trim() && !rightRaw.trim()) {
        const span = document.createElement('span');
        span.className = 'text-body-secondary fst-italic';
        span.textContent = 'Cole conteúdo nos dois lados para comparar.';
        $('diff-status').append(span);
        return;
    }
    if (mode() === 'json') runJson(leftRaw, rightRaw); else runLines(leftRaw, rightRaw);
}

function formatDiffJson() {
    const sortKeys = $('diff-opt-sort').checked;
    for (const [id, label] of [['diff-left', 'Original'], ['diff-right', 'Modificado']]) {
        const el = $(id);
        const raw = el.value.trim();
        if (!raw) continue;
        const parsed = parseSide(raw, label);
        if (parsed.error) { resetOutput(); setStatus('error', parsed.error); return; }
        el.value = JSON.stringify(sortKeys ? sortJsonKeys(parsed.value) : parsed.value, null, 2);
        el.dispatchEvent(new Event('input', { bubbles: true }));   // persistência
    }
    runDiff();
}

function swapDiffSides() {
    const left = $('diff-left');
    const right = $('diff-right');
    [left.value, right.value] = [right.value, left.value];
    left.dispatchEvent(new Event('input', { bubbles: true }));
    if (!$('diff-output').hidden || $('diff-status').childElementCount) runDiff();
}

function clearDiff() {
    $('diff-left').value = '';
    $('diff-right').value = '';
    $('diff-left').dispatchEvent(new Event('input', { bubbles: true }));
    resetOutput();
}

// Opções que só fazem sentido em um dos modos ficam escondidas no outro
function onModeChange() {
    const json = mode() === 'json';
    $('diff-view-group').hidden = json;
    // d-flex tem !important e venceria o atributo hidden
    $('diff-opts-lines').classList.toggle('d-none', json);
    $('diff-opts-json').classList.toggle('d-none', !json);
    $('diff-format-btn').hidden = json;   // no modo JSON a formatação não importa
    $('diff-opt-key').disabled = !$('diff-opt-keyed').checked;
}

export default {
    id: 'diff',
    name: 'Diff de Texto / JSON',
    icon: 'bi-file-diff',
    category: 'formatar',
    keywords: 'comparar diferenca json caminho jsonpath lado a lado',
    template,
    persist: ['diff-left', 'diff-right', 'diff-opt-ws', 'diff-opt-case', 'diff-opt-sort',
        'diff-mode-lines', 'diff-mode-json', 'diff-view-unified', 'diff-view-split', 'diff-opt-keyed', 'diff-opt-key'],
    shortcuts: { run: '[data-action="run"]', copy: '#diff-copy-btn', clear: '[data-action="clear"]' },
    actions: {
        run: runDiff,
        formatJson: formatDiffJson,
        swap: swapDiffSides,
        clear: clearDiff,
        copy: btn => copyWithFeedback(btn, lastText),
    },
    init() {
        const rerun = () => { if (!$('diff-output').hidden || $('diff-status').childElementCount) runDiff(); };
        document.querySelectorAll('input[name="diff-mode"]').forEach(r => r.addEventListener('change', () => { onModeChange(); rerun(); }));
        document.querySelectorAll('input[name="diff-view"]').forEach(r => r.addEventListener('change', rerun));
        ['diff-opt-ws', 'diff-opt-case', 'diff-opt-keyed'].forEach(id => $(id).addEventListener('change', rerun));
        $('diff-opt-key').addEventListener('change', rerun);
        $('diff-opt-keyed').addEventListener('change', onModeChange);
        onModeChange();
    },
};
