// cURL ↔ requisição. Cobre o que "Copy as cURL" do Chrome/Firefox/Postman gera, em bash e no
// cmd do Windows, e as opções mais usadas à mão. Opções sem equivalente no navegador viram avisos.

// ── TOKENIZAÇÃO (bash e cmd) ──────────────────────────────────────
// bash: '…' literal, "…" com \" \\ \$ \`, $'…' com escapes C, \ fora de aspas, \<quebra> continua a linha
function tokenizeBash(src) {
    const out = [];
    let cur = '', has = false, i = 0;
    const push = () => { if (has) out.push(cur); cur = ''; has = false; };
    while (i < src.length) {
        const c = src[i];
        if (c === '\\' && src[i + 1] === '\n') { i += 2; continue; }
        if (c === '\\' && src[i + 1] === '\r' && src[i + 2] === '\n') { i += 3; continue; }
        if (/\s/.test(c)) { push(); i++; continue; }
        has = true;
        if (c === "'") {
            const end = src.indexOf("'", i + 1);
            if (end < 0) throw new Error('aspas simples sem fechamento');
            cur += src.slice(i + 1, end); i = end + 1;
        } else if (c === '$' && src[i + 1] === "'") {
            i += 2;
            const ESC = { n: '\n', t: '\t', r: '\r', '\\': '\\', "'": "'", '"': '"', '0': '\0' };
            while (i < src.length && src[i] !== "'") {
                if (src[i] === '\\') {
                    const n = src[i + 1];
                    if (n === 'u' || n === 'x') {
                        const len = n === 'u' ? 4 : 2, hex = src.slice(i + 2, i + 2 + len);
                        cur += String.fromCharCode(parseInt(hex, 16)); i += 2 + len; continue;
                    }
                    cur += ESC[n] ?? n; i += 2;
                } else cur += src[i++];
            }
            if (src[i] !== "'") throw new Error('aspas sem fechamento');
            i++;
        } else if (c === '"') {
            i++;
            while (i < src.length && src[i] !== '"') {
                if (src[i] === '\\' && '"\\$`\n'.includes(src[i + 1])) { if (src[i + 1] !== '\n') cur += src[i + 1]; i += 2; }
                else cur += src[i++];
            }
            if (src[i] !== '"') throw new Error('aspas duplas sem fechamento');
            i++;
        } else if (c === '\\') { cur += src[i + 1] ?? ''; i += 2; }
        else { cur += c; i++; }
    }
    push();
    return out;
}

// cmd (Chrome → "Copy as cURL (cmd)") em duas camadas, como o Windows faz:
// 1) o cmd remove os ^ de escape (^" ^& ^% …) e ^<quebra> continua a linha;
// 2) o curl.exe separa os argumentos pelas regras do runtime C: "…" agrupa, \" é aspa literal,
//    "" dentro de aspas é aspa literal, e barras antes de aspas valem pela metade.
function tokenizeCmd(src) {
    const line = src.replace(/\^\r?\n/g, '').replace(/\^(.)/gs, '$1');
    const out = [];
    let cur = '', has = false, inQ = false, i = 0;
    const push = () => { if (has) out.push(cur); cur = ''; has = false; };
    while (i < line.length) {
        const c = line[i];
        if (c === '\\') {
            let n = 0; while (line[i] === '\\') { n++; i++; }
            if (line[i] === '"') { cur += '\\'.repeat(n >> 1); if (n & 1) { cur += '"'; i++; } }
            else cur += '\\'.repeat(n);
            has = true; continue;
        }
        if (c === '"') {
            if (inQ && line[i + 1] === '"') { cur += '"'; i += 2; continue; }
            inQ = !inQ; has = true; i++; continue;
        }
        if (!inQ && /\s/.test(c)) { push(); i++; continue; }
        cur += c; has = true; i++;
    }
    if (inQ) throw new Error('aspas duplas sem fechamento');
    push();
    return out;
}

// O Chrome no Windows escapa "%" como ^%^ e aspas como ^\^" no formato cmd
const looksLikeCmd = src => /\^\s*\r?\n|\^"/.test(src);

// ── PARSER ────────────────────────────────────────────────────────
const IGNORED = new Set(['-s', '--silent', '-S', '--show-error', '-v', '--verbose', '-i', '--include', '-L', '--location',
    '-k', '--insecure', '--compressed', '-f', '--fail', '-g', '--globoff', '--http1.1', '--http2', '--no-buffer', '-N']);
const IGNORED_WITH_ARG = new Set(['-o', '--output', '-w', '--write-out', '-m', '--max-time', '--connect-timeout',
    '--retry', '-x', '--proxy', '--cacert', '--cert', '--key', '--resolve', '-c', '--cookie-jar']);
const DATA = new Set(['-d', '--data', '--data-raw', '--data-binary', '--data-ascii', '--data-urlencode']);

