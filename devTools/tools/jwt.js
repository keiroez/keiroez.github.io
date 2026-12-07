import { $, copyWithFeedback } from '../js/core/dom.js';
import { syntaxHighlight } from '../js/shared/json.js';
import { formatDuration } from '../js/shared/time.js';
import { b64UrlDecode } from '../js/shared/encoding.js';

const template = `
    <textarea id="jwt-input" class="form-control form-control-sm editor" rows="4" spellcheck="false" aria-label="Token JWT"
        placeholder="Cole o token JWT aqui (eyJhbGciOi...)"></textarea>

    <div class="d-flex gap-2 align-items-center flex-wrap">
        <button type="button" data-action="clear" class="btn btn-sm btn-outline-secondary">
            <i class="bi bi-x-lg me-1" aria-hidden="true"></i>Limpar
        </button>
        <span id="jwt-alg-badge" data-announce class="badge bg-secondary" style="display:none!important"></span>
        <span id="jwt-exp-badge" data-announce class="badge bg-secondary" style="display:none!important"></span>
        <button type="button" id="jwt-copy-btn" class="btn btn-sm btn-outline-secondary ms-auto" data-action="copy" style="display:none!important">
            <i class="bi bi-clipboard" aria-hidden="true"></i> Copiar payload
        </button>
    </div>

    <div id="jwt-error" data-announce="always" class="alert alert-danger py-1 px-2 mb-0 small d-none"></div>

    <div id="jwt-result" class="d-none d-flex flex-column gap-2">
        <div class="row g-2">
            <div class="col-lg-4">
                <div class="jwt-label text-body-secondary mb-1">Header</div>
                <div class="jwt-box mono-box"><pre id="jwt-header" class="jwt-pre"></pre></div>
            </div>
            <div class="col-lg-8">
                <div class="jwt-label text-body-secondary mb-1">Payload</div>
                <div class="jwt-box mono-box"><pre id="jwt-payload" class="jwt-pre"></pre></div>
            </div>
        </div>
        <div id="jwt-claims-wrap" class="d-none">
            <div class="jwt-label text-body-secondary mb-1">Claims interpretadas</div>
            <table class="jwt-claim-table"><tbody id="jwt-claims"></tbody></table>
        </div>
        <div>
            <div class="jwt-label text-body-secondary mb-1">Assinatura</div>
            <div class="jwt-box mono-box"><span id="jwt-signature" class="font-monospace jwt-sig text-muted"></span></div>
        </div>
    </div>
`;

const JWT_CLAIM_LABELS = {
    iss: 'Emissor (iss)', sub: 'Sujeito (sub)', aud: 'Audiência (aud)',
    jti: 'ID do token (jti)', azp: 'Cliente autorizado (azp)', scope: 'Escopo (scope)',
};
const JWT_TIME_CLAIMS = {
    exp: 'Expira em (exp)', iat: 'Emitido em (iat)', nbf: 'Válido a partir de (nbf)', auth_time: 'Autenticado em (auth_time)',
};

