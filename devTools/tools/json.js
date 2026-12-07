import { $ } from '../js/core/dom.js';
import { describeJsonError } from '../js/shared/json.js';

const template = `
    <div class="d-flex gap-2 flex-wrap">
        <button type="button" data-action="format" class="btn btn-sm btn-accent" title="Formatar (Ctrl+Enter)">
            <i class="bi bi-text-indent-left me-1" aria-hidden="true"></i>Beautify
        </button>
        <button type="button" data-action="minify" class="btn btn-sm btn-outline-secondary">Minify</button>
        <button type="button" data-action="clear" class="btn btn-sm btn-outline-secondary ms-auto">
            <i class="bi bi-x-lg me-1" aria-hidden="true"></i>Limpar
        </button>
    </div>
    <div id="json-error" data-announce="always" class="alert alert-danger py-1 px-2 mb-0 small d-none"></div>
    <textarea id="json-input" class="form-control form-control-sm editor editor-tall" spellcheck="false"
        placeholder="Cole seu JSON cru aqui... (Ctrl+Enter formata)" aria-label="JSON de entrada"></textarea>`;

function runJsonTransform(transform) {
    const el = $('json-input');
    if (!el.value.trim()) return;
    try {
        el.value = transform(JSON.parse(el.value));
        hideJsonError();
    } catch (err) {
        const info = describeJsonError(el.value, err);
        const errEl = $('json-error');
        errEl.innerHTML = '<i class="bi bi-x-circle-fill me-1" aria-hidden="true"></i>';
        errEl.appendChild(document.createTextNode(info.text));
        errEl.classList.remove('d-none');
        // Leva o cursor até o ponto do erro
        if (info.pos !== null) {
            el.focus();
            el.setSelectionRange(info.pos, Math.min(info.pos + 1, el.value.length));
        }
    }
}

const hideJsonError = () => $('json-error').classList.add('d-none');
const formatJSON = () => runJsonTransform(v => JSON.stringify(v, null, 4));
const minifyJSON = () => runJsonTransform(v => JSON.stringify(v));
const clearJSON  = () => { $('json-input').value = ''; hideJsonError(); };

export default {
    id: 'json',
    name: 'Formatador JSON',
    icon: 'bi-braces',
    category: 'formatar',
    keywords: 'beautify minify pretty',
    template,
    persist: ['json-input'],
    shortcuts: { run: '[data-action="format"]', copy: '#json-input', clear: '[data-action="clear"]' },
    actions: { format: formatJSON, minify: minifyJSON, clear: clearJSON },
    init() {
        const input = $('json-input');
        input.addEventListener('input', hideJsonError);
    },
};
