import { $, copyWithFeedback } from '../js/core/dom.js';
import { showToast } from '../js/core/toast.js';
import {
    uuidV4, uuidV7Batch, ulidBatch, randomString, buildAlphabet, entropyBits, decodeId,
} from '../js/shared/uuid-core.js';

const template = `
    <div class="uuid-row">
        <div>
            <label class="form-label small fw-semibold mb-1" for="uuid-kind">Tipo</label>
            <select id="uuid-kind" class="form-select form-select-sm">
                <option value="v4">UUID v4 (aleatório)</option>
                <option value="v7">UUID v7 (ordenável por tempo)</option>
                <option value="ulid">ULID</option>
                <option value="str">String / senha aleatória</option>
            </select>
        </div>
        <div>
            <label class="form-label small fw-semibold mb-1" for="uuid-count">Quantidade</label>
            <input type="number" id="uuid-count" class="form-control form-control-sm" min="1" max="1000" value="5">
        </div>
        <div id="uuid-len-wrap" class="d-none">
            <label class="form-label small fw-semibold mb-1" for="uuid-length">Tamanho</label>
            <input type="number" id="uuid-length" class="form-control form-control-sm" min="1" max="256" value="20">
        </div>
    </div>

    <div id="uuid-id-opts" class="d-flex gap-3 flex-wrap">
        <div class="form-check form-switch">
            <input class="form-check-input" type="checkbox" id="uuid-upper">
            <label class="form-check-label small" for="uuid-upper">Maiúsculas</label>
        </div>
        <div class="form-check form-switch" id="uuid-nodash-wrap">
            <input class="form-check-input" type="checkbox" id="uuid-nodash">
            <label class="form-check-label small" for="uuid-nodash">Sem hífens</label>
        </div>
    </div>

    <fieldset id="uuid-str-opts" class="d-none">
        <legend class="form-label small fw-semibold mb-1">Conjuntos de caracteres</legend>
        <div class="d-flex gap-3 flex-wrap">
            <div class="form-check"><input class="form-check-input uuid-set" type="checkbox" id="uuid-set-lower" checked><label class="form-check-label small" for="uuid-set-lower">a-z</label></div>
            <div class="form-check"><input class="form-check-input uuid-set" type="checkbox" id="uuid-set-upper" checked><label class="form-check-label small" for="uuid-set-upper">A-Z</label></div>
            <div class="form-check"><input class="form-check-input uuid-set" type="checkbox" id="uuid-set-digits" checked><label class="form-check-label small" for="uuid-set-digits">0-9</label></div>
            <div class="form-check"><input class="form-check-input uuid-set" type="checkbox" id="uuid-set-symbols"><label class="form-check-label small" for="uuid-set-symbols">Símbolos</label></div>
            <div class="form-check"><input class="form-check-input uuid-set" type="checkbox" id="uuid-set-amb"><label class="form-check-label small" for="uuid-set-amb">Excluir ambíguos (0 O 1 l I)</label></div>
        </div>
        <div id="uuid-entropy" class="small text-muted mt-1" data-announce></div>
    </fieldset>

    <div class="d-flex gap-2 flex-wrap">
        <button type="button" data-action="generate" class="btn btn-sm btn-accent">
            <i class="bi bi-shuffle me-1" aria-hidden="true"></i>Gerar
        </button>
        <button type="button" data-action="copy-all" class="btn btn-sm btn-outline-secondary">
            <i class="bi bi-clipboard me-1" aria-hidden="true"></i>Copiar tudo
        </button>
    </div>

    <label class="visually-hidden" for="uuid-output">Resultado</label>
    <textarea id="uuid-output" class="form-control form-control-sm font-monospace uuid-output" rows="6" readonly spellcheck="false"></textarea>

    <hr class="my-1">

    <label class="form-label small fw-semibold mb-1" for="uuid-decode-input">
        <i class="bi bi-search me-1" aria-hidden="true"></i>Decodificar UUID / ULID
    </label>
    <input type="text" id="uuid-decode-input" class="form-control form-control-sm font-monospace uuid-decode"
        autocomplete="off" spellcheck="false" placeholder="Cole um UUID ou ULID...">
    <div id="uuid-decode-result" class="small uuid-decode" data-announce>&nbsp;</div>`;

const opts = () => ({
    lower: $('uuid-set-lower').checked, upper: $('uuid-set-upper').checked,
    digits: $('uuid-set-digits').checked, symbols: $('uuid-set-symbols').checked,
    noAmbiguous: $('uuid-set-amb').checked,
});

const clampInt = (el, min, max, fallback) => {
    const n = Math.trunc(Number(el.value));
    const v = Number.isFinite(n) && el.value !== '' ? Math.min(max, Math.max(min, n)) : fallback;
    el.value = v;
    return v;
};

