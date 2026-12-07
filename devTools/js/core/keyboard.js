// Teclado: paleta de comandos, atalhos iguais em todas as ferramentas e o painel "?".
//
// Atalhos de ferramenta vêm do campo `shortcuts` do registro: { run, copy, clear }, cada um
// um seletor CSS dentro da view ativa. Se o alvo é um botão, ele é clicado (mesmo feedback
// visual do clique); se é um campo, para `copy` o conteúdo dele vai para a área de transferência.
// Atalhos sem Ctrl/⌘ (como "?") são ignorados enquanto se digita num campo.
import { createPalette } from './palette.js';
import { activeRouteTool, goTo, placementOf, viewId, hideKey } from './workbench.js';
import { toggleTheme } from './theme.js';
import { exportBackup } from './backup.js';
import { loadJSON } from './storage.js';
import { showToast } from './toast.js';
import { detectPaste } from './smart-paste.js';

const IS_MAC = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
const MOD = IS_MAC ? '⌘' : 'Ctrl';

const TOOL_SHORTCUTS = [
    { name: 'run',   keys: [MOD, 'Enter'],                label: 'Ação principal (formatar, comparar, enviar…)' },
    { name: 'copy',  keys: [MOD, 'Shift', 'C'],           label: 'Copiar o resultado' },
    { name: 'clear', keys: [MOD, 'Shift', 'Backspace'],   label: 'Limpar a ferramenta' },
];
const GLOBAL_SHORTCUTS = [
    { keys: [MOD, 'K'], label: 'Paleta de comandos: ferramentas, links e ações' },
    { keys: ['?'],      label: 'Este painel de atalhos' },
    { keys: [MOD, 'V'], label: 'Fora de um campo: reconhece o que foi colado (JWT, JSON, timestamp, Base64, CPF/CNPJ…) e sugere a ferramenta' },
    { keys: ['Esc'],    label: 'Fecha paleta, menus e janelas; num campo de ferramenta, sai do campo' },
];

const $ = id => document.getElementById(id);

const isTyping = el => el instanceof HTMLElement &&
    (el.isContentEditable || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' ||
     (el.tagName === 'INPUT' && !['checkbox', 'radio', 'button', 'submit', 'reset', 'range', 'color', 'file'].includes(el.type)));

const openModal = () => document.querySelector('.modal.show');

// ── ATALHOS DE FERRAMENTA ─────────────────────────────────────────
function runToolShortcut(name) {
    const tool = activeRouteTool();
    const selector = tool?.shortcuts?.[name];
    if (!selector) return false;
    const target = $(viewId(tool.id)).querySelector(selector);
    if (!target) return false;

    if (target.matches('button, a')) {
        // Botão oculto ou desabilitado = ainda não há o que copiar/executar
        if (target.disabled || !target.offsetParent) {
            if (name === 'copy') showToast('Nada para copiar ainda.', { icon: 'bi-clipboard' });
            return true;
        }
        target.click();
        return true;
    }
    if (name === 'copy') {
        const text = 'value' in target ? target.value : target.textContent;
        if (!text.trim()) { showToast('Nada para copiar ainda.', { icon: 'bi-clipboard' }); return true; }
        navigator.clipboard.writeText(text).then(
            () => showToast('Copiado.', { type: 'success', icon: 'bi-clipboard-check', delay: 2000 }),
            () => showToast('Não foi possível copiar.', { type: 'danger' }));
    }
    return true;
}

// ── PAINEL DE ATALHOS ("?") ───────────────────────────────────────
const kbd = keys => keys.map(k => `<kbd>${k}</kbd>`).join('<span class="kbd-plus">+</span>');

function buildHelpModal() {
    const rows = list => list.map(s => `<tr><td class="text-nowrap">${kbd(s.keys)}</td><td>${s.label}</td></tr>`).join('');
    document.body.insertAdjacentHTML('beforeend', `
<div class="modal fade" id="shortcutsModal" tabindex="-1" aria-labelledby="shortcutsTitle" aria-hidden="true">
    <div class="modal-dialog modal-dialog-centered">
        <div class="modal-content">
            <div class="modal-header py-2">
                <h2 class="modal-title h6" id="shortcutsTitle"><i class="bi bi-keyboard me-2" aria-hidden="true"></i>Atalhos de teclado</h2>
                <button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="Fechar"></button>
            </div>
            <div class="modal-body shortcuts-body">
                <table class="table table-sm align-middle mb-3">
                    <caption class="caption-top">Em qualquer lugar</caption>
                    <tbody>${rows(GLOBAL_SHORTCUTS)}</tbody>
                </table>
                <table class="table table-sm align-middle mb-2">
                    <caption class="caption-top">Dentro de uma ferramenta</caption>
                    <tbody>${rows(TOOL_SHORTCUTS)}</tbody>
                </table>
                <p id="shortcuts-tool-note" class="small text-body-secondary mb-0"></p>
            </div>
        </div>
    </div>
</div>`);
    const el = $('shortcutsModal');
    return { el, modal: new bootstrap.Modal(el) };
}

