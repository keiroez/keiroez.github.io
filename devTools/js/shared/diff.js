// Algoritmos do Diff, sem DOM: por linha (LCS), dentro da linha (por palavra) e JSON por caminho.

const CELL_LIMIT = 4e6;   // teto da matriz LCS (~16 MB) antes do modo simplificado

// ── LCS GENÉRICO ──────────────────────────────────────────────────
// Recebe duas listas de chaves comparáveis com ===; devolve operações eq/del/add com os índices.
// Corta prefixo/sufixo comum para segurar o custo. Acima do teto, devolve tudo como del + add.
export function diffSeq(aKeys, bKeys, limit = CELL_LIMIT) {
    const ops = [];
    const aLen = aKeys.length, bLen = bKeys.length;

    let start = 0;
    while (start < aLen && start < bLen && aKeys[start] === bKeys[start]) start++;
    let aEnd = aLen, bEnd = bLen;
    while (aEnd > start && bEnd > start && aKeys[aEnd - 1] === bKeys[bEnd - 1]) { aEnd--; bEnd--; }

    for (let i = 0; i < start; i++) ops.push({ t: 'eq', a: i, b: i });

    const m = aEnd - start, n = bEnd - start;
    let simplified = false;
    if (m === 0 || n === 0 || m * n > limit) {
        simplified = m > 0 && n > 0;
        for (let i = start; i < aEnd; i++) ops.push({ t: 'del', a: i });
        for (let j = start; j < bEnd; j++) ops.push({ t: 'add', b: j });
    } else {
        const w = n + 1;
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

export const splitLines = text => text.replace(/\r\n?/g, '\n').split('\n');

// ── BLOCOS DE MUDANÇA ─────────────────────────────────────────────
// Agrupa del/add seguidos e emparelha removidos com incluídos: esses pares viram "linha alterada"
// (lado a lado na mesma altura, com destaque intra-linha).
// Sem similar(a, b), emparelha por posição. Com ele, cada removido casa com o próximo incluído
// parecido, mantendo a ordem (ex.: "off" → "on" mesmo com uma linha nova inserida antes).
const PAIR_LIMIT = 2500;

export function pairChanges(ops, similar) {
    const rows = [];
    let i = 0;
    while (i < ops.length) {
        if (ops[i].t === 'eq') { rows.push({ t: 'eq', a: ops[i].a, b: ops[i].b }); i++; continue; }
        const dels = [], adds = [];
        while (i < ops.length && ops[i].t !== 'eq') {
            if (ops[i].t === 'del') dels.push(ops[i].a); else adds.push(ops[i].b);
            i++;
        }
        if (similar && dels.length * adds.length <= PAIR_LIMIT) {
            let next = 0;   // próximo incluído ainda não usado
            for (const a of dels) {
                let hit = -1;
                for (let k = next; k < adds.length; k++) if (similar(a, adds[k])) { hit = k; break; }
                if (hit < 0) { rows.push({ t: 'del', a }); continue; }
                for (; next < hit; next++) rows.push({ t: 'add', b: adds[next] });
                rows.push({ t: 'mod', a, b: adds[hit] });
                next = hit + 1;
            }
            for (; next < adds.length; next++) rows.push({ t: 'add', b: adds[next] });
            continue;
        }
        const n = Math.max(dels.length, adds.length);
        for (let k = 0; k < n; k++) {
            rows.push({ t: dels[k] !== undefined && adds[k] !== undefined ? 'mod' : dels[k] !== undefined ? 'del' : 'add', a: dels[k], b: adds[k] });
        }
    }
    return rows;
}

// ── DENTRO DA LINHA ───────────────────────────────────────────────
// Palavras, espaços e pontuação separados: "timeout": 30 → ["\"", "timeout", "\"", ":", " ", "30"]
const tokenize = s => s.match(/[\p{L}\p{N}_]+|\s+|[^\p{L}\p{N}_\s]/gu) || [];
const WORD_LIMIT = 250_000;

// Segmentos [{ text, changed }] dos dois lados. null quando as linhas têm pouco em comum
// (aí destacar palavra por palavra só faria ruído: a linha inteira já está marcada).
export function inlineDiff(a, b) {
    const ta = tokenize(a), tb = tokenize(b);
    if (ta.length * tb.length > WORD_LIMIT) return null;
    const { ops } = diffSeq(ta, tb, WORD_LIMIT);
    const same = ops.filter(o => o.t === 'eq').reduce((n, o) => n + ta[o.a].trim().length, 0);
    const total = Math.max(a.replace(/\s/g, '').length, b.replace(/\s/g, '').length);
    if (!total || same / total < 0.4) return null;

    const left = [], right = [];
    const push = (list, text, changed) => {
        const last = list[list.length - 1];
        if (last && last.changed === changed) last.text += text; else list.push({ text, changed });
    };
    for (const o of ops) {
        if (o.t === 'eq') { push(left, ta[o.a], false); push(right, tb[o.b], false); }
        else if (o.t === 'del') push(left, ta[o.a], true);
        else push(right, tb[o.b], true);
    }
    // Espaço sozinho entre dois trechos alterados também conta como alterado (marca contínua)
    for (const list of [left, right]) {
        for (let k = 1; k < list.length - 1; k++) {
            if (!list[k].changed && !list[k].text.trim() && list[k - 1].changed && list[k + 1].changed) list[k].changed = true;
        }
    }
    const merge = list => list.reduce((out, seg) => {
        const last = out[out.length - 1];
        if (last && last.changed === seg.changed) last.text += seg.text; else out.push({ ...seg });
        return out;
    }, []);
    return { left: merge(left), right: merge(right) };
}

// ── JSON POR CAMINHO ──────────────────────────────────────────────
const isObj = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const IDENT = /^[A-Za-z_$][\w$]*$/;
export const childPath = (path, key) => IDENT.test(key) ? `${path}.${key}` : `${path}[${JSON.stringify(key)}]`;

// Forma canônica (chaves ordenadas): igualdade profunda sem depender da ordem das chaves
function canon(v) {
    if (Array.isArray(v)) return `[${v.map(canon).join(',')}]`;
    if (isObj(v)) return `{${Object.keys(v).sort().map(k => `${JSON.stringify(k)}:${canon(v[k])}`).join(',')}}`;
    return JSON.stringify(v);
}

// Arrays de objetos em que todos têm a chave (ex.: id), com valores únicos e primitivos
function keyedIndex(arr, key) {
    if (!key || !arr.length) return null;
    const map = new Map();
    for (const item of arr) {
        if (!isObj(item) || !Object.hasOwn(item, key)) return null;
        const k = item[key];
        if (k === null || typeof k === 'object') return null;
        const id = JSON.stringify(k);
        if (map.has(id)) return null;
        map.set(id, item);
    }
    return map;
}

/**
 * Mudanças entre dois valores JSON, por caminho JSONPath:
 *   [{ op: '~', path: '$.config.timeout', from: 30, to: 60 }, { op: '+', path: '$.features[2]', to: 'beta' }, { op: '-', path: '$.legacy', from: … }]
 * A ordem das chaves nunca conta. arrayKey (ex.: 'id') casa itens de arrays de objetos pela chave,
 * ignorando a posição; sem ela, arrays são alinhados por LCS (inserir no meio não marca o resto).
 */
export function jsonDiff(a, b, { arrayKey = '' } = {}) {
    const changes = [];
    walk(a, b, '$');
    return changes;

    function walk(x, y, path) {
        if (isObj(x) && isObj(y)) {
            for (const k of Object.keys(x)) {
                const p = childPath(path, k);
                if (!Object.hasOwn(y, k)) changes.push({ op: '-', path: p, from: x[k] });
                else walk(x[k], y[k], p);
            }
            for (const k of Object.keys(y)) if (!Object.hasOwn(x, k)) changes.push({ op: '+', path: childPath(path, k), to: y[k] });
            return;
        }
        if (Array.isArray(x) && Array.isArray(y)) return walkArray(x, y, path);
        if (canon(x) !== canon(y)) changes.push({ op: '~', path, from: x, to: y });
    }

    function walkArray(x, y, path) {
        const kx = keyedIndex(x, arrayKey), ky = keyedIndex(y, arrayKey);
        if (kx && ky) {
            const at = id => `${path}[?(@.${IDENT.test(arrayKey) ? arrayKey : JSON.stringify(arrayKey)}==${id})]`;
            for (const [id, item] of kx) {
                if (!ky.has(id)) changes.push({ op: '-', path: at(id), from: item });
                else walk(item, ky.get(id), at(id));
            }
            for (const [id, item] of ky) if (!kx.has(id)) changes.push({ op: '+', path: at(id), to: item });
            return;
        }
        const { ops } = diffSeq(x.map(canon), y.map(canon), 1e6);
        // Removido e incluído na mesma posição do bloco = item alterado: desce nele
        for (const row of pairChanges(ops)) {
            if (row.t === 'mod') walk(x[row.a], y[row.b], `${path}[${row.b}]`);
            else if (row.t === 'del') changes.push({ op: '-', path: `${path}[${row.a}]`, from: x[row.a] });
            else if (row.t === 'add') changes.push({ op: '+', path: `${path}[${row.b}]`, to: y[row.b] });
        }
    }
}

// Valor curto para a lista de mudanças
export function previewValue(v, max = 80) {
    const s = JSON.stringify(v) ?? 'undefined';
    return s.length > max ? `${s.slice(0, max - 1)}…` : s;
}

// Texto da lista (para copiar): valores completos, sem cortar
export function jsonDiffText(changes, max = Infinity) {
    return changes.map(c => c.op === '~' ? `~ ${c.path}: ${previewValue(c.from, max)} → ${previewValue(c.to, max)}`
        : c.op === '+' ? `+ ${c.path}: ${previewValue(c.to, max)}` : `- ${c.path}`).join('\n');
}
