import { $, dateStamp } from '../js/core/dom.js';
import { loadJSON, saveJSON } from '../js/core/storage.js';
import { showToast } from '../js/core/toast.js';
import { baseTitle } from '../js/core/title.js';

const STATE_KEY = 'pomo_state';
const STATS_KEY = 'pomo_stats';

const POMO_MODES = {
    focus: [25, 'Foco',         'bg-danger'],
    short: [5,  'Pausa curta',  'bg-secondary'],
    long:  [15, 'Pausa longa',  'bg-info'],
};
const POMO_LONG_EVERY = 4;   // a cada N focos concluídos, pausa longa

// O tempo restante é derivado de um timestamp de fim (endAt), e não de um
// contador decrementado: não atrasa com aba em segundo plano e sobrevive a reload.
// Rodando: endAt != null. Pausado: endAt == null e remaining guarda o saldo.
let pomo = { mode: 'focus', endAt: null, remaining: POMO_MODES.focus[0] * 60000 };
let pomoTick = null, pomoEndTimer = null, pomoAudio = null;

const pomoDuration     = mode => POMO_MODES[mode][0] * 60000;
const pomoRunning      = () => pomo.endAt !== null;
const pomoRemainingMs  = () => pomoRunning() ? Math.max(0, pomo.endAt - Date.now()) : pomo.remaining;
const savePomoState    = () => saveJSON(STATE_KEY, pomo);

// Mini-timer da barra superior: sempre visível, em qualquer ferramenta
const template = `
    <div class="pomo-mini" id="pomo-mini">
        <span id="pomo-mode-label" class="badge bg-danger pomo-mode d-none d-sm-inline-block">Foco</span>
        <span id="pomo-display" class="pomo-clock" role="timer" aria-label="Pomodoro: tempo restante">25:00</span>
        <button type="button" class="btn btn-sm btn-outline-light" id="pomo-start-btn" data-action="toggle"
            title="Iniciar Pomodoro" aria-label="Iniciar Pomodoro"><i class="bi bi-play-fill" aria-hidden="true"></i></button>
        <div class="dropdown">
            <button type="button" class="btn btn-sm btn-outline-light dropdown-toggle" data-bs-toggle="dropdown" aria-expanded="false"
                title="Opções do Pomodoro" aria-label="Opções do Pomodoro"></button>
            <div class="dropdown-menu dropdown-menu-end pomo-menu p-3">
                <div class="small fw-semibold mb-2">Pomodoro</div>
                <div class="btn-group btn-group-sm w-100 mb-2" role="group" aria-label="Modo do timer">
                    <button type="button" class="btn btn-outline-danger" data-action="mode" data-mode="focus" title="Foco">25 min</button>
                    <button type="button" class="btn btn-outline-secondary" data-action="mode" data-mode="short" title="Pausa curta">5 min</button>
                    <button type="button" class="btn btn-outline-secondary" data-action="mode" data-mode="long" title="Pausa longa">15 min</button>
                </div>
                <button type="button" class="btn btn-sm btn-outline-secondary w-100 mb-2" data-action="reset">
                    <i class="bi bi-arrow-counterclockwise me-1" aria-hidden="true"></i>Resetar
                </button>
                <div id="pomo-stats" class="pomo-stats text-body-secondary" title="A cada 4 ciclos de foco, a pausa seguinte é longa"></div>
            </div>
        </div>
    </div>`;

function startPomoTimers() {
    stopPomoTimers();
    pomoTick = setInterval(updatePomoUI, 500);   // só redesenha; quem encerra é o timeout abaixo
    pomoEndTimer = setTimeout(() => finishPomodoro(), pomoRemainingMs());
}

function stopPomoTimers() {
    clearInterval(pomoTick); clearTimeout(pomoEndTimer);
    pomoTick = pomoEndTimer = null;
}

function togglePomodoro() {
    if (pomoRunning()) {
        pomo.remaining = pomoRemainingMs();
        pomo.endAt = null;
        stopPomoTimers();
    } else {
        unlockPomoAlerts();
        if (pomo.remaining <= 0) pomo.remaining = pomoDuration(pomo.mode);
        pomo.endAt = Date.now() + pomo.remaining;
        startPomoTimers();
    }
    savePomoState(); updatePomoUI();
}

function resetPomodoro() {
    stopPomoTimers();
    pomo.endAt = null;
    pomo.remaining = pomoDuration(pomo.mode);
    savePomoState(); updatePomoUI();
}

function setPomoMode(mode) {
    if (!POMO_MODES[mode]) return;
    stopPomoTimers();
    pomo = { mode, endAt: null, remaining: pomoDuration(mode) };
    savePomoState(); renderPomoMode(); updatePomoUI();
}

