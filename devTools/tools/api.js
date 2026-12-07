// API Tester: requisições direto do navegador, com import/export de cURL, params e headers
// chave-valor, ambientes com {{variáveis}}, histórico e cancelamento.
// Dados sensíveis (Authorization, Cookie, tokens, senhas) só vão para o localStorage com opt-in.
import { $, copyWithFeedback } from '../js/core/dom.js';
import { loadJSON, saveJSON } from '../js/core/storage.js';
import { showToast, toastUndo } from '../js/core/toast.js';
import { syntaxHighlight } from '../js/shared/json.js';
import { kvEditor } from '../js/shared/kv-editor.js';
import { parseCurl, toCurl, looksLikeCurl } from '../js/shared/curl.js';
import { isSensitiveName, splitUrl, joinUrl, applyVars, historyEntry, sameRequest, formatBytes, HISTORY_MAX } from '../js/shared/request.js';

const HISTORY_KEY  = 'api_history';
const ENVS_KEY     = 'api_envs';
const SETTINGS_KEY = 'api_settings';
const METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS'];
const NO_BODY = ['GET', 'HEAD'];
const BODY_TYPES = { json: 'application/json', text: 'text/plain', form: 'application/x-www-form-urlencoded' };

// O navegador descarta estes headers sem avisar (fetch spec: forbidden request headers)
const FORBIDDEN = /^(accept-charset|accept-encoding|access-control-request-(headers|method)|connection|content-length|cookie2?|date|dnt|expect|host|keep-alive|origin|referer|te|trailer|transfer-encoding|upgrade|via|proxy-.*|sec-.*)$/i;
const HEADER_NAME = /^[!#$%&'*+.^_`|~0-9A-Za-z-]+$/;

const template = `
    <!-- Método + URL + Enviar/Cancelar -->
    <div class="input-group">
        <select id="api-method" class="form-select form-select-sm api-method" aria-label="Método HTTP">
            ${METHODS.map(m => `<option>${m}</option>`).join('')}
        </select>
        <input type="text" id="api-url" class="form-control form-control-sm font-monospace" spellcheck="false" autocomplete="off"
            placeholder="https://api.exemplo.com/endpoint ou cole um comando curl" aria-label="URL da requisição" data-enter="run">
        <button type="button" class="btn btn-accent btn-sm api-run" id="api-run-btn" data-action="run" title="Enviar (Enter)" aria-label="Enviar requisição">
            <i class="bi bi-send-fill" aria-hidden="true"></i><span class="d-none d-sm-inline ms-1">Enviar</span>
        </button>
    </div>

    <!-- Ambiente, cURL e opções -->
    <div class="api-toolbar">
        <label class="visually-hidden" for="api-env">Ambiente</label>
        <select id="api-env" class="form-select form-select-sm api-env" title="Ambiente: valores das {{variáveis}}"></select>
        <button type="button" class="btn btn-sm btn-outline-secondary" data-action="toggle-curl" aria-expanded="false" aria-controls="api-curl-panel">
            <i class="bi bi-terminal" aria-hidden="true"></i> Importar cURL
        </button>
        <button type="button" class="btn btn-sm btn-outline-secondary" id="api-curl-copy" data-action="copy-curl">
            <i class="bi bi-clipboard" aria-hidden="true"></i> Copiar como cURL
        </button>
        <div class="api-options">
            <label class="api-timeout small text-body-secondary" title="Cancela a requisição depois deste tempo (0 = sem limite)">
                Timeout <input type="number" id="api-timeout" class="form-control form-control-sm" min="0" max="600" step="1" value="30"> s
            </label>
            <div class="form-check form-switch small mb-0" title="Sem esta opção, Authorization, Cookie, tokens, senhas e chaves não são gravados no histórico nem nos ambientes">
                <input class="form-check-input" type="checkbox" role="switch" id="api-keep-secrets">
                <label class="form-check-label text-body-secondary" for="api-keep-secrets">Salvar dados sensíveis</label>
            </div>
        </div>
    </div>

    <!-- Importar cURL -->
    <div id="api-curl-panel" class="api-curl-panel" hidden>
        <label class="form-label small fw-semibold mb-1" for="api-curl-input">Comando cURL (bash ou cmd do Windows, como no "Copy as cURL" do navegador)</label>
        <textarea id="api-curl-input" class="form-control form-control-sm font-monospace" rows="4" spellcheck="false"
            placeholder="curl 'https://api.exemplo.com/users' -H 'Accept: application/json'"></textarea>
        <div class="d-flex gap-2 mt-2 align-items-center flex-wrap">
            <button type="button" class="btn btn-sm btn-accent" data-action="import-curl"><i class="bi bi-box-arrow-in-down" aria-hidden="true"></i> Importar</button>
            <button type="button" class="btn btn-sm btn-outline-secondary" data-action="toggle-curl">Fechar</button>
            <span id="api-curl-error" class="small text-danger" data-announce="always"></span>
        </div>
    </div>

    <!-- Requisição -->
    <div class="api-section">
        <ul class="nav nav-tabs api-tabs" role="tablist" aria-label="Partes da requisição">
            <li class="nav-item" role="presentation"><button class="nav-link active" id="api-tab-params" data-bs-toggle="tab" data-bs-target="#api-pane-params" type="button" role="tab" aria-controls="api-pane-params" aria-selected="true">Params <span class="api-count" data-count="params"></span></button></li>
            <li class="nav-item" role="presentation"><button class="nav-link" id="api-tab-headers" data-bs-toggle="tab" data-bs-target="#api-pane-headers" type="button" role="tab" aria-controls="api-pane-headers" aria-selected="false">Headers <span class="api-count" data-count="headers"></span></button></li>
            <li class="nav-item" role="presentation"><button class="nav-link" id="api-tab-body" data-bs-toggle="tab" data-bs-target="#api-pane-body" type="button" role="tab" aria-controls="api-pane-body" aria-selected="false">Body <span class="api-count" data-count="body"></span></button></li>
            <li class="nav-item" role="presentation"><button class="nav-link" id="api-tab-envs" data-bs-toggle="tab" data-bs-target="#api-pane-envs" type="button" role="tab" aria-controls="api-pane-envs" aria-selected="false">Ambientes</button></li>
            <li class="nav-item" role="presentation"><button class="nav-link" id="api-tab-history" data-bs-toggle="tab" data-bs-target="#api-pane-history" type="button" role="tab" aria-controls="api-pane-history" aria-selected="false">Histórico <span class="api-count" data-count="history"></span></button></li>
        </ul>
        <div class="tab-content api-panes">
            <div class="tab-pane show active" id="api-pane-params" role="tabpanel" aria-labelledby="api-tab-params" tabindex="0">
                <div id="api-params"></div>
                <p class="api-hint">Sincronizado com a URL. Desligue uma linha para tirá-la da URL sem apagar.</p>
            </div>
            <div class="tab-pane" id="api-pane-headers" role="tabpanel" aria-labelledby="api-tab-headers" tabindex="0">
                <div id="api-headers"></div>
                <p class="api-hint">O Content-Type sai do tipo do body, a não ser que você defina um aqui.</p>
            </div>
            <div class="tab-pane" id="api-pane-body" role="tabpanel" aria-labelledby="api-tab-body" tabindex="0">
                <div class="d-flex gap-2 align-items-center mb-2 flex-wrap">
                    <label class="small text-body-secondary" for="api-body-type">Tipo</label>
                    <select id="api-body-type" class="form-select form-select-sm w-auto">
                        <option value="json">JSON</option>
                        <option value="text">Texto</option>
                        <option value="form">Form URL-encoded</option>
                    </select>
                    <button type="button" class="btn btn-sm btn-outline-secondary" data-action="format-body" id="api-format-body"><i class="bi bi-braces" aria-hidden="true"></i> Formatar</button>
                    <span id="api-body-note" class="small text-body-secondary"></span>
                </div>
                <textarea id="api-body" class="form-control form-control-sm font-monospace" rows="6" spellcheck="false" aria-label="Body da requisição"
                    placeholder='{"chave": "valor"}'></textarea>
            </div>
            <div class="tab-pane" id="api-pane-envs" role="tabpanel" aria-labelledby="api-tab-envs" tabindex="0">
                <div id="api-env-empty">
                    <p class="api-hint mt-0">Ambientes guardam valores para usar como <code>{{nome}}</code> na URL, params, headers e body. Ex.: <code>{{baseUrl}}/users</code> com <code>baseUrl</code> diferente em dev, hml e prod.</p>
                </div>
                <div id="api-env-editor" hidden>
                    <div class="d-flex gap-2 align-items-center mb-2 flex-wrap">
                        <label class="small text-body-secondary" for="api-env-name">Nome</label>
                        <input type="text" id="api-env-name" class="form-control form-control-sm w-auto" maxlength="40" autocomplete="off">
                        <button type="button" class="btn btn-sm btn-outline-danger" data-action="delete-env"><i class="bi bi-trash3" aria-hidden="true"></i> Excluir</button>
                    </div>
                    <div id="api-env-vars"></div>
                    <p class="api-hint" id="api-env-secret-note"></p>
                </div>
                <button type="button" class="btn btn-sm btn-outline-secondary" data-action="new-env"><i class="bi bi-plus-lg" aria-hidden="true"></i> Novo ambiente</button>
            </div>
            <div class="tab-pane" id="api-pane-history" role="tabpanel" aria-labelledby="api-tab-history" tabindex="0">
                <ol id="api-history" class="api-history list-unstyled mb-2" aria-label="Requisições recentes"></ol>
                <div class="d-flex gap-2 align-items-center flex-wrap">
                    <button type="button" class="btn btn-sm btn-outline-secondary" data-action="clear-history" id="api-clear-history"><i class="bi bi-trash3" aria-hidden="true"></i> Limpar histórico</button>
                    <span class="api-hint m-0" id="api-history-note"></span>
                </div>
            </div>
        </div>
    </div>

    <!-- Resposta -->
    <div class="api-section api-response">
        <div class="d-flex align-items-center gap-2 flex-wrap api-response-bar">
            <h2 class="api-response-title">Resposta</h2>
            <span id="api-status-badge" class="badge" data-announce hidden></span>
            <span id="api-time-badge" class="small text-body-secondary" hidden></span>
            <span id="api-size-badge" class="small text-body-secondary" hidden></span>
            <ul class="nav nav-pills api-resp-tabs ms-auto" role="tablist" aria-label="Partes da resposta">
                <li class="nav-item" role="presentation"><button class="nav-link active" id="api-rtab-body" data-bs-toggle="tab" data-bs-target="#api-rpane-body" type="button" role="tab" aria-controls="api-rpane-body" aria-selected="true">Corpo</button></li>
                <li class="nav-item" role="presentation"><button class="nav-link" id="api-rtab-headers" data-bs-toggle="tab" data-bs-target="#api-rpane-headers" type="button" role="tab" aria-controls="api-rpane-headers" aria-selected="false">Headers <span class="api-count" data-count="resp-headers"></span></button></li>
            </ul>
            <button type="button" id="api-copy-btn" class="btn btn-sm btn-outline-secondary" data-action="copy" hidden>
                <i class="bi bi-clipboard" aria-hidden="true"></i> Copiar
            </button>
        </div>
        <p id="api-warning" class="small text-warning-emphasis mb-1" hidden></p>
        <div class="tab-content">
            <div class="tab-pane show active" id="api-rpane-body" role="tabpanel" aria-labelledby="api-rtab-body" tabindex="0">
                <div class="api-response-wrap mono-box">
                    <pre id="api-response" class="mb-0"><span class="text-body-secondary fst-italic">// resposta aparece aqui</span></pre>
                </div>
            </div>
            <div class="tab-pane" id="api-rpane-headers" role="tabpanel" aria-labelledby="api-rtab-headers" tabindex="0">
                <div class="api-response-wrap mono-box">
                    <dl id="api-resp-headers" class="api-resp-headers mb-0"></dl>
                </div>
                <p class="api-hint">Em chamadas a outro domínio, o navegador só mostra os headers que o servidor libera em <code>Access-Control-Expose-Headers</code>.</p>
            </div>
        </div>
    </div>`;

// ── ESTADO ────────────────────────────────────────────────────────
let params, headers, envVars;        // editores chave-valor
let envs = { active: -1, list: [] }; // em memória com tudo; o que vai ao disco depende do opt-in
let history = [];
let settings = { timeout: 30, keepSecrets: false };
let inflight = null;                 // { controller, reason }

const keepSecrets = () => settings.keepSecrets;
const activeEnv = () => envs.list[envs.active] || null;

// ── PERSISTÊNCIA ──────────────────────────────────────────────────
function saveEnvs() {
    const list = envs.list.map(env => ({
        name: env.name,
        vars: env.vars.map(([k, v, on]) => [k, keepSecrets() || !isSensitiveName(k) ? v : '', on]),
    }));
    saveJSON(ENVS_KEY, { active: envs.active, list });
}

function saveHistory() {
    // Ao desligar o opt-in, o que já estava salvo também perde os dados sensíveis
    saveJSON(HISTORY_KEY, keepSecrets() ? history : history.map(h => ({ ...h, ...historyEntry(h, false) })));
}

const saveSettings = () => saveJSON(SETTINGS_KEY, settings);

// ── REQUISIÇÃO ATUAL ──────────────────────────────────────────────
function currentRequest() {
    const method = $('api-method').value;
    return {
        method,
        url: $('api-url').value.trim(),
        headers: headers.pairs(),
        body: NO_BODY.includes(method) ? '' : $('api-body').value,
        bodyType: $('api-body-type').value,
    };
}

function setMethod(method) {
    const sel = $('api-method');
    if (![...sel.options].some(o => o.value === method)) sel.add(new Option(method));
    sel.value = method;
    sel.dispatchEvent(new Event('change'));
}

function guessBodyType(hdrs, body) {
    const ct = hdrs.find(([k]) => /^content-type$/i.test(k))?.[1] || '';
    if (/json/i.test(ct)) return 'json';
    if (/x-www-form-urlencoded/i.test(ct)) return 'form';
    if (ct) return 'text';
    try { JSON.parse(body); return 'json'; } catch { return 'text'; }
}

function loadRequest({ method, url, headers: hdrs = [], body = '', bodyType }) {
    setMethod(method);
    $('api-url').value = url;
    syncParamsFromUrl([]);
    headers.set(hdrs.map(([k, v]) => [k, v, true]));
    $('api-body').value = body;
    $('api-body-type').value = bodyType || guessBodyType(hdrs, body);
    updateCounts();
}

const isEmptyRequest = r => !r.url && !r.headers.length && !r.body;

// Troca a requisição em edição, com Desfazer se havia outra
function replaceRequest(next, message) {
    const prev = currentRequest();
    loadRequest(next);
    if (!isEmptyRequest(prev) && !sameRequest(prev, currentRequest())) {
        toastUndo(message, () => loadRequest(prev));
    }
}

// ── PARAMS ⇄ URL ──────────────────────────────────────────────────
function syncParamsFromUrl(keepDisabled = params.rows().filter(([, , on]) => !on)) {
    const { params: fromUrl } = splitUrl($('api-url').value);
    params.set([...fromUrl.map(([k, v]) => [k, v, true]), ...keepDisabled]);
}

function syncUrlFromParams() {
    const { base, hash } = splitUrl($('api-url').value);
    $('api-url').value = joinUrl(base, params.pairs(), hash);
}

// ── CONTADORES DAS ABAS ───────────────────────────────────────────
function setCount(name, text) {
    const el = document.querySelector(`#mod-api [data-count="${name}"]`);
    if (el) el.textContent = text ? String(text) : '';
}

function updateCounts() {
    setCount('params', params.count());
    setCount('headers', headers.count());
    const method = $('api-method').value;
    setCount('body', !NO_BODY.includes(method) && $('api-body').value.trim() ? '•' : '');
    setCount('history', history.length);
    $('api-body-note').textContent = NO_BODY.includes(method) ? `${method} não envia body: o conteúdo abaixo é ignorado.` : '';
}

// ── VARIÁVEIS ─────────────────────────────────────────────────────
function envValues() {
    const env = activeEnv();
    const vars = {};
    // Variável vazia conta como ausente: valor sensível não salvo volta vazio ao recarregar
    env?.vars.forEach(([k, v, on]) => { if (on && k.trim() && v !== '') vars[k.trim()] = v; });
    return vars;
}

// Requisição com as {{variáveis}} trocadas e o Content-Type do body
function resolve(req) {
    const vars = envValues();
    const missing = new Set();
    const out = {
        method: req.method,
        url: applyVars(req.url, vars, missing),
        headers: req.headers.map(([k, v]) => [applyVars(k, vars, missing), applyVars(v, vars, missing)]),
        body: applyVars(req.body, vars, missing),
    };
    if (out.body && !out.headers.some(([k]) => /^content-type$/i.test(k))) {
        out.headers.push(['Content-Type', BODY_TYPES[req.bodyType] || BODY_TYPES.text]);
    }
    return { req: out, missing: [...missing] };
}

function missingMessage(missing) {
    const env = activeEnv();
    const names = missing.map(n => `{{${n}}}`).join(', ');
    if (!env) return `Variáveis sem valor: ${names}. Crie um ambiente na aba Ambientes.`;
    const secretHint = missing.some(isSensitiveName) && !keepSecrets() ? ' Valores sensíveis não ficam salvos: preencha de novo ou ative "Salvar dados sensíveis".' : '';
    return `Variáveis sem valor no ambiente "${env.name}": ${names}.${secretHint}`;
}

// ── RESPOSTA ──────────────────────────────────────────────────────
function resetResponse() {
    ['api-status-badge', 'api-time-badge', 'api-size-badge', 'api-copy-btn', 'api-warning'].forEach(id => { $(id).hidden = true; });
    $('api-resp-headers').replaceChildren();
    setCount('resp-headers', '');
}

function showError(message) {
    resetResponse();
    const pre = $('api-response');
    pre.innerHTML = '<span class="text-danger"></span>';
    pre.firstChild.textContent = message;
}

function showWarning(text) {
    const el = $('api-warning');
    el.textContent = text;
    el.hidden = !text;
}

function renderResponse(res, text, bytes, ms) {
    const badge = $('api-status-badge');
    badge.textContent = `${res.status} ${res.statusText}`.trim();
    badge.className = `badge ${res.ok ? 'text-bg-success' : res.status >= 500 ? 'text-bg-danger' : 'text-bg-warning'}`;
    badge.hidden = false;
    $('api-time-badge').textContent = `${ms} ms`;
    $('api-size-badge').textContent = formatBytes(bytes);
    $('api-time-badge').hidden = $('api-size-badge').hidden = false;

    const pre = $('api-response');
    if (!text) pre.innerHTML = '<span class="text-body-secondary fst-italic">// resposta sem corpo</span>';
    else {
        try { pre.innerHTML = syntaxHighlight(JSON.stringify(JSON.parse(text), null, 2)); }
        catch { pre.textContent = text; }   // não é JSON: mostra como veio
    }
    $('api-copy-btn').hidden = !text;

    const dl = $('api-resp-headers');
    const list = [...res.headers].sort(([a], [b]) => a.localeCompare(b));
    dl.replaceChildren(...list.flatMap(([k, v]) => {
        const dt = document.createElement('dt'); dt.textContent = k;
        const dd = document.createElement('dd'); dd.textContent = v;
        return [dt, dd];
    }));
    setCount('resp-headers', list.length);
}

// ── ENVIAR / CANCELAR ─────────────────────────────────────────────
function setRunning(running) {
    const btn = $('api-run-btn');
    btn.classList.toggle('btn-accent', !running);
    btn.classList.toggle('btn-danger', running);
    btn.innerHTML = running
        ? '<span class="spinner-border spinner-border-sm" aria-hidden="true"></span><span class="d-none d-sm-inline ms-1">Cancelar</span>'
        : '<i class="bi bi-send-fill" aria-hidden="true"></i><span class="d-none d-sm-inline ms-1">Enviar</span>';
    btn.title = running ? 'Cancelar requisição (Esc)' : 'Enviar (Enter)';
    btn.setAttribute('aria-label', running ? 'Cancelar requisição' : 'Enviar requisição');
}

function abort(reason = 'user') {
    if (!inflight) return;
    inflight.reason = reason;
    inflight.controller.abort();
}

function remember(raw, status, ms) {
    const entry = { ...historyEntry(raw, true), bodyType: raw.bodyType, status, ms, at: Date.now() };
    history = [entry, ...history.filter(h => !sameRequest(h, entry))].slice(0, HISTORY_MAX);
    saveHistory();
    renderHistory();
}

async function runApiRequest(el, event) {
    if (inflight) {
        // Enter na URL durante o envio não cancela por acidente: só o botão, Ctrl+Enter ou Esc
        if (event?.type !== 'keydown') abort('user');
        return;
    }

    const raw = currentRequest();
    if (!raw.url) { $('api-url').focus(); return; }

    const { req, missing } = resolve(raw);
    if (missing.length) { showError(missingMessage(missing)); return; }
    if (!/^https?:\/\//i.test(req.url)) { showError(`URL inválida: "${req.url}". Inclua o protocolo, ex.: https://api.exemplo.com`); return; }
    try { new URL(req.url); } catch { showError(`URL inválida: "${req.url}".`); return; }
    const badName = req.headers.find(([k]) => !HEADER_NAME.test(k));
    if (badName) { showError(`Nome de header inválido: "${badName[0]}". Use só letras, números e - _ .`); return; }
    if (raw.bodyType === 'json' && req.body.trim()) {
        try { JSON.parse(req.body); } catch (e) { showError(`O body não é um JSON válido: ${e.message}\nTroque o tipo para Texto se for intencional.`); return; }
    }

    const ignored = req.headers.filter(([k]) => FORBIDDEN.test(k)).map(([k]) => k);
    const controller = new AbortController();
    inflight = { controller, reason: '' };
    const seconds = Number(settings.timeout) || 0;
    const timer = seconds > 0 ? setTimeout(() => abort('timeout'), seconds * 1000) : 0;

    setRunning(true);
    resetResponse();
    $('api-response').innerHTML = '<span class="text-body-secondary fst-italic">// aguardando resposta…</span>';

    const t0 = performance.now();
    try {
        const res = await fetch(req.url, {
            method: req.method,
            headers: req.headers.filter(([k]) => !FORBIDDEN.test(k)),
            body: req.body || undefined,
            signal: controller.signal,
        });
        const buf = await res.arrayBuffer();
        const ms = Math.round(performance.now() - t0);
        renderResponse(res, new TextDecoder().decode(buf), buf.byteLength, ms);
        showWarning(ignored.length ? `O navegador não permite enviar: ${ignored.join(', ')}. Esses headers foram ignorados.` : '');
        remember(raw, res.status, ms);
    } catch (err) {
        if (inflight?.reason === 'user') showError('Requisição cancelada.');
        else if (inflight?.reason === 'timeout') showError(`Sem resposta em ${seconds} s: requisição cancelada. Aumente o timeout se a API for lenta (0 = sem limite).`);
        else {
            showError(`Erro de rede: ${err.message}\n\n` +
                'A requisição sai direto do navegador. Causas comuns:\n' +
                '• o servidor não envia os headers de CORS para esta origem;\n' +
                '• URL http:// chamada a partir de uma página https:// (conteúdo misto);\n' +
                '• servidor fora do ar, DNS ou certificado inválido.');
            remember(raw, 0, Math.round(performance.now() - t0));
        }
    } finally {
        clearTimeout(timer);
        inflight = null;
        setRunning(false);
    }
}

// ── cURL ──────────────────────────────────────────────────────────
function toggleCurl(force) {
    const panel = $('api-curl-panel');
    const open = typeof force === 'boolean' ? force : panel.hidden;
    panel.hidden = !open;
    document.querySelectorAll('#mod-api [data-action="toggle-curl"][aria-expanded]').forEach(b => b.setAttribute('aria-expanded', String(open)));
    if (open) $('api-curl-input').focus();
    else $('api-curl-error').textContent = '';
}

function importCurl(text) {
    let parsed;
    try { parsed = parseCurl(text); }
    catch (e) { return { error: `Não foi possível ler o cURL: ${e.message}.` }; }
    replaceRequest(parsed, 'A requisição anterior foi substituída pelo cURL.');
    const host = (() => { try { return new URL(parsed.url).host; } catch { return parsed.url; } })();
    const notes = parsed.warnings.length ? ` Atenção: ${parsed.warnings.join('; ')}.` : '';
    showToast(`cURL importado: ${parsed.method} ${host}.${notes}`, { type: parsed.warnings.length ? 'warning' : 'success', icon: 'bi-terminal', delay: parsed.warnings.length ? 10000 : 4000 });
    return { ok: true };
}

function importCurlAction() {
    const input = $('api-curl-input');
    const result = importCurl(input.value);
    if (result.error) { $('api-curl-error').textContent = result.error; return; }
    input.value = '';
    toggleCurl(false);
    $('api-url').focus();
}

function copyCurl(btn) {
    const raw = currentRequest();
    if (!raw.url) { showToast('Preencha a URL antes de copiar o cURL.', { type: 'warning' }); return; }
    const { req, missing } = resolve(raw);
    copyWithFeedback(btn, toCurl(req));
    if (missing.length) showToast(`Copiado com variáveis sem valor: ${missing.map(n => `{{${n}}}`).join(', ')}.`, { type: 'warning' });
}

// ── AMBIENTES ─────────────────────────────────────────────────────
function renderEnvSelect() {
    const sel = $('api-env');
    sel.replaceChildren(new Option('Sem ambiente', '-1'), ...envs.list.map((env, i) => new Option(`Ambiente: ${env.name}`, String(i))));
    sel.value = String(envs.active);
}

function renderEnvEditor() {
    const env = activeEnv();
    $('api-env-editor').hidden = !env;
    $('api-env-empty').hidden = !!env;
    if (!env) return;
    $('api-env-name').value = env.name;
    envVars.set(env.vars);
    $('api-env-secret-note').textContent = keepSecrets()
        ? 'Todos os valores ficam salvos neste navegador, inclusive tokens e senhas.'
        : 'Valores de nomes sensíveis (token, senha, chave, auth…) ficam só nesta aba: somem ao recarregar. Para guardá-los, ative "Salvar dados sensíveis".';
}

function selectEnv(index) {
    envs.active = index;
    saveEnvs();
    renderEnvSelect();
    renderEnvEditor();
}

function newEnv() {
    const used = new Set(envs.list.map(e => e.name));
    const name = ['dev', 'hml', 'prod'].find(n => !used.has(n)) || `ambiente ${envs.list.length + 1}`;
    const base = activeEnv();
    // Começa com os mesmos nomes do ambiente atual (só os valores mudam entre ambientes)
    envs.list.push({ name, vars: base ? base.vars.map(([k, , on]) => [k, '', on]) : [['baseUrl', '', true], ['token', '', true]] });
    selectEnv(envs.list.length - 1);
    $('api-tab-envs').click();
    $('api-env-name').select();
}

function deleteEnv() {
    const index = envs.active;
    const removed = envs.list[index];
    if (!removed) return;
    envs.list.splice(index, 1);
    selectEnv(envs.list.length ? Math.min(index, envs.list.length - 1) : -1);
    toastUndo(`Ambiente "${removed.name}" excluído.`, () => {
        envs.list.splice(index, 0, removed);
        selectEnv(index);
    });
}

// ── HISTÓRICO ─────────────────────────────────────────────────────
const timeFmt = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

function renderHistory() {
    const ol = $('api-history');
    ol.replaceChildren(...history.map((h, i) => {
        const li = document.createElement('li');
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'api-history-item';
        btn.dataset.index = i;
        const status = h.status ? String(h.status) : 'erro';
        const tone = !h.status ? 'danger' : h.status < 300 ? 'success' : h.status >= 500 ? 'danger' : 'warning';
        btn.innerHTML = `<span class="api-history-method"></span><span class="api-history-url"></span>
            <span class="badge text-bg-${tone}"></span><span class="api-history-when"></span>`;
        btn.querySelector('.api-history-method').textContent = h.method;
        btn.querySelector('.api-history-url').textContent = h.url;
        btn.querySelector('.badge').textContent = status;
        btn.querySelector('.api-history-when').textContent = timeFmt.format(h.at);
        const extra = h.dropped?.length && !keepSecrets() ? ` · sem ${h.dropped.join(', ')}` : '';
        btn.title = `Carregar ${h.method} ${h.url}${extra}`;
        li.append(btn);
        return li;
    }));
    if (!history.length) {
        const li = document.createElement('li');
        li.className = 'api-hint m-0';
        li.textContent = 'Nenhuma requisição ainda.';
        ol.append(li);
    }
    $('api-clear-history').hidden = !history.length;
    $('api-history-note').textContent = keepSecrets()
        ? `Guarda as últimas ${HISTORY_MAX}, com todos os headers.`
        : `Guarda as últimas ${HISTORY_MAX}, sem Authorization, Cookie, tokens e senhas.`;
    updateCounts();
}

function clearHistory() {
    const prev = history;
    history = [];
    saveHistory();
    renderHistory();
    toastUndo('Histórico apagado.', () => { history = prev; saveHistory(); renderHistory(); });
}

const copyApiResponse = btn => copyWithFeedback(btn, $('api-response').textContent);

function formatBody() {
    const ta = $('api-body');
    try { ta.value = JSON.stringify(JSON.parse(ta.value), null, 2); }
    catch (e) { showToast(`O body não é um JSON válido: ${e.message}`, { type: 'warning' }); }
}

export default {
    id: 'api',
    name: 'API Tester',
    icon: 'bi-send-fill',
    category: 'rede',
    keywords: 'http rest request curl fetch postman ambiente variaveis historico',
    info: 'As requisições saem direto do seu navegador: a API precisa permitir CORS para esta origem. Nada é enviado a servidores intermediários.',
    storageKeys: [HISTORY_KEY, ENVS_KEY, SETTINGS_KEY],
    template,
    ephemeral: 'A requisição em edição não é salva. Histórico e ambientes ficam neste navegador, sem Authorization, Cookie, tokens e senhas, a não ser que você ative "Salvar dados sensíveis".',
    shortcuts: { run: '#api-run-btn', copy: '#api-copy-btn' },
    actions: {
        run: runApiRequest,
        copy: copyApiResponse,
        'toggle-curl': () => toggleCurl(),
        'import-curl': importCurlAction,
        'copy-curl': copyCurl,
        'format-body': formatBody,
        'new-env': newEnv,
        'delete-env': deleteEnv,
        'clear-history': clearHistory,
    },
    init() {
        // Versões anteriores guardavam a última URL (podia conter token na query)
        localStorage.removeItem('api_last_url');

        settings = { ...settings, ...loadJSON(SETTINGS_KEY, {}) };
        const savedEnvs = loadJSON(ENVS_KEY, null);
        if (savedEnvs && Array.isArray(savedEnvs.list)) envs = { active: savedEnvs.active ?? -1, list: savedEnvs.list };
        if (!activeEnv()) envs.active = -1;
        history = loadJSON(HISTORY_KEY, []);
        if (!Array.isArray(history)) history = [];

        params  = kvEditor($('api-params'),  { noun: 'parâmetro', keyPlaceholder: 'parâmetro', valuePlaceholder: 'valor', secret: isSensitiveName,
            onChange: () => { syncUrlFromParams(); updateCounts(); } });
        headers = kvEditor($('api-headers'), { noun: 'header', keyPlaceholder: 'Header', valuePlaceholder: 'valor', secret: isSensitiveName, onChange: updateCounts });
        envVars = kvEditor($('api-env-vars'), { noun: 'variável', keyPlaceholder: 'variável', valuePlaceholder: 'valor', secret: isSensitiveName,
            onChange: () => { const env = activeEnv(); if (env) { env.vars = envVars.rows(); saveEnvs(); } } });

        const url = $('api-url');
        url.addEventListener('input', () => { syncParamsFromUrl(); updateCounts(); });
        // Colar um comando curl na URL importa direto (como no Postman)
        url.addEventListener('paste', e => {
            const text = e.clipboardData?.getData('text') || '';
            if (!looksLikeCurl(text)) return;
            e.preventDefault();
            const result = importCurl(text);
            if (result.error) showToast(result.error, { type: 'danger' });
        });
        url.addEventListener('keydown', e => { if (e.key === 'Escape' && inflight) { e.preventDefault(); abort('user'); } });

        $('api-method').addEventListener('change', updateCounts);
        $('api-body').addEventListener('input', updateCounts);
        $('api-body-type').addEventListener('change', () => { $('api-format-body').hidden = $('api-body-type').value !== 'json'; });

        $('api-env').addEventListener('change', e => selectEnv(Number(e.target.value)));
        $('api-env-name').addEventListener('input', e => {
            const env = activeEnv();
            if (!env) return;
            env.name = e.target.value.trim() || 'sem nome';
            saveEnvs();
            const opt = $('api-env').selectedOptions[0];
            if (opt) opt.textContent = `Ambiente: ${env.name}`;
        });

        const timeout = $('api-timeout');
        timeout.value = settings.timeout;
        timeout.addEventListener('change', () => {
            const n = Math.min(600, Math.max(0, Math.round(Number(timeout.value) || 0)));
            timeout.value = n;
            settings.timeout = n;
            saveSettings();
        });

        const secrets = $('api-keep-secrets');
        secrets.checked = settings.keepSecrets;
        secrets.addEventListener('change', () => {
            settings.keepSecrets = secrets.checked;
            saveSettings();
            // Desligar apaga do disco o que já estava salvo; ligar passa a salvar o que está em memória
            saveEnvs();
            saveHistory();
            renderEnvEditor();
            renderHistory();
            showToast(secrets.checked
                ? 'Tokens, senhas e headers de autenticação passam a ser salvos neste navegador.'
                : 'Dados sensíveis removidos do histórico e dos ambientes salvos.', { type: 'info', icon: secrets.checked ? 'bi-unlock' : 'bi-lock' });
        });

        $('api-history').addEventListener('click', e => {
            const btn = e.target.closest('.api-history-item');
            if (!btn) return;
            const h = history[Number(btn.dataset.index)];
            if (!h) return;
            replaceRequest(h, 'A requisição em edição foi substituída pela do histórico.');
            if (h.dropped?.length && !keepSecrets()) {
                showToast(`Carregado sem ${h.dropped.join(', ')} (dados sensíveis não são salvos).`, { type: 'info', icon: 'bi-lock' });
            }
            url.focus();
        });

        renderEnvSelect();
        renderEnvEditor();
        renderHistory();
        updateCounts();
    },
};