// ── COMANDOS DA PALETA ────────────────────────────────────────────
function buildCommands(tools, { openHelp }) {
    const toolCommands = () => tools
        .filter(t => placementOf(t) !== 'navbar')
        .map(t => {
            const hidden = !t.fixed && localStorage.getItem(hideKey(t.id)) === 'true';
            const home = placementOf(t) === 'home';
            return {
                id: `tool:${t.id}`, group: 'Ferramentas', title: t.name, icon: t.icon, category: t.category,
                hint: [home && 'Hoje', hidden && 'oculta'].filter(Boolean).join(' · '),
                keywords: t.keywords,
                run: () => goTo(t.id),
            };
        });

    const actionCommands = () => {
        const list = [
            { id: 'go:home', title: 'Ir para Hoje', icon: 'bi-house', keywords: 'inicio home pagina',
              run: () => goTo('') },
            { id: 'task:new', title: 'Nova tarefa', icon: 'bi-plus-square', keywords: 'adicionar todo criar',
              run: () => goTo('', () => $('task-title')?.focus()) },
        ];
        const pomoBtn = $('pomo-start-btn');
        if (pomoBtn && !$(viewId('pomodoro'))?.classList.contains('d-none')) {
            // Roda ainda dentro do gesto do usuário: o Pomodoro pede permissão de notificação e áudio
            list.push({ id: 'pomo:toggle', title: `${pomoBtn.getAttribute('aria-label')} (Pomodoro)`, icon: 'bi-alarm',
                keywords: 'timer foco pausa', immediate: true, run: () => pomoBtn.click() });
        }
        list.push(
            { id: 'theme', title: 'Alternar tema claro/escuro', icon: 'bi-circle-half', keywords: 'dark light modo', run: toggleTheme },
            { id: 'backup:export', title: 'Exportar backup', icon: 'bi-download', keywords: 'salvar json dados', run: () => exportBackup(tools) },
            { id: 'help', title: 'Atalhos de teclado', icon: 'bi-keyboard', keywords: 'ajuda teclas', run: openHelp },
        );
        return list.map(c => ({ ...c, group: 'Ações' }));
    };

    // Lidos a cada abertura: refletem links recém-cadastrados
    const linkCommands = () => {
        const links = loadJSON('dev_links', []);
        return (Array.isArray(links) ? links : []).filter(l => l?.url && l?.name).map((l, i) => {
            let host = '';
            try { host = new URL(l.url).hostname; } catch { /* links.js já só aceita http/https */ }
            return {
                id: `link:${i}`, group: 'Links', title: l.name, icon: 'bi-box-arrow-up-right', hint: host, keywords: l.url,
                immediate: true,   // window.open precisa do gesto do usuário, senão o bloqueador de pop-up barra
                run: () => window.open(l.url, '_blank', 'noopener,noreferrer'),
            };
        });
    };

    return () => [...toolCommands(), ...actionCommands(), ...linkCommands()];
}

// ── INICIALIZAÇÃO ─────────────────────────────────────────────────
export function initKeyboard(tools) {
    const help = buildHelpModal();
    const openHelp = () => {
        const tool = activeRouteTool();
        const available = tool?.shortcuts ? TOOL_SHORTCUTS.filter(s => tool.shortcuts[s.name]).map(s => s.label.split(' (')[0].toLowerCase()) : [];
        $('shortcuts-tool-note').textContent = !tool ? 'Abra uma ferramenta para usar os atalhos dela.'
            : available.length ? `Em ${tool.name}: ${available.join(', ')}.` : `${tool.name} não tem atalhos próprios.`;
        help.modal.show();
    };
    const palette = createPalette(buildCommands(tools, { openHelp }), { onPaste: detectPaste });

    // Smart paste: colar fora de um campo sugere a ferramenta certa. Dentro de campos, a colagem é
    // sempre normal; com uma janela aberta, quem decide é ela (a paleta trata a própria busca).
    document.addEventListener('paste', e => {
        if (isTyping(e.target) || openModal() || palette.isOpen()) return;
        const text = e.clipboardData?.getData('text') ?? '';
        if (!text.trim()) return;
        e.preventDefault();
        const suggestions = detectPaste(text);
        if (suggestions.length) palette.openWith(suggestions);
        else showToast('Não reconheci o conteúdo colado. Cole direto no campo da ferramenta.', { icon: 'bi-clipboard-x' });
    });

    $('palette-btn').addEventListener('click', () => palette.open());
    document.querySelectorAll('[data-mod-key]').forEach(el => { el.textContent = `${MOD} K`; });

    document.addEventListener('keydown', e => {
        // Handlers locais (ex.: Enter num campo com data-enter) já trataram a tecla
        if (e.isComposing || e.defaultPrevented) return;
        const mod = IS_MAC ? e.metaKey : e.ctrlKey;
        const key = e.key.toLowerCase();

        if (mod && !e.shiftKey && !e.altKey && key === 'k') {
            e.preventDefault();
            if (palette.isOpen()) palette.close();
            else if (!openModal()) palette.open();
            return;
        }
        // Paleta, ajuda e detalhes da tarefa cuidam do próprio teclado
        if (openModal()) return;

        if (mod && !e.altKey) {
            const shortcut = !e.shiftKey && key === 'enter' ? 'run'
                : e.shiftKey && key === 'c' ? 'copy'
                : e.shiftKey && key === 'backspace' ? 'clear' : null;
            // Ctrl+Shift+C só é desviado quando há o que copiar na ferramenta; fora dela, segue o navegador
            if (shortcut && runToolShortcut(shortcut)) e.preventDefault();
            return;
        }

        if (e.key === '?' && !e.altKey && !isTyping(e.target)) { e.preventDefault(); openHelp(); return; }

        // Esc num campo de ferramenta: sai do campo (o foco volta ao título), sem apagar nada
        if (e.key === 'Escape' && isTyping(e.target) && e.target.closest('.tool-view')) {
            e.target.blur();
            e.target.closest('.tool-view').querySelector('.tool-title')?.focus();
        }
    });
}
