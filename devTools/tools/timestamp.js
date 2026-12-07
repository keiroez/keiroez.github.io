import { $, toDatetimeLocal } from '../js/core/dom.js';
import { announce } from '../js/core/announce.js';
import { relativeTime } from '../js/shared/time.js';

const template = `
    <div class="row g-3">
    <div class="col-md-6">
        <label class="form-label fw-semibold small mb-1 d-flex align-items-center gap-2" for="ts-epoch-input">
            Epoch / ISO → Data
            <span id="ts-epoch-unit" class="badge bg-secondary ts-unit d-none"></span>
        </label>
        <div class="input-group input-group-sm mb-2">
            <input type="text" id="ts-epoch-input" class="form-control font-monospace" autocomplete="off" spellcheck="false"
                placeholder="s, ms, µs, ns, ISO 8601 ou dd/mm/aaaa" data-enter="epochToDate">
            <button type="button" class="btn btn-accent" data-action="epochToDate">Converter</button>
        </div>
        <div class="ts-result mono-box" id="ts-epoch-result">—</div>
    </div>
    <div class="col-md-6">
        <label class="form-label fw-semibold small mb-1" for="ts-date-input">Data → Epoch</label>
        <div class="input-group input-group-sm mb-2">
            <input type="datetime-local" id="ts-date-input" class="form-control">
            <button type="button" class="btn btn-accent" data-action="dateToEpoch">Converter</button>
        </div>
        <div class="ts-result mono-box" id="ts-date-result">—</div>
    </div>
    </div>
    <button type="button" class="btn btn-sm btn-outline-secondary align-self-start" data-action="now">
        <i class="bi bi-lightning-fill me-1" aria-hidden="true"></i>Usar agora
    </button>`;

// Interpreta epoch (unidade inferida pela quantidade de dígitos), ISO 8601 ou dd/mm/aaaa.
// Retorna { ms, unit, subMs } — subMs são os dígitos abaixo do milissegundo (µs/ns), sem perda.
function parseTimeInput(raw) {
    const s = raw.trim();

    // Inteiro: s (≤10 díg.), ms (≤13), µs (≤16), ns (≤19). BigInt evita perder precisão em µs/ns.
    if (/^-?\d+$/.test(s)) {
        const digits = s.replace('-', '').replace(/^0+(?=\d)/, '').length;
        const big = BigInt(s);
        if (digits <= 10) return { ms: Number(big) * 1000, unit: 'segundos' };
        if (digits <= 13) return { ms: Number(big),        unit: 'milissegundos' };
        if (digits <= 16) return { ms: Number(big / 1000n),    unit: 'microssegundos', subMs: big < 0n ? '' : String(big % 1000n).padStart(3, '0') };
        if (digits <= 19) return { ms: Number(big / 1000000n), unit: 'nanossegundos',  subMs: big < 0n ? '' : String(big % 1000000n).padStart(6, '0') };
        return { error: 'Número longo demais — máximo de 19 dígitos (nanossegundos).' };
    }

    // Decimal (ex.: time.time() do Python): parte inteira define a unidade
    if (/^-?\d+\.\d+$/.test(s)) {
        const intDigits = s.replace('-', '').split('.')[0].length;
        const n = parseFloat(s);
        if (intDigits <= 10) return { ms: n * 1000, unit: 'segundos (fracionário)' };
        if (intDigits <= 13) return { ms: n,        unit: 'milissegundos (fracionário)' };
        return { error: 'Decimal com parte inteira longa demais.' };
    }

    // dd/mm/aaaa [hh:mm[:ss]] — horário local
    const m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:[ T,]+(\d{1,2}):(\d{2})(?::(\d{2}))?)?$/);
    if (m) {
        const d = new Date(+m[3], +m[2] - 1, +m[1], +(m[4] || 0), +(m[5] || 0), +(m[6] || 0));
        if (d.getDate() !== +m[1] || d.getMonth() !== +m[2] - 1) return { error: 'Data inexistente.' };
        return { ms: d.getTime(), unit: 'data BR (horário local)' };
    }

    // ISO 8601 (aceita espaço no lugar do "T", como em logs e bancos)
    const iso = s.replace(/^(\d{4}-\d{2}-\d{2}) (\d)/, '$1T$2');
    if (/^\d{4}-\d{2}-\d{2}/.test(iso)) {
        const t = Date.parse(iso);
        if (isNaN(t)) return { error: 'Data ISO inválida.' };
        const unit = /^\d{4}-\d{2}-\d{2}$/.test(iso)       ? 'ISO 8601 (só data → UTC)'
                   : /(Z|[+-]\d{2}:?\d{2})$/i.test(iso)    ? 'ISO 8601'
                   : 'ISO 8601 (sem fuso → horário local)';
        return { ms: t, unit };
    }

    const t = Date.parse(s);   // último recurso: RFC 2822 etc. ("Tue, 28 May 2024 08:00:00 GMT")
    if (!isNaN(t)) return { ms: t, unit: 'texto de data' };
    return { error: 'Formato não reconhecido.' };
}

