// Descrição em português de uma expressão já interpretada por cron-parse.js
const MONTH_NAMES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
// índice 0 = domingo
const DOW_NAMES = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
const DOW_FULL = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'];
const DOW_FEM = [false, true, true, true, true, true, false];

const pad = n => String(n).padStart(2, '0');
const hh = h => `${pad(h)}h`;

function joinList(items) {
    if (items.length <= 1) return items.join('');
    return `${items.slice(0, -1).join(', ')} e ${items[items.length - 1]}`;
}

// Agrupa valores consecutivos: [1,2,3,5] → ["de 1 a 3", "5"] (sequências de 3+ viram intervalo)
function runs(values, fmt, rangeFmt = (a, b) => `de ${fmt(a)} a ${fmt(b)}`) {
    const v = [...values].sort((a, b) => a - b);
    const out = [];
    for (let i = 0; i < v.length;) {
        let j = i;
        while (j + 1 < v.length && v[j + 1] === v[j] + 1) j++;
        if (j - i >= 2) { out.push(rangeFmt(v[i], v[j])); i = j + 1; }
        else { out.push(fmt(v[i])); i++; }
    }
    return out;
}

const isStar = f => f.raw === '*' || f.raw === '?';
const isStep = f => !!f.step;
const isSingle = f => f.values.size === 1 && !f.step && f.raw !== '*';

function every(f, unit, plural) {
    const { n, start, end, star } = f.step;
    let t = n === 1 ? `a cada ${unit}` : `a cada ${n} ${plural}`;
    const fem = unit === 'hora';   // "da hora 8 à 18" / "do minuto 5 ao 10"
    if (!star && end !== null) t += `, ${fem ? 'da' : 'do'} ${unit} ${start} ${fem ? 'à' : 'ao'} ${end}`;
    else if (!star && start > 0) t += `, a partir ${fem ? 'da' : 'do'} ${unit} ${start}`;
    return t;
}

function restrictedTimeUnit(f, singular, plural, fmt = String) {
    // "no minuto 5", "nos minutos 0, 15 e 30", "nos minutos de 10 a 20"
    if (f.values.size === 1) return `no ${singular} ${fmt([...f.values][0])}`;
    return `nos ${plural} ${joinList(runs(f.values, fmt))}`;
}

function hourWindow(f) {
    if (isStar(f)) return '';
    if (isStep(f)) return every(f, 'hora', 'horas').replace(/hora (\d+)/g, (_, h) => `hora ${h}`);
    const v = [...f.values].sort((a, b) => a - b);
    const single = !f.raw.includes(',') && f.raw.includes('-') && !f.raw.includes('/');
    if (single && v.length > 1) return `entre ${hh(v[0])} e ${hh(v[v.length - 1])}`;
    if (v.length === 1) return `às ${hh(v[0])}`;
    return `às ${joinList(runs(v, hh, (a, b) => `${hh(a)} a ${hh(b)}`))}`;
}

function describeTime(c) {
    const { sec, min, hour } = c;
    const secZero = sec.values.size === 1 && sec.values.has(0) && !sec.step;
    const secTail = secZero ? '' : `, no segundo ${[...sec.values][0]}`;

    // Segundos variáveis
    if (!secZero && (isStar(sec) || isStep(sec) || sec.values.size > 1)) {
        let head = isStar(sec) ? 'A cada segundo'
            : isStep(sec) ? cap(every(sec, 'segundo', 'segundos'))
            : `Nos segundos ${joinList(runs(sec.values, String))}`;
        if (!isStar(min)) head += `, ${isStep(min) ? every(min, 'minuto', 'minutos') : restrictedTimeUnit(min, 'minuto', 'minutos')}`;
        return { head, win: hourWindow(hour) };
    }

    // Minutos variáveis
    if (isStar(min) || isStep(min)) {
        let head = isStar(min) ? 'A cada minuto' : cap(every(min, 'minuto', 'minutos'));
        head += secTail;
        return { head, win: hourWindow(hour) };
    }

    // Horas em passo ou todas, minuto fixo/lista
    if (isStar(hour) || isStep(hour)) {
        if (isStar(hour)) {
            if (min.values.size === 1 && [...min.values][0] === 0) return { head: `No início de cada hora${secTail}` };
            return { head: `${cap(restrictedTimeUnit(min, 'minuto', 'minutos'))} de cada hora${secTail}` };
        }
        return { head: `${cap(restrictedTimeUnit(min, 'minuto', 'minutos'))}, ${every(hour, 'hora', 'horas')}${secTail}` };
    }

    // Horários exatos: poucas combinações hora × minuto viram "às 08:00, 12:00 e 18:00"
    const combos = hour.values.size * min.values.size;
    const rangeHour = !hour.raw.includes(',') && hour.raw.includes('-');
    if (combos <= 6 && !rangeHour) {
        const times = [];
        for (const h of [...hour.values].sort((a, b) => a - b)) for (const m of [...min.values].sort((a, b) => a - b)) times.push(`${pad(h)}:${pad(m)}${secZero ? '' : ':' + pad([...sec.values][0])}`);
        return { head: `Às ${joinList(times)}` };
    }
    return { head: `${cap(restrictedTimeUnit(min, 'minuto', 'minutos'))}${secTail}`, win: hourWindow(hour) };
}

