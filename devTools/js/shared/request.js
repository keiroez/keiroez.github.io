// Lógica do API Tester sem DOM: query string, variáveis {{nome}} e dados sensíveis.

// ── DADOS SENSÍVEIS ───────────────────────────────────────────────
// Headers, parâmetros e variáveis com estes nomes só são salvos (histórico, ambientes)
// se o usuário ativar a opção. Na dúvida, o nome conta como sensível.
const SENSITIVE_RE = /^(authorization|proxy-authorization|cookie|set-cookie)$|token|secret|passw|senha|api[-_]?key|apikey|auth|session|sess|csrf|xsrf|signature|sig$|credential|private/i;
export const isSensitiveName = name => SENSITIVE_RE.test(String(name).trim());

// ── QUERY STRING ──────────────────────────────────────────────────
// Feito à mão (sem new URL): a URL pode ter {{variáveis}} e ainda não ser válida.
const safeDecode = s => { try { return decodeURIComponent(s.replace(/\+/g, ' ')); } catch { return s; } };

// Codifica, mas mantém {{variáveis}} legíveis para serem trocadas no envio
const encodePart = s => String(s).split(/(\{\{[^{}]*\}\})/).map((p, i) => i % 2 ? p : encodeURIComponent(p)).join('');

export function splitUrl(url) {
    const hashAt = url.indexOf('#');
    const hash = hashAt >= 0 ? url.slice(hashAt) : '';
    const noHash = hashAt >= 0 ? url.slice(0, hashAt) : url;
    const qAt = noHash.indexOf('?');
    if (qAt < 0) return { base: noHash, params: [], hash };
    const params = noHash.slice(qAt + 1).split('&').filter(Boolean).map(pair => {
        const eq = pair.indexOf('=');
        return eq < 0 ? [safeDecode(pair), ''] : [safeDecode(pair.slice(0, eq)), safeDecode(pair.slice(eq + 1))];
    });
    return { base: noHash.slice(0, qAt), params, hash };
}

export function joinUrl(base, params, hash = '') {
    const qs = params.filter(([k]) => k !== '').map(([k, v]) => v === '' ? encodePart(k) : `${encodePart(k)}=${encodePart(v)}`).join('&');
    return base + (qs ? `?${qs}` : '') + hash;
}

// ── VARIÁVEIS {{nome}} ────────────────────────────────────────────
const VAR_RE = /\{\{\s*([\w.-]+)\s*\}\}/g;

// Troca as variáveis; as que não existem no ambiente vão para missing (e ficam no texto)
export function applyVars(text, vars, missing = new Set()) {
    return String(text).replace(VAR_RE, (whole, name) => {
        if (Object.hasOwn(vars, name)) return vars[name];
        missing.add(name);
        return whole;
    });
}

// ── HISTÓRICO ─────────────────────────────────────────────────────
export const HISTORY_MAX = 30;
const BODY_MAX = 20_000;

// Cópia da requisição para salvar. Sem a opção, tira headers sensíveis e esvazia
// parâmetros sensíveis da URL ({{variáveis}} ficam: o valor real está no ambiente).
export function historyEntry(req, keepSecrets) {
    const dropped = [];
    let url = req.url;
    let headers = req.headers;
    if (!keepSecrets) {
        headers = headers.filter(([k]) => {
            if (!isSensitiveName(k)) return true;
            dropped.push(k); return false;
        });
        const { base, params, hash } = splitUrl(url);
        let changed = false;
        const clean = params.map(([k, v]) => {
            if (isSensitiveName(k) && v && !/^\{\{[^{}]+\}\}$/.test(v)) { dropped.push(k); changed = true; return [k, '']; }
            return [k, v];
        });
        if (changed) url = joinUrl(base, clean, hash);
    }
    const body = req.body.length > BODY_MAX ? '' : req.body;
    return {
        method: req.method, url, headers, body,
        ...(body !== req.body && { bodyOmitted: true }),
        ...(dropped.length && { dropped }),
    };
}

// Mesma requisição (para não repetir no histórico)
export const sameRequest = (a, b) => a.method === b.method && a.url === b.url && a.body === b.body &&
    JSON.stringify(a.headers) === JSON.stringify(b.headers);

// ── FORMATAÇÃO ────────────────────────────────────────────────────
export function formatBytes(n) {
    if (n < 1024) return `${n} B`;
    if (n < 1024 * 1024) return `${(n / 1024).toFixed(1).replace('.', ',')} KB`;
    return `${(n / 1024 / 1024).toFixed(1).replace('.', ',')} MB`;
}
