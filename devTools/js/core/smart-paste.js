// Smart paste: reconhece o que foi colado e sugere a ferramenta certa.
// A detecção é 100% local e não guarda nada; as sugestões aparecem na paleta de comandos.
// Mais de uma possibilidade (ex.: JSON → formatar ou comparar) vira uma lista para o usuário
// escolher: nada é aberto sozinho.
import { goTo } from './workbench.js';
import { toastUndo } from './toast.js';
import { base64ToBytes, b64UrlPad, b64UrlDecode } from '../shared/encoding.js';
import { isValidCpf, isValidCnpj, normalizeCnpj } from '../shared/documents.js';
import { looksLikeCurl, parseCurl } from '../shared/curl.js';

const MAX_PASTE = 5_000_000;   // acima disso não vale a pena analisar
const $ = id => document.getElementById(id);

// ── PREENCHER A FERRAMENTA ────────────────────────────────────────
function setField(el, value) {
    el.value = value;
    el.dispatchEvent(new Event(el.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }));
}

// Abre a ferramenta, coloca o texto no campo e, se houver, dispara a ação principal.
// Se o campo já tinha outro conteúdo, oferece Desfazer.
function sendTo(route, fieldId, value, { before, after } = {}) {
    return () => goTo(route, () => {
        const el = $(fieldId);
        if (!el) return;
        const prev = el.value;
        before?.();
        setField(el, value);
        after?.();
        if (prev.trim() && prev !== value) {
            toastUndo('O conteúdo anterior da ferramenta foi substituído.', () => setField(el, prev));
        }
    });
}

const click = selector => () => document.querySelector(selector)?.click();
const preview = text => (text.length > 40 ? `${text.slice(0, 40)}…` : text).replace(/\s+/g, ' ');

// ── DETECTORES ────────────────────────────────────────────────────
// Cada um recebe o texto (sem espaços nas pontas) e devolve zero ou mais sugestões.
function jwt(text) {
    const m = text.match(/^(eyJ[\w-]+)\.([\w-]*)\.([\w-]*)$/);
    if (!m) return [];
    let alg = '';
    try { alg = JSON.parse(b64UrlDecode(m[1])).alg || ''; } catch { return []; }
    return [{ title: 'Abrir no Decodificador JWT', icon: 'bi-shield-lock', category: 'decodificar', hint: alg ? `JWT · ${alg}` : 'JWT',
        run: sendTo('jwt', 'jwt-input', text) }];
}

function curl(text) {
    if (!looksLikeCurl(text)) return [];
    const { method, url } = parseCurl(text);   // cURL quebrado: o try de detectPaste descarta
    let host = url;
    try { host = new URL(url).host; } catch { /* URL com {{variáveis}} */ }
    return [{ title: 'Importar no API Tester', icon: 'bi-send', category: 'rede', hint: `cURL · ${method} ${host}`,
        run: sendTo('api', 'api-curl-input', text, { after: click('#mod-api [data-action="import-curl"]') }) }];
}

