// Lógica pura do testador de regex (sem DOM). Roda dentro do Web Worker (regex-worker.js),
// para que uma regex catastrófica possa ser interrompida terminando o worker.

export const MAX_MATCHES = 1000;

// Nomes dos grupos de captura na ordem em que abrem: [null, 'ano', null, …] (índice 0 = grupo 1).
// Ignora escapes, classes [...], lookarounds e grupos sem captura.
export function groupNames(pattern) {
    const names = [];
    let inClass = false;
    for (let i = 0; i < pattern.length; i++) {
        const c = pattern[i];
        if (c === '\\') { i++; continue; }
        if (inClass) { if (c === ']') inClass = false; continue; }
        if (c === '[') { inClass = true; continue; }
        if (c !== '(') continue;
        if (pattern[i + 1] !== '?') { names.push(null); continue; }
        const named = /^\(\?<([^=!>][^>]*)>/.exec(pattern.slice(i, i + 80));
        if (named) names.push(named[1]);
    }
    return names;
}

// Mensagens de sintaxe do motor (em inglês) → português; o que não estiver na lista passa como veio
const ERROR_PT = [
    [/Unterminated group/i, 'grupo "(" não foi fechado'],
    [/Unmatched '\)'/i, '")" sem "(" correspondente'],
    [/Unterminated character class/i, 'classe de caracteres "[" não foi fechada'],
    [/Nothing to repeat/i, 'nada para repetir antes do quantificador'],
    [/numbers out of order in \{\} quantifier/i, 'números fora de ordem no quantificador {}'],
    [/Incomplete quantifier/i, 'quantificador incompleto'],
    [/Range out of order in character class/i, 'intervalo fora de ordem na classe de caracteres'],
    [/Invalid group/i, 'grupo inválido'],
    [/Invalid escape/i, 'escape inválido'],
    [/Invalid named capture referenced/i, 'referência a grupo nomeado inexistente'],
    [/Duplicate capture group name/i, 'nome de grupo duplicado'],
    [/\\ at end of pattern/i, '"\\" no fim da expressão'],
    [/Invalid flags/i, 'flags inválidas'],
    [/Lone quantifier brackets/i, 'chaves de quantificador soltas'],
];

export function translateRegexError(message) {
    const detail = String(message).replace(/^Invalid regular expression:\s*/i, '').replace(/^\/.*?\/[a-z]*:\s*/s, '');
    const hit = ERROR_PT.find(([re]) => re.test(detail));
    return hit ? hit[1] : detail;
}

// Executa a regex e devolve { matches, replaced, truncated } ou { error }.
// Correspondências vazias avançam lastIndex à mão (por ponto de código com a flag u),
// senão exec repetiria a mesma posição para sempre.
export function evaluate({ pattern, flags = '', text = '', replacement = null }) {
    let re;
    try {
        re = new RegExp(pattern, flags);
    } catch (err) {
        return { error: `Expressão inválida: ${translateRegexError(err.message)}` };
    }
    const names = groupNames(pattern);
    const iter = new RegExp(re.source, re.flags.includes('g') ? re.flags : re.flags + 'g');
    const unicode = re.flags.includes('u') || re.flags.includes('v');
    const matches = [];
    let truncated = false;

    while (true) {
        const m = iter.exec(text);
        if (!m) break;
        if (matches.length >= MAX_MATCHES) { truncated = true; break; }
        matches.push({
            index: m.index,
            end: m.index + m[0].length,
            text: m[0],
            groups: m.slice(1).map((value, i) => ({ n: i + 1, name: names[i] ?? null, value: value ?? null })),
        });
        if (m[0] === '') {
            const cp = unicode ? text.codePointAt(iter.lastIndex) : 0;
            iter.lastIndex += cp !== undefined && cp > 0xffff ? 2 : 1;
        }
        if (!re.global && !re.sticky) break;   // sem g: só a primeira, como o JS faz
        if (re.sticky && !re.global && matches.length) break;
        if (iter.lastIndex > text.length) break;
    }

    let replaced = null;
    if (replacement !== null) {
        try { replaced = text.replace(re, replacement); } catch (err) { return { error: err.message }; }
    }
    return { matches, replaced, truncated };
}
