// Diff semântico de JSON: lista de mudanças por caminho JSONPath (lógica pura, sem DOM)
import { describeJsonError } from './json.js';

const IDENT = /^[A-Za-z_$][\w$]*$/;

const isObj = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const kindOf = v => v === null ? 'null' : Array.isArray(v) ? 'array' : typeof v;

function keyPath(base, key) {
    return IDENT.test(key) ? `${base}.${key}` : `${base}['${key.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}']`;
}

// Faz o parse de um lado; devolve { ok, value } ou { ok:false, message } com a causa legível
export function parseJsonSide(text, label) {
    try {
        return { ok: true, value: JSON.parse(text) };
    } catch (err) {
        const info = describeJsonError(text, err);
        return { ok: false, message: `Lado "${label}" não é um JSON válido — ${info.text}` };
    }
}

// Elementos casáveis por chave: todos objetos, com a chave primitiva e sem repetição
function keyedIndex(arr, idKey) {
    if (!idKey || !arr.length) return null;
    const map = new Map();
    for (const item of arr) {
        if (!isObj(item) || !Object.hasOwn(item, idKey)) return null;
        const id = item[idKey];
        if (id !== null && typeof id === 'object') return null;
        const k = kindOf(id) + ':' + String(id);
        if (map.has(k)) return null;
        map.set(k, { id, item });
    }
    return map;
}

function idSelector(path, idKey, id) {
    const lit = typeof id === 'string' ? `'${id.replace(/'/g, "\\'")}'` : String(id);
    return `${path}[?(@.${IDENT.test(idKey) ? idKey : `['${idKey}']`}==${lit})]`;
}

/**
 * Compara dois valores JSON. Ignora ordem de chaves e formatação.
 * @param {*} a original
 * @param {*} b modificado
 * @param {{arrayKey?: string}} [opts] arrayKey: chave identificadora p/ ignorar ordem em arrays de objetos
 * @returns {{op:'add'|'del'|'chg', path:string, from?:*, to?:*, value?:*}[]}
 */
export function diffJson(a, b, opts = {}) {
    const idKey = (opts.arrayKey || '').trim();
    const out = [];

    const walk = (x, y, path) => {
        const kx = kindOf(x), ky = kindOf(y);
        if (kx !== ky) { out.push({ op: 'chg', path, from: x, to: y }); return; }

        if (kx === 'object') {
            for (const k of Object.keys(x)) {
                const p = keyPath(path, k);
                if (Object.hasOwn(y, k)) walk(x[k], y[k], p);
                else out.push({ op: 'del', path: p, value: x[k] });
            }
            for (const k of Object.keys(y)) {
                if (!Object.hasOwn(x, k)) out.push({ op: 'add', path: keyPath(path, k), value: y[k] });
            }
        } else if (kx === 'array') {
            const mx = keyedIndex(x, idKey), my = keyedIndex(y, idKey);
            if (mx && my) {
                for (const [k, { id, item }] of mx) {
                    const p = idSelector(path, idKey, id);
                    if (my.has(k)) walk(item, my.get(k).item, p);
                    else out.push({ op: 'del', path: p, value: item });
                }
                for (const [k, { id, item }] of my) {
                    if (!mx.has(k)) out.push({ op: 'add', path: idSelector(path, idKey, id), value: item });
                }
            } else {
                const n = Math.min(x.length, y.length);
                for (let i = 0; i < n; i++) walk(x[i], y[i], `${path}[${i}]`);
                for (let i = n; i < x.length; i++) out.push({ op: 'del', path: `${path}[${i}]`, value: x[i] });
                for (let i = n; i < y.length; i++) out.push({ op: 'add', path: `${path}[${i}]`, value: y[i] });
            }
        } else if (!Object.is(x, y)) {
            out.push({ op: 'chg', path, from: x, to: y });
        }
    };

    walk(a, b, '$');
    return out;
}

// Valor em uma linha, truncado para a lista não explodir com objetos grandes
export function formatJsonValue(v, max = 120) {
    const s = JSON.stringify(v);
    return s.length > max ? s.slice(0, max - 1) + '…' : s;
}
