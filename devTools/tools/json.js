import { $ } from '../js/core/dom.js';
import { describeJsonError } from '../js/shared/json.js';

const template = `
    <textarea id="json-input" class="form-control form-control-sm flex-grow-1 font-monospace mb-2" rows="6"
        placeholder="Cole seu JSON cru aqui..." aria-label="JSON de entrada"></textarea>
    <div id="json-error" class="alert alert-danger py-1 px-2 mb-2 small d-none"></div>
    <div class="btn-group w-100">
        <button type="button" data-action="format" class="btn btn-sm btn-outline-success" title="Formatar (Ctrl+Enter)">Beautify</button>
        <button type="button" data-action="minify" class="btn btn-sm btn-outline-secondary">Minify</button>
        <button type="button" data-action="clear" class="btn btn-sm btn-outline-danger">Limpar</button>
    </div>`;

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
    width: 'quarter',
    header: 'bg-dark text-white',
    bodyClass: 'd-flex flex-column',
    template,
    actions: { format: formatJSON, minify: minifyJSON, clear: clearJSON },
    init() {
        const input = $('json-input');
        input.addEventListener('input', hideJsonError);
        input.addEventListener('keydown', e => {
            if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); formatJSON(); }
        });
    },
};
