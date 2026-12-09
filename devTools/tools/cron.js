import { $ } from '../js/core/dom.js';
import { parseCron, nextRuns, CronError, FIELD_LABELS } from '../js/shared/cron-parse.js';
import { describeCron } from '../js/shared/cron-describe.js';
import { relativeTime } from '../js/shared/time.js';

const FIELDS_UNIX = ['min', 'hour', 'dom', 'mon', 'dow'];
const FIELDS_QUARTZ = ['sec', 'min', 'hour', 'dom', 'mon', 'dow', 'year'];
const SHORT = { sec: 'seg', min: 'min', hour: 'hora', dom: 'dia', mon: 'mês', dow: 'sem.', year: 'ano' };
const HINTS = {
    sec: '0-59', min: '0-59', hour: '0-23', dom: '1-31', mon: '1-12 ou JAN-DEC', dow: '0-7 ou SUN-SAT', year: '1970-2099',
};
const QUARTZ_HINTS = { dow: '1-7 (1=dom) ou SUN-SAT', dom: '1-31, ?, L, W' };

// [rótulo, unix, quartz]
const PRESETS = [
    ['A cada minuto',                 '* * * * *',        '0 * * * * ?'],
    ['A cada 5 minutos',              '*/5 * * * *',      '0 0/5 * * * ?'],
    ['A cada 15 minutos',             '*/15 * * * *',     '0 0/15 * * * ?'],
    ['A cada hora (@hourly)',         '@hourly',          '0 0 * * * ?'],
    ['Todo dia à meia-noite (@daily)', '@daily',          '0 0 0 * * ?'],
    ['Dias úteis às 09:00',           '0 9 * * 1-5',      '0 0 9 ? * MON-FRI'],
    ['A cada 15 min, seg–sex, 8h–18h', '*/15 8-18 * * 1-5', '0 0/15 8-18 ? * MON-FRI'],
    ['Toda semana (@weekly)',         '@weekly',          '0 0 0 ? * SUN'],
    ['Todo mês, dia 1 (@monthly)',    '@monthly',         '0 0 0 1 * ?'],
    ['Último dia do mês (só Quartz)', null,               '0 0 0 L * ?'],
    ['3ª sexta do mês (só Quartz)',   null,               '0 0 0 ? * 6#3'],
    ['Todo ano, 1º de janeiro (@yearly)', '@yearly',      '0 0 0 1 1 ?'],
];