// Renderiza pares rótulo/valor; clicar no valor copia
function renderTsRows(el, rows) {
    el.innerHTML = '';
    rows.forEach(([label, value]) => {
        const row = document.createElement('div');
        row.className = 'ts-row';
        const k = document.createElement('span');
        k.className = 'ts-k';
        k.textContent = `${label}:`;
        // Botão: copiar também funciona pelo teclado; o "Copiado" é anunciado pelo leitor de tela
        const v = document.createElement('button');
        v.type = 'button';
        v.className = 'ts-v';
        v.textContent = value;
        v.title = 'Copiar';
        v.setAttribute('aria-label', `${label}: ${value} (copiar)`);
        v.addEventListener('click', () => {
            navigator.clipboard.writeText(String(value)).then(() => {
                v.classList.add('ts-copied');
                announce(`${label} copiado`);
                setTimeout(() => v.classList.remove('ts-copied'), 1000);
            });
        });
        row.append(k, v);
        el.appendChild(row);
    });
}

function epochToDate() {
    const raw = $('ts-epoch-input').value.trim();
    const el = $('ts-epoch-result');
    const unitBadge = $('ts-epoch-unit');
    unitBadge.classList.add('d-none');
    if (!raw) { el.textContent = '—'; return; }

    const parsed = parseTimeInput(raw);
    const d = parsed.error ? null : new Date(parsed.ms);
    if (!d || isNaN(d.getTime())) {
        el.textContent = parsed.error || 'Fora do intervalo suportado.';
        return;
    }

    unitBadge.textContent = parsed.unit;
    unitBadge.classList.remove('d-none');

    // Mantém a precisão original de µs/ns no ISO (Date só guarda ms)
    const isoUtc = parsed.subMs ? d.toISOString().replace(/Z$/, `${parsed.subMs}Z`) : d.toISOString();
    renderTsRows(el, [
        ['Local',    d.toLocaleString('pt-BR')],
        ['ISO (UTC)', isoUtc],
        ['Epoch s',  Math.floor(d.getTime() / 1000)],
        ['Epoch ms', d.getTime()],
        ['Relativo', relativeTime(d.getTime())],
    ]);
}

function dateToEpoch() {
    const val = $('ts-date-input').value;
    const el = $('ts-date-result');
    if (!val) { el.textContent = '—'; return; }
    const ms = new Date(val).getTime();
    if (isNaN(ms)) { el.textContent = 'Data inválida.'; return; }
    renderTsRows(el, [
        ['Segundos',      Math.floor(ms / 1000)],
        ['Milissegundos', ms],
        ['Microssegundos', String(BigInt(ms) * 1000n)],
        ['Nanossegundos', String(BigInt(ms) * 1000000n)],
        ['ISO (UTC)',     new Date(ms).toISOString()],
    ]);
}

function tsNow() {
    const now = new Date();
    $('ts-epoch-input').value = Math.floor(now.getTime() / 1000);
    $('ts-date-input').value = toDatetimeLocal(now);
    epochToDate(); dateToEpoch();
}

export default {
    id: 'timestamp',
    name: 'Timestamp (Epoch)',
    icon: 'bi-clock-history',
    category: 'decodificar',
    keywords: 'epoch unix data hora',
    bodyClass: 'd-flex flex-column gap-3',
    template,
    shortcuts: { run: '[data-action="dateToEpoch"]' },
    actions: { epochToDate, dateToEpoch, now: tsNow },
    init() {
        $('ts-epoch-input').addEventListener('input', epochToDate);
        $('ts-date-input').value = toDatetimeLocal();
    },
};
