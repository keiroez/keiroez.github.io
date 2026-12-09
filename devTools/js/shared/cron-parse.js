// Parser de expressões cron (Unix 5 campos e Quartz/Spring 6–7 campos) e cálculo das próximas execuções.
// Puro (sem DOM): validado com scripts Node. Erros são CronError, com `field` apontando o campo.

export class CronError extends Error {
    constructor(field, message) { super(message); this.name = 'CronError'; this.field = field; }
}

export const FIELD_LABELS = {
    sec: 'segundos', min: 'minutos', hour: 'horas', dom: 'dia do mês', mon: 'mês', dow: 'dia da semana', year: 'ano',
};

const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
const DAYS = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];

export const MACROS = {
    '@yearly':   { unix: '0 0 1 1 *',  quartz: '0 0 0 1 1 ?',  label: 'Todo ano (1º de janeiro, 00:00)' },
    '@annually': { unix: '0 0 1 1 *',  quartz: '0 0 0 1 1 ?',  label: 'Todo ano (1º de janeiro, 00:00)' },
    '@monthly':  { unix: '0 0 1 * *',  quartz: '0 0 0 1 * ?',  label: 'Todo mês (dia 1, 00:00)' },
    '@weekly':   { unix: '0 0 * * 0',  quartz: '0 0 0 ? * 1',  label: 'Toda semana (domingo, 00:00)' },
    '@daily':    { unix: '0 0 * * *',  quartz: '0 0 0 * * ?',  label: 'Todo dia (00:00)' },
    '@midnight': { unix: '0 0 * * *',  quartz: '0 0 0 * * ?',  label: 'Todo dia (00:00)' },
    '@hourly':   { unix: '0 * * * *',  quartz: '0 0 * * * ?',  label: 'Toda hora (minuto 0)' },
};

// Limites e nomes por campo e dialeto. Quartz: dia da semana 1=DOM … 7=SÁB. Unix: 0 ou 7 = DOM.
function spec(field, dialect) {
    const q = dialect === 'quartz';
    switch (field) {
        case 'sec':  return { min: 0, max: 59 };
        case 'min':  return { min: 0, max: 59 };
        case 'hour': return { min: 0, max: 23 };
        case 'dom':  return { min: 1, max: 31 };
        case 'mon':  return { min: 1, max: 12, names: MONTHS, nameBase: 1 };
        case 'dow':  return q ? { min: 1, max: 7, names: DAYS, nameBase: 1 } : { min: 0, max: 7, names: DAYS, nameBase: 0 };
        case 'year': return { min: 1970, max: 2099 };
    }
}

const isNum = s => /^\d+$/.test(s);