const template = `
    <div class="row g-2 align-items-end">
        <div class="col-12 col-lg">
            <label class="form-label fw-semibold small mb-1" for="cron-expr">Expressão cron</label>
            <input type="text" id="cron-expr" class="form-control form-control-sm font-monospace cron-expr" value="*/15 8-18 * * 1-5"
                autocomplete="off" autocapitalize="off" spellcheck="false" aria-describedby="cron-error cron-hint"
                placeholder="*/15 8-18 * * 1-5   ou   0 0 12 ? * MON-FRI">
        </div>
        <div class="col-6 col-lg-auto">
            <label class="form-label fw-semibold small mb-1" for="cron-dialect">Dialeto</label>
            <select id="cron-dialect" class="form-select form-select-sm">
                <option value="auto">Automático</option>
                <option value="unix">Unix (5 campos)</option>
                <option value="quartz">Quartz/Spring (6–7)</option>
            </select>
        </div>
        <div class="col-6 col-lg-auto">
            <label class="form-label fw-semibold small mb-1" for="cron-preset">Preset</label>
            <select id="cron-preset" class="form-select form-select-sm">
                <option value="">Escolher…</option>
            </select>
        </div>
    </div>
    <div id="cron-hint" class="small text-body-secondary"></div>
    <div id="cron-error" class="alert alert-danger py-2 px-3 small mb-0" role="alert" data-announce="always" hidden></div>
    <div id="cron-parts" class="cron-parts" aria-label="Campos da expressão"></div>

    <div id="cron-desc-box" class="cron-desc" hidden>
        <div class="small text-body-secondary mb-1">Significa</div>
        <div id="cron-desc" class="cron-desc-text" data-announce></div>
    </div>

    <details class="cron-builder">
        <summary class="small fw-semibold">Construtor visual</summary>
        <div class="cron-builder-grid mt-2" id="cron-builder"></div>
        <div class="form-text">Cada caixa aceita <code>*</code>, <code>*/n</code>, intervalos (<code>1-5</code>), listas (<code>1,15</code>) e nomes; o resultado vai para o campo da expressão.</div>
    </details>

    <div class="row g-2 align-items-end">
        <div class="col-8 col-sm-6 col-md-5">
            <label class="form-label fw-semibold small mb-1" for="cron-tz">Fuso horário</label>
            <select id="cron-tz" class="form-select form-select-sm"></select>
        </div>
        <div class="col-4 col-sm-3 col-md-2">
            <label class="form-label fw-semibold small mb-1" for="cron-count">Execuções</label>
            <select id="cron-count" class="form-select form-select-sm">
                <option>5</option><option selected>10</option><option>20</option><option>50</option>
            </select>
        </div>
        <div class="col-auto">
            <button type="button" class="btn btn-sm btn-outline-secondary" data-action="refresh" title="Recalcular a partir de agora">
                <i class="bi bi-arrow-clockwise me-1" aria-hidden="true"></i>Recalcular
            </button>
        </div>
    </div>
    <div>
        <div class="fw-semibold small mb-1" id="cron-runs-title">Próximas execuções</div>
        <ol id="cron-runs" class="cron-runs mono-box list-unstyled mb-0" aria-labelledby="cron-runs-title"></ol>
        <div id="cron-runs-note" class="small text-body-secondary mt-1"></div>
    </div>`;

let building = false;       // evita laço entre o construtor e o campo principal

function browserTz() {
    try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'; } catch { return 'UTC'; }
}

function allZones() {
    let zones = [];
    try { zones = Intl.supportedValuesOf('timeZone'); } catch { /* navegador antigo: só o do navegador e UTC */ }
    const set = new Set(['UTC', browserTz(), ...zones]);
    return [...set];
}

const tzValid = tz => { try { new Intl.DateTimeFormat('en-US', { timeZone: tz }); return true; } catch { return false; } };

function fillSelects() {
    const sel = $('cron-tz');
    const here = browserTz();
    sel.innerHTML = '';
    allZones().forEach(z => {
        const o = document.createElement('option');
        o.value = z;
        o.textContent = z === here ? `${z} (navegador)` : z;
        o.defaultSelected = z === here;   // o 'Limpar conteúdo' compara com este valor padrão
        sel.appendChild(o);
    });
    sel.value = here;

    const preset = $('cron-preset');
    PRESETS.forEach(([label], i) => {
        const o = document.createElement('option');
        o.value = String(i);
        o.textContent = label;
        preset.appendChild(o);
    });
}

// Dialeto efetivo: o escolhido, ou o inferido pela quantidade de campos
function effectiveDialect() {
    const d = $('cron-dialect').value;
    if (d !== 'auto') return d;
    const text = $('cron-expr').value.trim();
    if (text.startsWith('@')) return 'unix';
    const n = text ? text.split(/\s+/).length : 5;
    return n >= 6 ? 'quartz' : 'unix';
}

function renderParts(dialect, error, expanded) {
    const box = $('cron-parts');
    box.innerHTML = '';
    // Com atalho (@daily etc.) mostra a expressão já expandida pelo parser
    const text = (expanded ?? $('cron-expr').value).trim();
    if (!text || text.startsWith('@')) return;
    const toks = text.split(/\s+/);
    const names = dialect === 'quartz' ? FIELDS_QUARTZ : FIELDS_UNIX;
    toks.forEach((tok, i) => {
        const name = names[i];
        const cell = document.createElement('div');
        cell.className = 'cron-part' + (error && error.field === name ? ' cron-part-bad' : '');
        const code = document.createElement('code');
        code.textContent = tok;
        const cap = document.createElement('span');
        cap.textContent = name ? FIELD_LABELS[name] : 'sobrando';
        cell.append(code, cap);
        box.appendChild(cell);
    });
}