function json(text) {
    if (!/^[[{]/.test(text)) return [];
    try { JSON.parse(text); } catch { return []; }
    return [
        { title: 'Formatar no Formatador JSON', icon: 'bi-braces', category: 'formatar', hint: 'JSON',
          run: sendTo('json', 'json-input', text, { after: click('#mod-json [data-action="format"]') }) },
        { title: 'Comparar no Diff (lado original)', icon: 'bi-file-diff', category: 'formatar', hint: 'JSON',
          run: sendTo('diff', 'diff-left', text, { after: () => $('diff-right')?.focus() }) },
    ];
}

function timestamp(text) {
    if (!/^-?(\d{10}|\d{13}|\d{16}|\d{19})$/.test(text)) return [];
    const unit = { 10: 's', 13: 'ms', 16: 'µs', 19: 'ns' }[text.replace('-', '').length];
    return [{ title: 'Converter no Timestamp', icon: 'bi-clock-history', category: 'decodificar', hint: `epoch em ${unit}`,
        run: sendTo('timestamp', 'ts-epoch-input', text) }];
}

function documents(text) {
    if (!/^[\d.\-/\sA-Za-z]+$/.test(text) || text.length > 20) return [];
    const digits = text.replace(/\D/g, '');
    const clean = normalizeCnpj(text);
    let kind = '';
    if (/^\d+$/.test(clean) && digits.length === 11 && isValidCpf(digits)) kind = 'CPF';
    else if (clean.length === 14 && isValidCnpj(clean)) kind = /[A-Z]/.test(clean) ? 'CNPJ alfanumérico' : 'CNPJ';
    if (!kind) return [];
    return [{ title: 'Validar no Gerador de Dados (BR)', icon: 'bi-person-vcard', category: 'gerar', hint: `${kind} válido`,
        run: sendTo('fake', 'fake-validate-input', text) }];
}

// Base64 de PDF vai para o conversor; Base64 de texto legível, para o Encoder
function base64(text) {
    const dataUri = text.match(/^data:application\/pdf;base64,/i);
    const body = text.replace(/^data:[\w/+.-]+;base64,/i, '').replace(/\s/g, '');
    if (body.length < 16 || !/^[A-Za-z0-9+/_-]+={0,2}$/.test(body)) return [];
    const urlSafe = /[-_]/.test(body);
    let bytes;
    try { bytes = base64ToBytes(urlSafe ? b64UrlPad(body) : body); } catch { return []; }

    if (dataUri || String.fromCharCode(...bytes.subarray(0, 5)) === '%PDF-') {
        return [{ title: 'Abrir no Base64 → PDF', icon: 'bi-file-earmark-pdf', category: 'decodificar', hint: 'Base64 de PDF',
            run: sendTo('base64pdf', 'b64-input', text, { after: click('#mod-base64pdf [data-action="convert"]') }) }];
    }
    let decoded;
    try { decoded = new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch { return []; }
    // Texto de verdade: quase tudo imprimível (evita sugerir para palavras que só parecem Base64)
    const printable = [...decoded].filter(c => c >= ' ' || c === '\n' || c === '\r' || c === '\t').length;
    if (!decoded.length || printable / [...decoded].length < 0.95) return [];
    const op = urlSafe ? 'base64url' : 'base64';
    return [{ title: 'Decodificar Base64 no Encoder', icon: 'bi-arrow-left-right', category: 'decodificar', hint: `→ ${preview(decoded)}`,
        run: sendTo('encode', 'encode-input', text, { before: () => setField($('encode-op'), op), after: click('#mod-encode [data-mode="dec"]') }) }];
}

function urlEncoded(text) {
    if (!/%[0-9A-Fa-f]{2}/.test(text)) return [];
    let decoded;
    try { decoded = decodeURIComponent(text); } catch { return []; }
    if (decoded === text) return [];
    return [{ title: 'Decodificar URL no Encoder', icon: 'bi-link-45deg', category: 'decodificar', hint: `→ ${preview(decoded)}`,
        run: sendTo('encode', 'encode-input', text, { before: () => setField($('encode-op'), 'url'), after: click('#mod-encode [data-mode="dec"]') }) }];
}

function htmlEntities(text) {
    if (!/&(#\d+|#x[0-9a-f]+|[a-z]+);/i.test(text)) return [];
    return [{ title: 'Decodificar entidades HTML no Encoder', icon: 'bi-code-slash', category: 'decodificar', hint: 'HTML',
        run: sendTo('encode', 'encode-input', text, { before: () => setField($('encode-op'), 'html'), after: click('#mod-encode [data-mode="dec"]') }) }];
}

const DETECTORS = [curl, jwt, json, timestamp, documents, base64, urlEncoded, htmlEntities];

// Sugestões para o texto colado, já no formato de comando da paleta ([] se nada reconhecido)
export function detectPaste(raw) {
    const text = String(raw ?? '').trim();
    if (!text || text.length > MAX_PASTE) return [];
    return DETECTORS.flatMap(detect => {
        try { return detect(text); } catch { return []; }
    }).map((s, i) => ({ ...s, id: `paste:${i}`, group: 'Conteúdo colado' }));
}