const cap = s => s[0].toUpperCase() + s.slice(1);

function domClauses(c) {
    const f = c.dom, out = [];
    if (f.star) return out;
    if (f.step && f.values.size && !f.last && !f.lastOffset && !f.lastWeekday && !f.weekdays.length) {
        const { n, start, end, star } = f.step;
        out.push(n === 1 ? 'todo dia' : `a cada ${n} dias` + (star ? '' : end !== null ? `, do dia ${start} ao ${end}` : `, a partir do dia ${start}`));
        return out;
    }
    if (f.values.size) {
        if (f.values.size === 1) out.push(`no dia ${[...f.values][0]}`);
        else out.push(`nos dias ${joinList(runs(f.values, String, (a, b) => `${a} a ${b}`))}`);
    }
    if (f.last) out.push('no último dia do mês');
    if (f.lastOffset) out.push(`${f.lastOffset} ${f.lastOffset === 1 ? 'dia' : 'dias'} antes do último dia do mês`);
    if (f.lastWeekday) out.push('no último dia útil do mês');
    f.weekdays.forEach(n => out.push(`no dia útil mais próximo do dia ${n}`));
    return out;
}

function dowClauses(c) {
    const f = c.dow, out = [];
    if (f.star) return out;
    const q = c.dialect === 'quartz';
    const idx = v => (q ? v - 1 : v) % 7;                       // → 0=domingo
    if (f.step && !f.lasts.length && !f.nths.length) {
        const vals = [...f.values].map(idx).sort((a, b) => a - b);
        if (vals.length) { out.push(`em ${joinList(vals.map(i => DOW_NAMES[i]))}`); return out; }
    }
    if (f.values.size) {
        const vals = [...f.values].map(idx);
        const uniq = [...new Set(vals)].sort((a, b) => a - b);
        // Segunda a sábado/domingo: ordem da semana começando na segunda
        const wk = uniq.map(i => (i + 6) % 7).sort((a, b) => a - b);
        if (uniq.length === 1) out.push(`toda${DOW_FEM[uniq[0]] ? '' : ''} ${DOW_FULL[uniq[0]]}`.replace('toda domingo', 'todo domingo').replace('toda sábado', 'todo sábado'));
        else {
            const items = runs(wk, i => DOW_NAMES[(i + 1) % 7], (a, b) => `de ${DOW_NAMES[(a + 1) % 7]} a ${DOW_NAMES[(b + 1) % 7]}`);
            out.push(`${items[0].startsWith('de ') ? '' : 'em '}${joinList(items)}`);
        }
    }
    f.lasts.forEach(v => { const i = idx(v); out.push(`${DOW_FEM[i] ? 'na última' : 'no último'} ${DOW_FULL[i]} do mês`); });
    f.nths.forEach(([v, k]) => { const i = idx(v); out.push(`${DOW_FEM[i] ? `na ${k}ª` : `no ${k}º`} ${DOW_FULL[i]} do mês`); });
    return out;
}

function monthClause(c) {
    const f = c.mon;
    if (isStar(f)) return '';
    if (f.step) {
        const { n, start, end, star } = f.step;
        return `${n === 1 ? 'todo mês' : `a cada ${n} meses`}${star ? '' : end !== null ? `, de ${MONTH_NAMES[start - 1]} a ${MONTH_NAMES[end - 1]}` : `, a partir de ${MONTH_NAMES[start - 1]}`}`;
    }
    const items = runs(f.values, m => MONTH_NAMES[m - 1], (a, b) => `de ${MONTH_NAMES[a - 1]} a ${MONTH_NAMES[b - 1]}`);
    return (items[0].startsWith('de ') ? '' : 'em ') + joinList(items);
}

function yearClause(c) {
    const f = c.year;
    if (!f || isStar(f)) return '';
    if (f.step) return `a cada ${f.step.n} anos, a partir de ${f.step.start}`;
    return `${f.values.size === 1 ? 'em' : 'nos anos'} ${joinList(runs(f.values, String, (a, b) => `${a} a ${b}`))}`;
}

export function describeCron(c) {
    const { head, win } = describeTime(c);
    const dom = domClauses(c), dow = dowClauses(c);
    const days = [];
    if (dom.length && dow.length) days.push(`${joinList(dom)}${c.dayOr ? ' ou ' : ' e '}${dow.join(' e ')}`);
    else if (dom.length || dow.length) days.push(joinList([...dom, ...dow]));
    // Frequência/horário primeiro, depois dias, mês, ano; a janela de horas fecha a frase
    return [head, ...days, monthClause(c), yearClause(c), win].filter(Boolean).join(', ') + '.';
}