function renderBuilder(dialect, cron, expanded) {
    const grid = $('cron-builder');
    const names = dialect === 'quartz' ? FIELDS_QUARTZ : FIELDS_UNIX;
    const key = names.join();
    if (grid.dataset.fields !== key) {
        grid.dataset.fields = key;
        grid.innerHTML = '';
        names.forEach(n => {
            const wrap = document.createElement('div');
            const label = document.createElement('label');
            label.className = 'form-label small mb-1';
            label.htmlFor = `cron-b-${n}`;
            label.textContent = FIELD_LABELS[n];
            const input = document.createElement('input');
            input.type = 'text';
            input.id = `cron-b-${n}`;
            input.className = 'form-control form-control-sm font-monospace';
            input.dataset.field = n;
            input.autocomplete = 'off';
            input.spellcheck = false;
            input.placeholder = n === 'year' ? '(opcional)' : (n === 'dom' || n === 'dow') && dialect === 'quartz' ? '? ou *' : '*';
            input.title = (dialect === 'quartz' && QUARTZ_HINTS[n]) || HINTS[n];
            input.addEventListener('input', () => composeFromBuilder());
            wrap.append(label, input);
            grid.appendChild(wrap);
        });
    }
    // Espelha a expressão nas caixas (menos a que está sendo digitada)
    const toks = (expanded ?? $('cron-expr').value).trim().split(/\s+/);
    if (toks[0] && !toks[0].startsWith('@') && (toks.length === names.length || (dialect === 'quartz' && toks.length === 6))) {
        names.forEach((n, i) => {
            const input = $(`cron-b-${n}`);
            if (input && input !== document.activeElement) input.value = toks[i] ?? '';
        });
    }
    names.forEach(n => $(`cron-b-${n}`)?.classList.toggle('is-invalid', !!cron?.error && cron.error.field === n));
}

function composeFromBuilder() {
    const dialect = effectiveDialect();
    const names = dialect === 'quartz' ? FIELDS_QUARTZ : FIELDS_UNIX;
    const val = {};
    names.forEach(n => { val[n] = ($(`cron-b-${n}`)?.value || '').trim().replace(/\s+/g, '') || (n === 'year' ? '' : '*'); });
    if (dialect === 'quartz') {
        if (val.dom === '*' && val.dow === '*') val.dow = '?';
        else if (val.dow === '*') val.dow = '?';
        else if (val.dom === '*') val.dom = '?';
    }
    const expr = names.map(n => val[n]).filter(Boolean).join(' ');
    building = true;
    $('cron-expr').value = expr;
    building = false;
    update();
    $('cron-expr').dispatchEvent(new Event('input', { bubbles: true }));    // para o salvamento automático
}

function fmtRun(ms, tz, withSeconds) {
    return new Intl.DateTimeFormat('pt-BR', {
        timeZone: tz, weekday: 'short', day: '2-digit', month: '2-digit', year: 'numeric',
        hour: '2-digit', minute: '2-digit', ...(withSeconds ? { second: '2-digit' } : {}),
    }).format(new Date(ms));
}

function showError(err) {
    const box = $('cron-error');
    box.textContent = err.message;
    box.hidden = false;
    $('cron-expr').classList.toggle('is-invalid', err.field === 'expr' || !!err.field);
    $('cron-desc-box').hidden = true;
    $('cron-runs').innerHTML = '';
    $('cron-runs-note').textContent = '';
}

