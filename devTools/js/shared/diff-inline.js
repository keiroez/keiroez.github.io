// Destaque intra-linha (palavra/caractere) para o Diff (lógica pura, sem DOM)

const TOKEN_LIMIT = 400;   // acima disso (por lado) cai para prefixo/sufixo comum

const tokenize = s => s.match(/\w+|\s+|[^\w\s]/gu) || [];

function pushSeg(segs, text, changed) {
    if (!text) return;
    const last = segs[segs.length - 1];
    if (last && last.changed === changed) last.text += text;
    else segs.push({ text, changed });
}

// Reduz um par de trechos trocados ao miolo que realmente difere (nível de caractere)
function trimPair(x, y, segsA, segsB) {
    let p = 0;
    while (p < x.length && p < y.length && x[p] === y[p]) p++;
    let s = 0;
    while (s < x.length - p && s < y.length - p && x[x.length - 1 - s] === y[y.length - 1 - s]) s++;
    pushSeg(segsA, x.slice(0, p), false);
    pushSeg(segsA, x.slice(p, x.length - s), true);
    pushSeg(segsA, x.slice(x.length - s), false);
    pushSeg(segsB, y.slice(0, p), false);
    pushSeg(segsB, y.slice(p, y.length - s), true);
    pushSeg(segsB, y.slice(y.length - s), false);
}

/**
 * Compara duas linhas e devolve os trechos de cada lado, marcando o que mudou.
 * @param {string} a
 * @param {string} b
 * @param {(token:string)=>string} [key] normaliza cada token na comparação (ignorar espaços/caixa)
 * @returns {{a:{text:string,changed:boolean}[], b:{text:string,changed:boolean}[]}}
 */
export function inlineDiff(a, b, key = t => t) {
    const ta = tokenize(a), tb = tokenize(b);
    const ka = ta.map(key), kb = tb.map(key);
    const segsA = [], segsB = [];

    let start = 0;
    while (start < ta.length && start < tb.length && ka[start] === kb[start]) start++;
    let ea = ta.length, eb = tb.length;
    while (ea > start && eb > start && ka[ea - 1] === kb[eb - 1]) { ea--; eb--; }

    const m = ea - start, n = eb - start;
    const ops = [];   // ['eq', i, j] | ['del', i] | ['add', j] sobre os tokens do miolo

    if (m && n && m <= TOKEN_LIMIT && n <= TOKEN_LIMIT) {
        const w = n + 1;
        const dp = new Uint16Array((m + 1) * w);
        for (let i = m - 1; i >= 0; i--) {
            for (let j = n - 1; j >= 0; j--) {
                dp[i * w + j] = ka[start + i] === kb[start + j]
                    ? dp[(i + 1) * w + j + 1] + 1
                    : Math.max(dp[(i + 1) * w + j], dp[i * w + j + 1]);
            }
        }
        let i = 0, j = 0;
        while (i < m && j < n) {
            if (ka[start + i] === kb[start + j]) { ops.push(['eq', start + i, start + j]); i++; j++; }
            else if (dp[(i + 1) * w + j] >= dp[i * w + j + 1]) { ops.push(['del', start + i]); i++; }
            else { ops.push(['add', start + j]); j++; }
        }
        while (i < m) ops.push(['del', start + i++]);
        while (j < n) ops.push(['add', start + j++]);
    } else {
        for (let i = 0; i < m; i++) ops.push(['del', start + i]);
        for (let j = 0; j < n; j++) ops.push(['add', start + j]);
    }

    for (let i = 0; i < start; i++) { pushSeg(segsA, ta[i], false); pushSeg(segsB, tb[i], false); }

    for (let k = 0; k < ops.length;) {
        if (ops[k][0] === 'eq') {
            pushSeg(segsA, ta[ops[k][1]], false);
            pushSeg(segsB, tb[ops[k][2]], false);
            k++;
            continue;
        }
        const del = [], add = [];
        while (k < ops.length && ops[k][0] !== 'eq') {
            (ops[k][0] === 'del' ? del : add).push(ops[k][1]);
            k++;
        }
        // Uma palavra trocada por outra: refina até o caractere (ex.: 30 → 60 destaca só o que difere)
        if (del.length === 1 && add.length === 1) {
            trimPair(ta[del[0]], tb[add[0]], segsA, segsB);
        } else {
            pushSeg(segsA, del.map(i => ta[i]).join(''), true);
            pushSeg(segsB, add.map(i => tb[i]).join(''), true);
        }
    }

    for (let i = ea; i < ta.length; i++) pushSeg(segsA, ta[i], false);
    for (let j = eb; j < tb.length; j++) pushSeg(segsB, tb[j], false);

    return { a: segsA, b: segsB };
}