export const looksLikeCurl = text => /^\s*curl(\.exe)?\s/i.test(text);

export function parseCurl(text) {
    const tokens = (looksLikeCmd(text) ? tokenizeCmd : tokenizeBash)(text.trim());
    if (!/^curl(\.exe)?$/i.test(tokens[0] || '')) throw new Error('o comando não começa com curl');

    let method = '', url = '', getMode = false, head = false;
    const headers = [];
    const data = [];
    const warnings = [];
    const setHeader = (k, v) => headers.push([k.trim(), v.trim()]);

    for (let i = 1; i < tokens.length; i++) {
        let tok = tokens[i];
        let val = null;
        // --opcao=valor
        const eq = tok.match(/^(--[\w-]+)=(.*)$/s);
        if (eq) { tok = eq[1]; val = eq[2]; }
        const next = () => val ?? tokens[++i] ?? '';

        if (tok === '-X' || tok === '--request') method = next().toUpperCase();
        else if (/^-X./.test(tok)) method = tok.slice(2).toUpperCase();
        else if (tok === '-H' || tok === '--header') {
            const h = next(); const at = h.indexOf(':');
            if (at > 0) setHeader(h.slice(0, at), h.slice(at + 1));
            else warnings.push(`Header ignorado (sem ":"): ${h}`);
        }
        else if (DATA.has(tok)) {
            let d = next();
            if (tok === '--data-urlencode') {
                const at = d.indexOf('=');
                d = at >= 0 ? `${d.slice(0, at)}=${encodeURIComponent(d.slice(at + 1))}` : encodeURIComponent(d);
            }
            if (d.startsWith('@') && tok !== '--data-raw') warnings.push(`Dados de arquivo (${d}) não podem ser lidos pelo navegador`);
            data.push(d);
        }
        else if (tok === '--json') {
            data.push(next());
            if (!headers.some(([k]) => /^content-type$/i.test(k))) setHeader('Content-Type', 'application/json');
            if (!headers.some(([k]) => /^accept$/i.test(k))) setHeader('Accept', 'application/json');
        }
        else if (tok === '-u' || tok === '--user') {
            const cred = next();
            setHeader('Authorization', `Basic ${btoa(unescape(encodeURIComponent(cred)))}`);
        }
        else if (tok === '-b' || tok === '--cookie') {
            const c = next();
            if (c.includes('=')) setHeader('Cookie', c); else warnings.push(`Arquivo de cookies ignorado: ${c}`);
        }
        else if (tok === '-A' || tok === '--user-agent') setHeader('User-Agent', next());
        else if (tok === '-e' || tok === '--referer') setHeader('Referer', next());
        else if (tok === '--url') url = next();
        else if (tok === '-G' || tok === '--get') getMode = true;
        else if (tok === '-I' || tok === '--head') head = true;
        else if (tok === '-F' || tok === '--form') { next(); warnings.push('Formulário multipart (-F) não é suportado: envie o body manualmente'); }
        else if (IGNORED.has(tok)) { /* sem efeito no navegador */ }
        else if (IGNORED_WITH_ARG.has(tok)) next();
        else if (tok.startsWith('-') && tok.length > 1) warnings.push(`Opção ignorada: ${tok}`);
        else if (!url) url = tok;
        else warnings.push(`Argumento extra ignorado: ${tok}`);
    }

    if (!url) throw new Error('nenhuma URL encontrada no comando');
    let body = data.join('&');
    if (getMode && body) { url += (url.includes('?') ? '&' : '?') + body; body = ''; }
    if (!method) method = head ? 'HEAD' : body ? 'POST' : 'GET';
    // -d sem Content-Type: o curl manda application/x-www-form-urlencoded
    if (body && !headers.some(([k]) => /^content-type$/i.test(k)) && data.length) {
        setHeader('Content-Type', 'application/x-www-form-urlencoded');
    }
    return { method, url, headers, body, warnings };
}

// ── GERADOR (bash) ────────────────────────────────────────────────
const q = s => `'${String(s).replace(/'/g, `'\\''`)}'`;

export function toCurl({ method, url, headers = [], body = '' }) {
    const parts = ['curl'];
    // GET sem body é o padrão; POST com body também, mas explícito fica mais legível
    if (method !== 'GET' || body) parts.push('-X', method);
    parts.push(q(url));
    headers.forEach(([k, v]) => parts.push('-H', q(`${k}: ${v}`)));
    if (body) parts.push('--data-raw', q(body));
    // Uma opção por linha a partir da URL: fácil de ler e de editar no terminal
    let out = parts.slice(0, parts.indexOf(q(url)) + 1).join(' ');
    for (let i = parts.indexOf(q(url)) + 1; i < parts.length; i += 2) out += ` \\\n  ${parts[i]} ${parts[i + 1]}`;
    return out;
}
