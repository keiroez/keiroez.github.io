// Utilitários de JSON compartilhados (Formatador, Diff, API Tester, JWT)

// Extrai linha/coluna do erro do JSON.parse. Cada engine formata diferente:
//   Chrome:  "... in JSON at position 42 (line 3 column 5)" / "Unexpected end of JSON input"
//   Firefox: "JSON.parse: ... at line 3 column 5 of the JSON data"
function jsonErrorInfo(text, err) {
    const msg = String(err.message || err);
    let pos = null, m;
    if ((m = msg.match(/position (\d+)/i))) {
        pos = +m[1];
    } else if ((m = msg.match(/line (\d+) column (\d+)/i))) {
        const lines = text.split('\n');
        pos = lines.slice(0, +m[1] - 1).reduce((acc, l) => acc + l.length + 1, 0) + (+m[2] - 1);
    } else if (/end of/i.test(msg)) {
        pos = text.length;
    } else {
        pos = findJsonErrorPos(text);   // V8 omite a posição em "Unexpected token"
    }

    const reason = msg
        .replace(/^JSON\.parse:\s*/i, '')
        .replace(/\s*(in JSON )?at position \d+.*$/i, '')
        .replace(/\s*at line \d+ column \d+ of the JSON data$/i, '')
        .replace(/,\s*(\.\.\.)?".*"(\.\.\.)? is not valid JSON$/s, '');

    if (pos === null) return { pos: null, line: null, col: null, reason };
    const before = text.slice(0, pos);
    const line = before.split('\n').length;
    const col  = pos - before.lastIndexOf('\n');
    return { pos, line, col, reason };
}

// Scanner JSON mínimo (RFC 8259) usado só para localizar o erro: devolve o índice
// do primeiro caractere inválido, ou null se o texto for válido.
function findJsonErrorPos(text) {
    let i = 0;
    const fail = () => { throw i; };
    const digits = () => { const s = i; while (text[i] >= '0' && text[i] <= '9') i++; return i > s; };
    const ws = () => { while (i < text.length && ' \t\n\r'.includes(text[i])) i++; };
    const string = () => {
        i++; // aspas de abertura
        for (;;) {
            const c = text[i];
            if (c === undefined || c < ' ') fail();
            if (c === '"') { i++; return; }
            if (c === '\\') {
                const n = text[i + 1];
                if (n === 'u' && /^[0-9a-fA-F]{4}$/.test(text.substr(i + 2, 4))) { i += 6; continue; }
                if (n !== undefined && '"\\/bfnrt'.includes(n)) { i += 2; continue; }
                i++; fail();
            }
            i++;
        }
    };
    const value = () => {
        ws();
        const c = text[i];
        if (c === '{') {
            i++; ws();
            if (text[i] === '}') { i++; return; }
            for (;;) {
                ws(); if (text[i] !== '"') fail();
                string(); ws();
                if (text[i] !== ':') fail();
                i++; value(); ws();
                if (text[i] === ',') { i++; continue; }
                if (text[i] === '}') { i++; return; }
                fail();
            }
        }
        if (c === '[') {
            i++; ws();
            if (text[i] === ']') { i++; return; }
            for (;;) {
                value(); ws();
                if (text[i] === ',') { i++; continue; }
                if (text[i] === ']') { i++; return; }
                fail();
            }
        }
        if (c === '"') return string();
        // Literais e números são consumidos caractere a caractere para apontar
        // exatamente onde quebram ("tru}" → no "}", "1e." → no ".")
        for (const lit of ['true', 'false', 'null']) {
            if (c === lit[0]) { for (const ch of lit) { if (text[i] !== ch) fail(); i++; } return; }
        }
        if (c === '-' || (c >= '0' && c <= '9')) {
            if (text[i] === '-') i++;
            if (text[i] === '0') i++; else if (!digits()) fail();
            if (text[i] === '.') { i++; if (!digits()) fail(); }
            if (text[i] === 'e' || text[i] === 'E') {
                i++;
                if (text[i] === '+' || text[i] === '-') i++;
                if (!digits()) fail();
            }
            return;
        }
        fail();
    };
    try { value(); ws(); if (i < text.length) fail(); return null; }
    catch (pos) { return typeof pos === 'number' ? pos : null; }
}

export function describeJsonError(text, err) {
    const info = jsonErrorInfo(text, err);
    return { ...info, text: info.line ? `Linha ${info.line}, coluna ${info.col}: ${info.reason}` : info.reason };
}

// Recebe JSON já serializado e devolve HTML escapado com classes de destaque
export function syntaxHighlight(json) {
    return json
        .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
        .replace(
            /("(\\u[a-zA-Z0-9]{4}|\\[^u]|[^\\"])*"(\s*:)?|\b(true|false|null)\b|-?\d+(?:\.\d*)?(?:[eE][+\-]?\d+)?)/g,
            m => {
                if (/^"/.test(m)) return /:$/.test(m)
                    ? `<span class="json-key">${m}</span>`
                    : `<span class="json-string">${m}</span>`;
                if (/true|false/.test(m)) return `<span class="json-bool">${m}</span>`;
                if (/null/.test(m))       return `<span class="json-null">${m}</span>`;
                return `<span class="json-number">${m}</span>`;
            }
        );
}

export function sortJsonKeys(value) {
    if (Array.isArray(value)) return value.map(sortJsonKeys);
    if (value && typeof value === 'object') {
        return Object.keys(value).sort().reduce((acc, k) => { acc[k] = sortJsonKeys(value[k]); return acc; }, {});
    }
    return value;
}
