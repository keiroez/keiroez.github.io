import { $, copyWithFeedback } from '../js/core/dom.js';
import { syntaxHighlight } from '../js/shared/json.js';

const KEY = 'api_last_url';
const BODY_METHODS = ['POST', 'PUT', 'PATCH'];

const template = `
    <!-- Linha: Method + URL + Run -->
    <div class="input-group">
        <select id="api-method" class="form-select form-select-sm api-method" aria-label="Método HTTP">
            <option>GET</option>
            <option>POST</option>
            <option>PUT</option>
            <option>PATCH</option>
            <option>DELETE</option>
        </select>
        <input type="url" id="api-url" class="form-control form-control-sm font-monospace"
            placeholder="https://api.exemplo.com/endpoint" aria-label="URL da requisição" data-enter="run">
        <button type="button" class="btn btn-accent btn-sm" id="api-run-btn" data-action="run" title="Executar (Enter)" aria-label="Executar requisição">
            <i class="bi bi-play-fill" aria-hidden="true"></i>
        </button>
    </div>

    <!-- Headers accordion -->
    <div class="accordion accordion-flush border rounded" id="apiAccordion">
        <div class="accordion-item">
            <h2 class="accordion-header">
                <button class="accordion-button collapsed py-2 small" type="button"
                    data-bs-toggle="collapse" data-bs-target="#apiHeadersPane" aria-controls="apiHeadersPane" aria-expanded="false">
                    <i class="bi bi-list-columns me-2" aria-hidden="true"></i>Headers customizados (opcional)
                </button>
            </h2>
            <div id="apiHeadersPane" class="accordion-collapse collapse">
                <div class="accordion-body py-2 px-2">
                    <textarea id="api-headers" class="form-control form-control-sm font-monospace" rows="3" aria-label="Headers em JSON"
                        placeholder='{"Authorization": "Bearer token", "X-API-Key": "abc123"}'></textarea>
                </div>
            </div>
        </div>
    </div>

    <!-- Body (POST/PUT/PATCH) -->
    <div id="api-body-wrap" class="d-none">
        <label class="form-label small fw-semibold mb-1" for="api-body">Body (JSON)</label>
        <textarea id="api-body" class="form-control form-control-sm font-monospace" rows="3"
            placeholder='{"key": "value"}'></textarea>
    </div>

    <!-- Barra de status -->
    <div class="d-flex align-items-center gap-2 flex-wrap">
        <span id="api-status-badge" data-announce class="badge bg-secondary" style="display:none!important"></span>
        <span id="api-time-badge" data-announce class="badge bg-secondary" style="display:none!important; font-weight:400"></span>
        <button type="button" id="api-copy-btn" class="btn btn-sm btn-outline-secondary ms-auto" data-action="copy" style="display:none!important">
            <i class="bi bi-clipboard" aria-hidden="true"></i> Copiar
        </button>
    </div>

    <!-- Resposta -->
    <div class="api-response-wrap mono-box">
        <pre id="api-response" class="mb-0"><span class="text-muted fst-italic">// resposta aparece aqui</span></pre>
    </div>`;

function resetApiBtn() {
    const btn = $('api-run-btn');
    btn.innerHTML = '<i class="bi bi-play-fill" aria-hidden="true"></i>';
    btn.disabled = false;
}

async function runApiRequest() {
    const url = $('api-url').value.trim();
    if (!url) return;

    const method     = $('api-method').value;
    const headersRaw = $('api-headers').value.trim();
    const bodyRaw    = $('api-body').value.trim();

    const runBtn      = $('api-run-btn');
    const statusBadge = $('api-status-badge');
    const timeBadge   = $('api-time-badge');
    const copyBtn     = $('api-copy-btn');
    const pre         = $('api-response');

    // Reset UI / spinner
    runBtn.innerHTML = '<span class="spinner-border spinner-border-sm" aria-hidden="true"></span>';
    runBtn.disabled = true;
    statusBadge.style.display = 'none';
    timeBadge.style.display   = 'none';
    copyBtn.style.display     = 'none';

    const options = { method, headers: {} };

    if (headersRaw) {
        try { Object.assign(options.headers, JSON.parse(headersRaw)); }
        catch {
            pre.innerHTML = '<span class="text-danger">Headers inválidos — use formato JSON: {"chave": "valor"}</span>';
            resetApiBtn(); return;
        }
    }

    // Content-Type só quando há body: em GET/DELETE ele tornaria a requisição
    // "não simples" e forçaria um preflight OPTIONS (mais falhas de CORS sem motivo).
    if (BODY_METHODS.includes(method) && bodyRaw) {
        options.body = bodyRaw;
        const hasContentType = Object.keys(options.headers).some(k => k.toLowerCase() === 'content-type');
        if (!hasContentType) options.headers['Content-Type'] = 'application/json';
    }

    const t0 = performance.now();
    try {
        const res  = await fetch(url, options);
        const ms   = Math.round(performance.now() - t0);
        const text = await res.text();

        statusBadge.textContent = `${res.status} ${res.statusText}`;
        statusBadge.className = `badge ${res.ok ? 'bg-success' : res.status >= 500 ? 'bg-danger' : 'bg-warning text-dark'}`;
        statusBadge.style.removeProperty('display');

        timeBadge.textContent = `${ms} ms`;
        timeBadge.style.removeProperty('display');

        try {
            pre.innerHTML = syntaxHighlight(JSON.stringify(JSON.parse(text), null, 2));
        } catch {
            pre.textContent = text; // não é JSON — mostra raw
        }

        copyBtn.style.removeProperty('display');
    } catch (err) {
        pre.innerHTML = '<span class="text-danger"></span>';
        pre.firstChild.textContent = `Erro de rede: ${err.message}\n\n` +
            'A requisição sai direto do navegador. Causas comuns:\n' +
            '• o servidor não envia os headers de CORS para esta origem;\n' +
            '• URL http:// chamada a partir de uma página https:// (conteúdo misto);\n' +
            '• servidor fora do ar, DNS ou certificado inválido.';
    }

    resetApiBtn();
}

const copyApiResponse = btn => copyWithFeedback(btn, $('api-response').textContent);

export default {
    id: 'api',
    name: 'API Tester',
    icon: 'bi-send-fill',
    category: 'rede',
    keywords: 'http rest request curl fetch postman',
    info: 'As requisições saem direto do seu navegador: a API precisa permitir CORS para esta origem. Nada é enviado a servidores intermediários.',
    storageKeys: [KEY],
    template,
    ephemeral: 'Headers e body não são salvos: somem ao recarregar. Só a última URL fica guardada.',
    shortcuts: { run: '#api-run-btn', copy: '#api-copy-btn' },
    actions: { run: runApiRequest, copy: copyApiResponse },
    init() {
        const methodSel = $('api-method');
        const urlInput  = $('api-url');

        urlInput.value = localStorage.getItem(KEY) || '';
        urlInput.addEventListener('input', () => localStorage.setItem(KEY, urlInput.value));

        methodSel.addEventListener('change', () => {
            $('api-body-wrap').classList.toggle('d-none', !BODY_METHODS.includes(methodSel.value));
        });
    },
};