function decodeJwt() {
    const raw      = $('jwt-input').value.trim();
    const errorEl  = $('jwt-error');
    const resultEl = $('jwt-result');
    const algBadge = $('jwt-alg-badge');
    const expBadge = $('jwt-exp-badge');
    const copyBtn  = $('jwt-copy-btn');

    errorEl.classList.add('d-none');
    resultEl.classList.add('d-none');
    algBadge.style.display = 'none';
    expBadge.style.display = 'none';
    copyBtn.style.display  = 'none';

    if (!raw) return;

    // Tolera prefixo "Bearer " colado junto do header Authorization
    const token = raw.replace(/^Bearer\s+/i, '').trim();
    const parts = token.split('.');

    const fail = msg => {
        errorEl.textContent = msg;
        errorEl.classList.remove('d-none');
    };

    if (parts.length !== 3) {
        return fail(`Token malformado: esperado 3 segmentos separados por ponto, encontrado ${parts.length}.`);
    }

    let header, payload;
    try {
        header = JSON.parse(b64UrlDecode(parts[0]));
    } catch {
        return fail('Header inválido — não foi possível decodificar o 1º segmento como JSON.');
    }
    try {
        payload = JSON.parse(b64UrlDecode(parts[1]));
    } catch {
        return fail('Payload inválido — não foi possível decodificar o 2º segmento como JSON.');
    }

    $('jwt-header').innerHTML  = syntaxHighlight(JSON.stringify(header, null, 2));
    $('jwt-payload').innerHTML = syntaxHighlight(JSON.stringify(payload, null, 2));
    $('jwt-signature').textContent = parts[2] || '(vazia)';

    algBadge.textContent = `alg: ${header.alg || '?'}`;
    algBadge.className = `badge ${header.alg === 'none' ? 'bg-danger' : 'bg-dark'}`;
    algBadge.style.removeProperty('display');

    if (typeof payload.exp === 'number') {
        const diff = payload.exp * 1000 - Date.now();
        if (diff <= 0) {
            expBadge.textContent = `Expirado há ${formatDuration(diff)}`;
            expBadge.className = 'badge bg-danger';
        } else {
            expBadge.textContent = `Expira em ${formatDuration(diff)}`;
            expBadge.className = diff < 5 * 60 * 1000 ? 'badge bg-warning text-dark' : 'badge bg-success';
        }
    } else {
        expBadge.textContent = 'Sem exp';
        expBadge.className = 'badge bg-secondary';
    }
    expBadge.style.removeProperty('display');

    renderJwtClaims(payload);

    copyBtn.style.removeProperty('display');
    resultEl.classList.remove('d-none');
}

function renderJwtClaims(payload) {
    const tbody = $('jwt-claims');
    const wrap  = $('jwt-claims-wrap');
    tbody.innerHTML = '';

    const addRow = (label, value) => {
        const tr = document.createElement('tr');
        const tdLabel = document.createElement('td');
        tdLabel.textContent = label;
        const tdValue = document.createElement('td');
        tdValue.textContent = value;
        tdValue.className = 'text-break';
        tr.appendChild(tdLabel); tr.appendChild(tdValue);
        tbody.appendChild(tr);
    };

    Object.entries(JWT_TIME_CLAIMS).forEach(([key, label]) => {
        if (typeof payload[key] !== 'number') return;
        const date = new Date(payload[key] * 1000);
        const diff = date.getTime() - Date.now();
        const rel  = diff >= 0 ? `daqui a ${formatDuration(diff)}` : `há ${formatDuration(diff)}`;
        addRow(label, `${date.toLocaleString('pt-BR')} (${rel})`);
    });

    Object.entries(JWT_CLAIM_LABELS).forEach(([key, label]) => {
        if (payload[key] === undefined) return;
        addRow(label, Array.isArray(payload[key]) ? payload[key].join(', ') : String(payload[key]));
    });

    wrap.classList.toggle('d-none', tbody.children.length === 0);
}

function clearJwt() {
    $('jwt-input').value = '';
    decodeJwt();
}

const copyJwtPayload = btn => copyWithFeedback(btn, $('jwt-payload').textContent);

export default {
    id: 'jwt',
    name: 'Decodificador JWT',
    icon: 'bi-shield-lock-fill',
    category: 'decodificar',
    keywords: 'token bearer auth',
    info: 'A assinatura não é verificada (exige a chave do servidor). Decodificação 100% local: o token não sai do navegador nem é salvo.',
    template,
    ephemeral: 'Tokens não são salvos: o conteúdo some ao recarregar a página.',
    shortcuts: { copy: '#jwt-copy-btn', clear: '[data-action="clear"]' },
    actions: { clear: clearJwt, copy: copyJwtPayload },
    init() {
        $('jwt-input').addEventListener('input', decodeJwt);
    },
};