function parseValue(tok, field, sp, dialect) {
    if (isNum(tok)) {
        const n = parseInt(tok, 10);
        if (n < sp.min || n > sp.max) throw new CronError(field, `${cap(FIELD_LABELS[field])}: ${n} fora do intervalo ${sp.min}–${sp.max}.`);
        return n;
    }
    if (sp.names) {
        const i = sp.names.indexOf(tok.toUpperCase());
        if (i >= 0) return i + sp.nameBase;
    }
    if ((field === 'dom' || field === 'dow') && dialect !== 'quartz' && /[LW#]/i.test(tok))
        throw new CronError(field, `${cap(FIELD_LABELS[field])}: "${tok}" usa L, W ou # — recursos exclusivos do Quartz.`);
    throw new CronError(field, `${cap(FIELD_LABELS[field])}: valor inválido "${tok}"${sp.names ? ' (use número ou nome em inglês, como ' + sp.names[0] + ')' : ''}.`);
}

const cap = s => s[0].toUpperCase() + s.slice(1);

// Faixa/lista/passo comuns a todos os campos. Retorna { values:Set, step? }
function parseBasic(raw, field, dialect) {
    const sp = spec(field, dialect);
    const values = new Set();
    let step = null;
    for (const part of raw.split(',')) {
        if (!part) throw new CronError(field, `${cap(FIELD_LABELS[field])}: lista com item vazio em "${raw}".`);
        const [base, stepStr, extra] = part.split('/');
        if (extra !== undefined || (stepStr !== undefined && !isNum(stepStr)) || stepStr === '')
            throw new CronError(field, `${cap(FIELD_LABELS[field])}: passo inválido em "${part}" (esperado algo como */5).`);
        const n = stepStr === undefined ? 1 : parseInt(stepStr, 10);
        if (stepStr !== undefined && n < 1) throw new CronError(field, `${cap(FIELD_LABELS[field])}: o passo deve ser maior que zero em "${part}".`);
        let lo, hi;
        if (base === '*' || base === '?') { lo = sp.min; hi = field === 'dow' && dialect === 'unix' ? 6 : sp.max; }
        else if (base.includes('-')) {
            const [a, b, c] = base.split('-');
            if (c !== undefined || a === '' || b === '') throw new CronError(field, `${cap(FIELD_LABELS[field])}: intervalo inválido "${base}".`);
            lo = parseValue(a, field, sp, dialect); hi = parseValue(b, field, sp, dialect);
            if (lo > hi) throw new CronError(field, `${cap(FIELD_LABELS[field])}: intervalo "${base}" com início maior que o fim.`);
        } else {
            lo = parseValue(base, field, sp, dialect);
            hi = stepStr === undefined ? lo : sp.max;     // "5/15" = de 5 até o máximo
        }
        if (stepStr !== undefined) step = { n, start: lo, end: base.includes('-') ? hi : null, star: base === '*' };
        for (let v = lo; v <= hi; v += n) values.add(v);
    }
    if (field === 'dow' && dialect === 'unix' && values.has(7)) { values.delete(7); values.add(0); }
    return { values, step: raw.includes(',') ? null : step };
}

function parseSimple(raw, field, dialect) {
    const star = raw === '*' || raw === '?' || /^\*\/\d+$/.test(raw);
    if (raw === '?' && dialect !== 'quartz') throw new CronError(field, `${cap(FIELD_LABELS[field])}: "?" só existe no Quartz.`);
    if (raw === '?' && field !== 'dom' && field !== 'dow') throw new CronError(field, `${cap(FIELD_LABELS[field])}: "?" só vale em dia do mês e dia da semana.`);
    const { values, step } = parseBasic(raw, field, dialect);
    return { raw, star: raw === '*' || raw === '?', values, step, starLike: star };
}

function parseDom(raw, dialect) {
    const f = { raw, star: false, values: new Set(), last: false, lastOffset: null, lastWeekday: false, weekdays: [], step: null, starLike: false };
    if (dialect !== 'quartz') return Object.assign(f, parseSimple(raw, 'dom', dialect), { last: false, lastOffset: null, lastWeekday: false, weekdays: [] });
    if (raw === '?' || raw === '*') { f.star = f.starLike = true; return f; }
    const plain = [];
    for (const part of raw.split(',')) {
        let m;
        if (part === 'L') f.last = true;
        else if (part === 'LW' || part === 'WL') f.lastWeekday = true;
        else if ((m = /^L-(\d+)$/.exec(part))) {
            const n = +m[1];
            if (n < 1 || n > 30) throw new CronError('dom', `Dia do mês: deslocamento "${part}" inválido (use L-1 a L-30).`);
            f.lastOffset = n;
        } else if ((m = /^(\d+)W$/i.exec(part))) {
            const n = +m[1];
            if (n < 1 || n > 31) throw new CronError('dom', `Dia do mês: ${n} fora do intervalo 1–31 em "${part}".`);
            f.weekdays.push(n);
        } else if (/[LW]/i.test(part)) throw new CronError('dom', `Dia do mês: uso inválido de L/W em "${part}" (exemplos: L, L-3, LW, 15W).`);
        else plain.push(part);
    }
    if (plain.length) {
        const r = parseBasic(plain.join(','), 'dom', dialect);
        f.values = r.values;
        if (!f.last && !f.lastOffset && !f.lastWeekday && !f.weekdays.length) { f.step = r.step; f.starLike = /^\*\/\d+$/.test(raw); }
    }
    return f;
}

function parseDow(raw, dialect) {
    const f = { raw, star: false, values: new Set(), lasts: [], nths: [], step: null, starLike: false };
    if (dialect !== 'quartz') return Object.assign(f, parseSimple(raw, 'dow', dialect), { lasts: [], nths: [] });
    if (raw === '?' || raw === '*') { f.star = f.starLike = true; return f; }
    const sp = spec('dow', dialect);
    const plain = [];
    for (const part of raw.split(',')) {
        let m;
        if (part.toUpperCase() === 'L') f.values.add(7);
        else if ((m = /^(\w+?)L$/i.exec(part)) && !isNum(part)) f.lasts.push(parseValue(m[1], 'dow', sp, dialect));
        else if ((m = /^(\w+)#(\d+)$/.exec(part))) {
            const k = +m[2];
            if (k < 1 || k > 5) throw new CronError('dow', `Dia da semana: em "${part}" a ocorrência deve ser de 1 a 5.`);
            f.nths.push([parseValue(m[1], 'dow', sp, dialect), k]);
        } else if (/[L#]/i.test(part) && !/^[A-Za-z]{3}/.test(part)) throw new CronError('dow', `Dia da semana: uso inválido de L/# em "${part}" (exemplos: 6L, 6#3, FRI#3).`);
        else plain.push(part);
    }
    if (plain.length) {
        const r = parseBasic(plain.join(','), 'dow', dialect);
        r.values.forEach(v => f.values.add(v));
        if (!f.lasts.length && !f.nths.length) { f.step = r.step; f.starLike = /^\*\/\d+$/.test(raw); }
    }
    return f;
}

// Interpreta a expressão. dialect: 'auto' | 'unix' | 'quartz'. Retorna o objeto usado por nextRuns/describe.
export function parseCron(input, dialect = 'auto') {
    let text = String(input ?? '').trim().replace(/\s+/g, ' ');
    if (!text) throw new CronError('expr', 'Digite uma expressão cron.');

    let macro = null;
    if (text.startsWith('@')) {
        macro = MACROS[text.toLowerCase()];
        if (!macro) throw new CronError('expr', `Atalho "${text}" desconhecido (use ${Object.keys(MACROS).filter(k => !['@annually', '@midnight'].includes(k)).join(', ')}).`);
        if (dialect === 'auto') dialect = 'unix';
        text = macro[dialect];
    }

    const parts = text.split(' ');
    const n = parts.length;
    if (dialect === 'auto') {
        if (n === 5) dialect = 'unix';
        else if (n === 6 || n === 7) dialect = 'quartz';
        else throw new CronError('expr', `Esperado 5 campos (Unix) ou 6–7 (Quartz); encontrados ${n}.`);
    }
    if (dialect === 'unix' && n !== 5) throw new CronError('expr', n === 6 || n === 7
        ? `Unix usa 5 campos; encontrados ${n}. Para segundos/ano, escolha o dialeto Quartz.`
        : `Unix usa 5 campos (min hora dia mês dia-da-semana); encontrados ${n}.`);
    if (dialect === 'quartz' && n !== 6 && n !== 7) throw new CronError('expr', n === 5
        ? 'Quartz usa 6 ou 7 campos (começa pelos segundos); encontrados 5. Para 5 campos, escolha Unix.'
        : `Quartz usa 6 ou 7 campos (seg min hora dia mês dia-da-semana [ano]); encontrados ${n}.`);

    const names = dialect === 'unix' ? ['min', 'hour', 'dom', 'mon', 'dow'] : ['sec', 'min', 'hour', 'dom', 'mon', 'dow', 'year'];
    const raws = {};
    names.forEach((k, i) => { raws[k] = parts[i]; });

    const cron = { dialect, macro: macro ? text : null, expression: text };
    cron.sec = dialect === 'unix' ? { raw: '0', star: false, values: new Set([0]), step: null, implicit: true } : parseSimple(raws.sec, 'sec', dialect);
    cron.min = parseSimple(raws.min, 'min', dialect);
    cron.hour = parseSimple(raws.hour, 'hour', dialect);
    cron.dom = parseDom(raws.dom, dialect);
    cron.mon = parseSimple(raws.mon, 'mon', dialect);
    cron.dow = parseDow(raws.dow, dialect);
    cron.year = raws.year === undefined ? null : parseSimple(raws.year, 'year', dialect);
    for (const k of ['sec', 'min', 'hour', 'mon', 'year']) if (cron[k] && cron[k].raw === '?' ) throw new CronError(k, `${cap(FIELD_LABELS[k])}: "?" só vale em dia do mês e dia da semana.`);

    if (dialect === 'quartz') {
        const domFree = cron.dom.raw === '?' || cron.dom.raw === '*';
        const dowFree = cron.dow.raw === '?' || cron.dow.raw === '*';
        if (!domFree && !dowFree) throw new CronError('dow', 'Quartz não aceita dia do mês e dia da semana ao mesmo tempo: use "?" em um dos dois.');
        if (cron.dom.raw === '?' && cron.dow.raw === '?') throw new CronError('dom', 'Use "?" em apenas um dos campos (dia do mês ou dia da semana).');
    }
    // Unix (Vixie): se os dois campos são restritos, vale um OU o outro
    cron.dayOr = dialect === 'unix' && !cron.dom.starLike && !cron.dow.starLike;
    return cron;
}

// ── Cálculo de datas ────────────────────────────────────────────

export const daysInMonth = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();      // m: 1–12
const dowOf = (y, m, d) => new Date(Date.UTC(y, m - 1, d)).getUTCDay();             // 0=DOM

function lastWeekday(y, m) {
    let d = daysInMonth(y, m);
    while ([0, 6].includes(dowOf(y, m, d))) d--;
    return d;
}

// Dia útil mais próximo de n sem sair do mês (Quartz "nW"); null se n não existe no mês
function nearestWeekday(y, m, n) {
    const dim = daysInMonth(y, m);
    if (n > dim) return null;
    const w = dowOf(y, m, n);
    if (w === 6) return n === 1 ? 3 : n - 1;
    if (w === 0) return n === dim ? n - 2 : n + 1;
    return n;
}

function domMatches(c, y, m, d) {
    const f = c.dom;
    if (f.star) return true;
    const dim = daysInMonth(y, m);
    if (f.values.has(d)) return true;
    if (f.last && d === dim) return true;
    if (f.lastOffset && d === dim - f.lastOffset) return true;
    if (f.lastWeekday && d === lastWeekday(y, m)) return true;
    return f.weekdays.some(w => nearestWeekday(y, m, w) === d);
}

function dowMatches(c, y, m, d) {
    const f = c.dow;
    if (f.star) return true;
    const w = dowOf(y, m, d);                                   // 0=DOM
    const q = c.dialect === 'quartz';
    const code = q ? w + 1 : w;                                 // valor na numeração do dialeto
    if (f.values.has(code)) return true;
    const dim = daysInMonth(y, m);
    if (f.lasts.some(x => x === code) && d + 7 > dim) return true;
    return f.nths.some(([x, k]) => x === code && Math.ceil(d / 7) === k);
}

function dayMatches(c, y, m, d) {
    const a = domMatches(c, y, m, d), b = dowMatches(c, y, m, d);
    if (c.dayOr) return a || b;
    return a && b;
}

// Menor valor do conjunto ≥ v (ou null)
function nextIn(set, v) {
    let best = null;
    for (const x of set) if (x >= v && (best === null || x < best)) best = x;
    return best;
}

// Próxima data/hora "de parede" (sem fuso) ≥ from que satisfaz a expressão. from/retorno: {y,mo,d,h,mi,s}
export function nextWall(c, from, maxYear = 2100) {
    let { y, mo, d, h, mi, s } = from;
    for (let guard = 0; guard < 20000; guard++) {
        if (y > maxYear) return null;
        if (c.year && !c.year.values.has(y)) {
            const ny = nextIn(c.year.values, y + 1);
            if (ny === null) return null;
            y = ny; mo = 1; d = 1; h = 0; mi = 0; s = 0; continue;
        }
        if (!c.mon.values.has(mo)) {
            const nm = nextIn(c.mon.values, mo + 1);
            if (nm === null) { y++; mo = 1; } else mo = nm;
            d = 1; h = 0; mi = 0; s = 0; continue;
        }
        if (d > daysInMonth(y, mo) || !dayMatches(c, y, mo, d)) {
            d++;
            if (d > daysInMonth(y, mo)) { d = 1; mo++; if (mo > 12) { mo = 1; y++; } }
            h = 0; mi = 0; s = 0; continue;
        }
        const nh = nextIn(c.hour.values, h);
        if (nh === null) { d++; h = 0; mi = 0; s = 0; if (d > daysInMonth(y, mo)) { d = 1; mo++; if (mo > 12) { mo = 1; y++; } } continue; }
        if (nh !== h) { h = nh; mi = 0; s = 0; }
        const nmi = nextIn(c.min.values, mi);
        if (nmi === null) { h++; mi = 0; s = 0; if (h > 23) { h = 0; d++; if (d > daysInMonth(y, mo)) { d = 1; mo++; if (mo > 12) { mo = 1; y++; } } } continue; }
        if (nmi !== mi) { mi = nmi; s = 0; }
        const ns = nextIn(c.sec.values, s);
        if (ns === null) { mi++; s = 0; if (mi > 59) { mi = 0; h++; if (h > 23) { h = 0; d++; if (d > daysInMonth(y, mo)) { d = 1; mo++; if (mo > 12) { mo = 1; y++; } } } } continue; }
        return { y, mo, d, h, mi, s: ns };
    }
    return null;
}

// ── Fusos ───────────────────────────────────────────────────────

const fmtCache = new Map();
function formatter(tz) {
    let f = fmtCache.get(tz);
    if (!f) {
        f = new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' });
        fmtCache.set(tz, f);
    }
    return f;
}

// Relógio de parede de um instante (ms) no fuso
export function wallOf(ms, tz) {
    const p = {};
    for (const { type, value } of formatter(tz).formatToParts(new Date(ms))) if (type !== 'literal') p[type] = +value;
    return { y: p.year, mo: p.month, d: p.day, h: p.hour % 24, mi: p.minute, s: p.second };
}

const wallToNaive = w => Date.UTC(w.y, w.mo - 1, w.d, w.h, w.mi, w.s);

// Deslocamento (ms) do fuso no instante dado: parede − UTC
export function tzOffset(ms, tz) {
    return wallToNaive(wallOf(ms, tz)) - Math.floor(ms / 1000) * 1000;
}

// Instante (ms) de um horário de parede no fuso; null se o horário não existe (salto do horário de verão).
// Em horário repetido (fim do horário de verão) vale a primeira ocorrência.
export function wallToInstant(w, tz) {
    const naive = wallToNaive(w);
    const o1 = tzOffset(naive, tz);
    const cands = new Set([naive - o1, naive - tzOffset(naive - o1, tz), naive - tzOffset(naive - 86400000, tz), naive - tzOffset(naive + 86400000, tz)]);
    const valid = [...cands].filter(t => wallToNaive(wallOf(t, tz)) === naive).sort((a, b) => a - b);
    return valid.length ? valid[0] : null;
}

// Próximas `count` execuções após `afterMs` no fuso `tz`. Retorna { runs: [{ms, wall}], exhausted }
export function nextRuns(c, count, tz = 'UTC', afterMs = Date.now()) {
    const runs = [];
    let cursor = wallOf(afterMs + 1000, tz);          // próximo segundo cheio
    let lastMs = afterMs;
    for (let guard = 0; runs.length < count && guard < count * 4 + 50; guard++) {
        const w = nextWall(c, cursor);
        if (!w) return { runs, exhausted: true };
        const ms = wallToInstant(w, tz);
        // avança 1 s na parede para a próxima busca
        const nx = new Date(Date.UTC(w.y, w.mo - 1, w.d, w.h, w.mi, w.s + 1));
        cursor = { y: nx.getUTCFullYear(), mo: nx.getUTCMonth() + 1, d: nx.getUTCDate(), h: nx.getUTCHours(), mi: nx.getUTCMinutes(), s: nx.getUTCSeconds() };
        if (ms === null || ms <= lastMs) continue;     // horário inexistente (salto do horário de verão) ou repetido
        runs.push({ ms, wall: w });
        lastMs = ms;
    }
    return { runs, exhausted: false };
}
