// Explicação simples, token a token, de uma regex. Devolve [[token, descrição], …].
// É uma leitura aproximada (não valida a regex): serve para decifrar o padrão, não para depurá-lo.

const ESCAPES = {
    d: 'dígito (0-9)', D: 'qualquer coisa que não seja dígito',
    w: 'letra, dígito ou _', W: 'qualquer coisa que não seja letra, dígito ou _',
    s: 'espaço em branco', S: 'qualquer coisa que não seja espaço',
    b: 'fronteira de palavra', B: 'fora de fronteira de palavra',
    n: 'quebra de linha', r: 'retorno de carro', t: 'tabulação', '0': 'caractere nulo',
};

const GROUPS = [
    ['(?:', 'grupo sem captura'],
    ['(?=', 'olhar à frente: seguido de'],
    ['(?!', 'olhar à frente: não seguido de'],
    ['(?<=', 'olhar atrás: precedido de'],
    ['(?<!', 'olhar atrás: não precedido de'],
];

function quantifier(q) {
    const lazy = q.endsWith('?') && q.length > 1 ? ' (o menos possível)' : '';
    const base = q.replace(/\?$/, '') || q;
    if (base === '*') return `zero ou mais vezes${lazy}`;
    if (base === '+') return `uma ou mais vezes${lazy}`;
    if (base === '?') return 'opcional (zero ou uma vez)';
    const m = /^\{(\d+)(,(\d*))?\}$/.exec(base);
    if (!m) return null;
    if (!m[2]) return `exatamente ${m[1]} vezes${lazy}`;
    return (m[3] ? `de ${m[1]} a ${m[3]} vezes` : `${m[1]} ou mais vezes`) + lazy;
}

export function explainRegex(pattern) {
    const out = [];
    for (let i = 0; i < pattern.length;) {
        const rest = pattern.slice(i);
        let m;
        if ((m = /^\\(?:u\{[0-9a-f]+\}|u[0-9a-f]{4}|x[0-9a-f]{2}|k<[^>]+>|\d+|[pP]\{[^}]+\}|c[A-Za-z]|.)/i.exec(rest))) {
            const t = m[0], c = t[1];
            let d = ESCAPES[c];
            if (t.length > 2 && /^\\(?:u|x)/i.test(t)) d = `caractere ${t.slice(1)}`;
            else if (c === 'k') d = `repete o grupo ${t.slice(3, -1)}`;
            else if (/[1-9]/.test(c)) d = `repete o grupo ${t.slice(1)}`;
            else if (/[pP]/.test(c)) d = `propriedade Unicode ${t.slice(2)}`;
            out.push([t, d || `o caractere "${c}" literal`]);
        } else if ((m = /^\[\^?(?:\\.|[^\]\\])*\]?/.exec(rest)) && rest[0] === '[') {
            out.push([m[0], m[0][1] === '^' ? 'qualquer caractere fora do conjunto' : 'um caractere do conjunto']);
        } else if ((m = /^\(\?<([^=!>][^>]*)>/.exec(rest))) {
            out.push([m[0], `início do grupo nomeado "${m[1]}"`]);
        } else if ((m = GROUPS.find(([p]) => rest.startsWith(p)))) {
            m = [m[0], m[1]];
            out.push(m);
        } else if (rest[0] === '(') {
            out.push(['(', 'início de grupo de captura']);
        } else if (rest[0] === ')') {
            out.push([')', 'fim do grupo']);
        } else if (rest[0] === '|') {
            out.push(['|', 'ou']);
        } else if (rest[0] === '^') {
            out.push(['^', 'início do texto (ou da linha, com m)']);
        } else if (rest[0] === '$') {
            out.push(['$', 'fim do texto (ou da linha, com m)']);
        } else if (rest[0] === '.') {
            out.push(['.', 'qualquer caractere (exceto quebra de linha, a menos que s)']);
        } else if ((m = /^(?:[*+?]|\{\d+(?:,\d*)?\})\??/.exec(rest))) {
            out.push([m[0], quantifier(m[0])]);
        } else {
            out.push([rest[0], `o caractere "${rest[0]}" literal`]);
        }
        i += out[out.length - 1][0].length;
    }
    return out;
}
