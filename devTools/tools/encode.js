import { $, copyWithFeedback } from '../js/core/dom.js';
import { bytesToBase64, base64ToBytes, b64UrlPad } from '../js/shared/encoding.js';

const HASH_OPS = ['SHA-256', 'SHA-1', 'SHA-512'];

const template = `
    <select id="encode-op" class="form-select form-select-sm w-auto" aria-label="Operação">
        <option value="base64">Base64</option>
        <option value="base64url">Base64 URL-safe</option>
        <option value="url">URL (encodeURIComponent)</option>
        <option value="urlfull">URL completa (encodeURI)</option>
        <option value="html">Entidades HTML</option>
        <option value="hex">Hexadecimal</option>
        <option value="SHA-256">Hash SHA-256</option>
        <option value="SHA-1">Hash SHA-1</option>
        <option value="SHA-512">Hash SHA-512</option>
    </select>


    <div class="d-flex gap-2 flex-wrap">
        <button type="button" data-action="run" data-mode="enc" class="btn btn-sm btn-accent">
            <i class="bi bi-lock-fill me-1" aria-hidden="true"></i>Codificar
        </button>
        <button type="button" id="encode-dec-btn" data-action="run" data-mode="dec" class="btn btn-sm btn-outline-secondary">
            <i class="bi bi-unlock-fill me-1" aria-hidden="true"></i>Decodificar
        </button>
        <button type="button" data-action="clear" class="btn btn-sm btn-outline-danger ms-auto" title="Limpar" aria-label="Limpar">
            <i class="bi bi-x-lg" aria-hidden="true"></i>
        </button>
    </div>

    <div id="encode-error" data-announce="always" class="alert alert-danger py-1 px-2 mb-0 small d-none"></div>

    <div class="row g-2">
        <div class="col-lg-6">
            <textarea id="encode-input" class="form-control form-control-sm editor editor-mid" spellcheck="false"
                placeholder="Texto de entrada..." aria-label="Texto de entrada"></textarea>
        </div>
        <div class="col-lg-6">
            <textarea id="encode-output" class="form-control form-control-sm editor editor-mid" spellcheck="false"
                placeholder="Resultado..." aria-label="Resultado" readonly></textarea>
        </div>
    </div>

    <div class="d-flex gap-2 flex-wrap">
        <button type="button" data-action="copy" id="encode-copy-btn" class="btn btn-sm btn-outline-secondary">
            <i class="bi bi-clipboard me-1" aria-hidden="true"></i>Copiar
        </button>
        <button type="button" data-action="reuse" class="btn btn-sm btn-outline-secondary" title="Usar o resultado como nova entrada">
            <i class="bi bi-arrow-up me-1" aria-hidden="true"></i>Reaproveitar
        </button>
    </div>`;

const escapeHtmlEntities = s =>
    s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function unescapeHtmlEntities(s) {
    // textarea destacado: interpreta entidades sem executar nada
    const el = document.createElement('textarea');
    el.innerHTML = s;
    return el.value;
}

const ENCODE_OPS = {
    base64: {
        enc: s => bytesToBase64(new TextEncoder().encode(s)),
        dec: s => new TextDecoder().decode(base64ToBytes(s)),
    },
    base64url: {
        enc: s => bytesToBase64(new TextEncoder().encode(s)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''),
        dec: s => new TextDecoder().decode(base64ToBytes(b64UrlPad(s))),
    },
    url:     { enc: encodeURIComponent, dec: decodeURIComponent },
    urlfull: { enc: encodeURI,          dec: decodeURI },
    html:    { enc: escapeHtmlEntities, dec: unescapeHtmlEntities },
    hex: {
        enc: s => [...new TextEncoder().encode(s)].map(b => b.toString(16).padStart(2, '0')).join(''),
        dec: s => {
            const clean = s.replace(/(0x|[\s,])/gi, '');
            if (clean.length % 2 || /[^0-9a-f]/i.test(clean)) throw new Error('Hexadecimal inválido.');
            return new TextDecoder().decode(Uint8Array.from(clean.match(/../g) || [], h => parseInt(h, 16)));
        },
    },
};

function onEncodeOpChange() {
    const op = $('encode-op').value;
    const decBtn = $('encode-dec-btn');
    const isHash = HASH_OPS.includes(op);
    decBtn.disabled = isHash;
    decBtn.title = isHash ? 'Hash é via de mão única — não há como decodificar' : '';
}

async function runEncode(mode) {
    const op      = $('encode-op').value;
    const input   = $('encode-input').value;
    const outEl   = $('encode-output');
    const errorEl = $('encode-error');

    errorEl.classList.add('d-none');
    if (!input) { outEl.value = ''; return; }

    try {
        if (HASH_OPS.includes(op)) {
            if (!window.crypto?.subtle) throw new Error('Hash indisponível: exige contexto seguro (https:// ou localhost).');
            const buf = await crypto.subtle.digest(op, new TextEncoder().encode(input));
            outEl.value = [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
            return;
        }
        outEl.value = ENCODE_OPS[op][mode](input);
    } catch (e) {
        outEl.value = '';
        errorEl.textContent = e instanceof DOMException
            ? 'Entrada inválida para esta operação — verifique se o conteúdo está completo e no formato certo.'
            : e.message;
        errorEl.classList.remove('d-none');
    }
}

function copyEncodeOutput(btn) {
    const value = $('encode-output').value;
    if (value) copyWithFeedback(btn, value, '<i class="bi bi-check-lg me-1" aria-hidden="true"></i>Copiado');
}

function moveEncodeOutputToInput() {
    const outEl = $('encode-output');
    if (!outEl.value) return;
    $('encode-input').value = outEl.value;
    outEl.value = '';
}

function clearEncode() {
    $('encode-input').value = '';
    $('encode-output').value = '';
    $('encode-error').classList.add('d-none');
}

export default {
    id: 'encode',
    name: 'Encoder / Decoder',
    icon: 'bi-arrow-left-right',
    category: 'decodificar',
    keywords: 'url base64 html escape',
    template,
    persist: ['encode-op', 'encode-input'],
    shortcuts: { run: '[data-mode="enc"]', copy: '#encode-copy-btn', clear: '[data-action="clear"]' },
    actions: {
        run: el => runEncode(el.dataset.mode),
        clear: clearEncode,
        copy: copyEncodeOutput,
        reuse: moveEncodeOutputToInput,
    },
    init() {
        $('encode-op').addEventListener('change', onEncodeOpChange);
        onEncodeOpChange();
    },
};