function update() {
    const exprInput = $('cron-expr');
    const dialect = effectiveDialect();
    const tzSel = $('cron-tz');
    if (!tzValid(tzSel.value)) tzSel.value = browserTz();
    const tz = tzSel.value;
    const count = Math.min(100, parseInt($('cron-count').value, 10) || 10);

    $('cron-error').hidden = true;
    exprInput.classList.remove('is-invalid');
    let error = null;
    let cron = null;
    try {
        cron = parseCron(exprInput.value, $('cron-dialect').value);
    } catch (e) {
        if (!(e instanceof CronError)) throw e;
        error = e;
    }

    $('cron-hint').textContent = cron
        ? `Dialeto: ${cron.dialect === 'quartz' ? 'Quartz/Spring' : 'Unix'}${cron.macro ? ` · @atalho = ${cron.macro}` : ''}`
        : '';
    renderParts(cron ? cron.dialect : dialect, error, cron?.expression);
    renderBuilder(cron ? cron.dialect : dialect, { error }, cron?.expression);

    if (error) {
        showError(error);
        return;
    }

    $('cron-desc').textContent = describeCron(cron);
    $('cron-desc-box').hidden = false;

    const list = $('cron-runs');
    list.innerHTML = '';
    const withSeconds = cron.dialect === 'quartz';
    const { runs, exhausted } = nextRuns(cron, count, tz);
    runs.forEach((r, i) => {
        const li = document.createElement('li');
        li.className = 'cron-run';
        const n = document.createElement('span');
        n.className = 'cron-run-n';
        n.textContent = `${i + 1}.`;
        const when = document.createElement('span');
        when.className = 'cron-run-when';
        when.textContent = fmtRun(r.ms, tz, withSeconds);
        const rel = document.createElement('span');
        rel.className = 'cron-run-rel text-body-secondary';
        rel.textContent = relativeTime(r.ms);
        li.append(n, when, rel);
        list.appendChild(li);
    });
    $('cron-runs-note').textContent = !runs.length
        ? 'Esta expressão nunca dispara (por exemplo, 30 de fevereiro) ou só tem datas no passado.'
        : exhausted ? `Só há ${runs.length} execução(ões) futura(s) para esta expressão.` : `Fuso: ${tz}`;
}

function applyPreset() {
    const sel = $('cron-preset');
    if (sel.value === '') return;
    const [, unix, quartz] = PRESETS[+sel.value];
    sel.value = '';
    const dialect = effectiveDialect();
    const useQuartz = dialect === 'quartz' || !unix;
    if (useQuartz && $('cron-dialect').value === 'unix') $('cron-dialect').value = 'auto';
    $('cron-expr').value = useQuartz ? quartz : unix;
    update();
    $('cron-expr').dispatchEvent(new Event('input', { bubbles: true }));
}

export default {
    id: 'cron',
    name: 'Cron',
    icon: 'bi-calendar-check',
    category: 'decodificar',
    keywords: 'cron crontab quartz spring agendamento schedule expressão próximas execuções',
    info: 'Explica expressões cron Unix (5 campos) e Quartz/Spring (6–7 campos, com segundos e ano). No Quartz o dia da semana vai de 1 (domingo) a 7 (sábado); prefira os nomes (MON-FRI). Nos 5 campos, dia do mês e dia da semana juntos valem como "ou".',
    bodyClass: 'd-flex flex-column gap-3',
    template,
    persist: ['cron-expr', 'cron-dialect', 'cron-tz', 'cron-count'],
    shortcuts: { copy: '#cron-expr' },
    actions: { refresh: () => update() },
    init() {
        fillSelects();
        $('cron-expr').addEventListener('input', () => { if (!building) update(); });
        ['cron-dialect', 'cron-tz', 'cron-count'].forEach(id => $(id).addEventListener('change', update));
        $('cron-preset').addEventListener('change', applyPreset);
        // O restaurador de campos roda depois do init e não dispara eventos: renderiza no próximo ciclo
        setTimeout(update, 0);
    },
};