function refreshForm() {
    const kind = $('uuid-kind').value;
    const isStr = kind === 'str';
    $('uuid-str-opts').classList.toggle('d-none', !isStr);
    $('uuid-len-wrap').classList.toggle('d-none', !isStr);
    $('uuid-id-opts').classList.toggle('d-none', isStr);
    $('uuid-nodash-wrap').classList.toggle('d-none', kind === 'ulid');
    if (isStr) {
        const size = buildAlphabet(opts()).length;
        const len = Math.max(1, Math.trunc(Number($('uuid-length').value)) || 0);
        $('uuid-entropy').textContent = size
            ? `Alfabeto de ${size} caracteres · ≈ ${Math.round(entropyBits(len, size))} bits de entropia`
            : 'Marque ao menos um conjunto de caracteres.';
    }
}

function generate() {
    const kind = $('uuid-kind').value;
    const count = clampInt($('uuid-count'), 1, 1000, 1);
    let list;
    if (kind === 'str') {
        const length = clampInt($('uuid-length'), 1, 256, 20);
        if (!buildAlphabet(opts()).length) {
            showToast('Marque ao menos um conjunto de caracteres.', { type: 'danger' });
            return;
        }
        list = Array.from({ length: count }, () => randomString(length, opts()));
    } else {
        if (kind === 'v4') list = Array.from({ length: count }, uuidV4);
        else if (kind === 'v7') list = uuidV7Batch(count);
        else list = ulidBatch(count);
        if (kind !== 'ulid' && $('uuid-nodash').checked) list = list.map(s => s.replace(/-/g, ''));
        if ($('uuid-upper').checked) list = list.map(s => s.toUpperCase());
    }
    $('uuid-output').value = list.join('\n');
}

const fmt = ms => {
    const d = new Date(ms);
    return `${d.toISOString()} (UTC) · ${d.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'medium' })} (local)`;
};

function decode() {
    const el = $('uuid-decode-result');
    const raw = $('uuid-decode-input').value;
    if (!raw.trim()) { el.innerHTML = '&nbsp;'; return; }
    const r = decodeId(raw);
    el.textContent = '';
    const line = (cls, text) => {
        const d = document.createElement('div');
        d.className = cls;
        d.textContent = text;
        el.appendChild(d);
    };
    if (!r) return line('text-danger', 'Não é um UUID (36/32 hex) nem um ULID (26 caracteres Crockford base32).');
    if (r.kind === 'ulid') {
        if (r.overflow) return line('text-danger', 'ULID inválido: o timestamp excede 48 bits.');
        line('uuid-ok', 'ULID válido');
        return line('uuid-mono', `Timestamp: ${fmt(r.ms)}`);
    }
    const ver = typeof r.version === 'number' ? `UUID versão ${r.version}` : `UUID ${r.version}`;
    line('uuid-ok', `${ver} · variante ${r.variant}`);
    if (r.ms !== undefined) line('uuid-mono', `Timestamp: ${fmt(r.ms)}`);
    else if (r.version === 1 || r.version === 6) line('text-muted', 'Contém timestamp, mas só v7 é decodificado aqui.');
}

export default {
    id: 'uuid',
    name: 'UUID / ULID',
    icon: 'bi-fingerprint',
    category: 'gerar',
    keywords: 'uuid guid ulid v4 v7 senha password random aleatorio string token',
    info: 'UUID v4/v7 (RFC 9562), ULID e strings aleatórias. Toda aleatoriedade vem de crypto.getRandomValues.',
    ephemeral: 'Os valores gerados (que podem ser senhas) nunca são salvos; as opções também não persistem.',
    template,
    shortcuts: { run: '[data-action="generate"]', copy: '[data-action="copy-all"]' },
    actions: {
        generate,
        'copy-all': (btn) => {
            const text = $('uuid-output').value;
            if (text) copyWithFeedback(btn, text);
        },
    },
    init() {
        ['uuid-kind', 'uuid-length'].forEach(id => $(id).addEventListener('input', refreshForm));
        document.querySelectorAll('#mod-uuid .uuid-set').forEach(c => c.addEventListener('change', refreshForm));
        // Opções atualizam a saída no change (ao confirmar o campo), sem regerar a cada tecla
        $('uuid-kind').addEventListener('change', () => { refreshForm(); generate(); });
        ['uuid-count', 'uuid-length', 'uuid-upper', 'uuid-nodash'].forEach(id => $(id).addEventListener('change', generate));
        document.querySelectorAll('#mod-uuid .uuid-set').forEach(c => c.addEventListener('change', generate));
        $('uuid-decode-input').addEventListener('input', decode);
        refreshForm();
        generate();
    },
};