function finishPomodoro(missed = false) {
    if (!pomoRunning()) return;
    // Timers podem disparar alguns ms antes do relógio de parede: reagenda se faltar tempo
    const left = pomo.endAt - Date.now();
    if (!missed && left > 250) { pomoEndTimer = setTimeout(() => finishPomodoro(), left); return; }

    stopPomoTimers();
    const finished = pomo.mode;
    let next = 'focus';
    if (finished === 'focus') {
        const count = incrementPomoStats();
        next = count % POMO_LONG_EVERY === 0 ? 'long' : 'short';
    }
    pomo = { mode: next, endAt: null, remaining: pomoDuration(next) };
    savePomoState(); renderPomoMode(); renderPomoStats(); updatePomoUI();

    const msg = finished === 'focus'
        ? `Foco concluído! Hora da ${POMO_MODES[next][1].toLowerCase()}.`
        : 'Pausa encerrada. Hora de voltar ao foco.';

    if (!missed) { playPomoSound(); notifyPomo(msg); }
    showToast(missed ? `${msg} (o ciclo terminou com a página fechada)` : msg, {
        type: finished === 'focus' ? 'success' : 'info', icon: 'bi-alarm',
        actionLabel: `Iniciar ${POMO_MODES[next][1].toLowerCase()}`, onAction: togglePomodoro, delay: 15000,
    });
}

function renderPomoMode() {
    const [, label, badge] = POMO_MODES[pomo.mode];
    const lbl = $('pomo-mode-label');
    lbl.textContent = label; lbl.className = `badge ${badge} pomo-mode d-none d-sm-inline-block`;
}

function updatePomoUI() {
    const totalSec = Math.ceil(pomoRemainingMs() / 1000);
    const clock = `${String(Math.floor(totalSec / 60)).padStart(2, '0')}:${String(totalSec % 60).padStart(2, '0')}`;
    $('pomo-display').textContent = clock;

    const btn = $('pomo-start-btn');
    const running = pomoRunning();
    const paused  = !running && pomo.remaining < pomoDuration(pomo.mode);
    const label   = `${running ? 'Pausar' : paused ? 'Continuar' : 'Iniciar'} ${POMO_MODES[pomo.mode][1].toLowerCase()}`;
    btn.innerHTML = `<i class="bi ${running ? 'bi-pause-fill' : 'bi-play-fill'}" aria-hidden="true"></i>`;
    btn.title = label;
    btn.setAttribute('aria-label', label);
    $('pomo-mini').classList.toggle('is-running', running);

    // Contagem na aba: dá para acompanhar de qualquer outra aba
    document.title = running ? `${clock} · ${POMO_MODES[pomo.mode][1]} — ${baseTitle()}` : baseTitle();
}

// Estatística do dia (zera quando a data muda)
function getPomoCount() {
    const s = loadJSON(STATS_KEY, null);
    return s?.date === dateStamp() ? s.count : 0;
}
function incrementPomoStats() {
    const count = getPomoCount() + 1;
    saveJSON(STATS_KEY, { date: dateStamp(), count });
    return count;
}
function renderPomoStats() {
    const n = getPomoCount();
    $('pomo-stats').innerHTML =
        `<i class="bi bi-fire me-1" aria-hidden="true"></i>${n} ${n === 1 ? 'ciclo de foco' : 'ciclos de foco'} hoje`;
}

// Permissão de notificação e áudio exigem gesto do usuário: pedimos no clique em Iniciar
function unlockPomoAlerts() {
    if ('Notification' in window && Notification.permission === 'default') {
        Notification.requestPermission().catch(() => {});
    }
    try {
        pomoAudio = pomoAudio || new (window.AudioContext || window.webkitAudioContext)();
        if (pomoAudio.state === 'suspended') pomoAudio.resume();
    } catch { pomoAudio = null; }
}

function notifyPomo(msg) {
    if (!document.hidden || !('Notification' in window) || Notification.permission !== 'granted') return;
    try { new Notification('Pomodoro', { body: msg, tag: 'pomodoro' }); } catch { /* ignora */ }
}

function playPomoSound() {
    if (!pomoAudio) return;
    const ctx = pomoAudio, t0 = ctx.currentTime;
    [0, 0.35, 0.7].forEach(offset => {
        const osc = ctx.createOscillator(), gain = ctx.createGain();
        osc.type = 'sine'; osc.frequency.value = 880;
        gain.gain.setValueAtTime(0.0001, t0 + offset);
        gain.gain.exponentialRampToValueAtTime(0.2, t0 + offset + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, t0 + offset + 0.25);
        osc.connect(gain).connect(ctx.destination);
        osc.start(t0 + offset); osc.stop(t0 + offset + 0.3);
    });
}

export default {
    id: 'pomodoro',
    name: 'Pomodoro',
    icon: 'bi-alarm',
    category: 'contexto',
    placement: 'navbar',
    // Estado do timer e contador do dia são efêmeros: ficam fora do backup de propósito
    // (restaurar um timer "rodando" de outro dia contaria um ciclo que não aconteceu).
    storageKeys: [],
    template,
    actions: {
        toggle: togglePomodoro,
        reset: resetPomodoro,
        mode: el => setPomoMode(el.dataset.mode),
    },
    init() {
        const saved = loadJSON(STATE_KEY, null);
        if (saved && POMO_MODES[saved.mode]) {
            pomo = {
                mode: saved.mode,
                endAt: typeof saved.endAt === 'number' ? saved.endAt : null,
                remaining: typeof saved.remaining === 'number' ? saved.remaining : pomoDuration(saved.mode),
            };
        }

        renderPomoMode();
        renderPomoStats();
        if (pomoRunning()) {
            if (pomo.endAt <= Date.now()) finishPomodoro(true);   // terminou com a página fechada
            else startPomoTimers();
        }
        updatePomoUI();
        document.addEventListener('visibilitychange', updatePomoUI);
        document.addEventListener('basetitlechange', updatePomoUI);   // troca de ferramenta muda o título-base
    },
};
