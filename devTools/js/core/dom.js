import { showToast } from './toast.js';

export const $ = id => document.getElementById(id);

export const pad2 = n => String(n).padStart(2, '0');

// "2026-12-07" no horário local
export const dateStamp = (d = new Date()) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;

// Valor para <input type="datetime-local"> no horário local
export const toDatetimeLocal = (d = new Date()) => `${dateStamp(d)}T${pad2(d.getHours())}:${pad2(d.getMinutes())}`;

// Marca o campo como inválido até o usuário voltar a digitar
export function flagInvalid(input) {
    input.classList.add('is-invalid');
    input.focus();
    input.addEventListener('input', () => input.classList.remove('is-invalid'), { once: true });
}

// Copia e troca o conteúdo do botão por um aviso temporário ("Copiado")
export function copyWithFeedback(btn, text, doneHtml = '<i class="bi bi-check-lg"></i> Copiado', ms = 2000) {
    return navigator.clipboard.writeText(String(text)).then(() => {
        if (!btn.dataset.idleHtml) btn.dataset.idleHtml = btn.innerHTML;
        btn.innerHTML = doneHtml;
        clearTimeout(btn._copyTimer);
        btn._copyTimer = setTimeout(() => { btn.innerHTML = btn.dataset.idleHtml; }, ms);
    }).catch(() => showToast('Não foi possível copiar: o navegador negou acesso à área de transferência.', { type: 'danger' }));
}

/**
 * Liga as ações declaradas no HTML a funções, sem handlers inline (compatível com CSP):
 *   <button data-action="format">   → clique chama actions.format(el, event)
 *   <input data-enter="add">         → Enter chama actions.add(el, event)
 */
export function bindActions(root, actions) {
    const run = (name, el, e) => {
        const fn = actions[name];
        if (!fn) { console.warn(`[DevTools] ação desconhecida: "${name}"`); return false; }
        fn(el, e);
        return true;
    };
    root.addEventListener('click', e => {
        const el = e.target.closest('[data-action]');
        if (el && root.contains(el)) run(el.dataset.action, el, e);
    });
    root.addEventListener('keydown', e => {
        if (e.key !== 'Enter' || e.isComposing) return;
        const el = e.target.closest('[data-enter]');
        if (el && root.contains(el) && run(el.dataset.enter, el, e)) e.preventDefault();
    });
}

// Botão só com ícone, sempre com nome acessível (title + aria-label)
export function iconButton(className, label, icon, onClick) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = className;
    btn.title = label;
    btn.setAttribute('aria-label', label);
    btn.innerHTML = `<i class="bi ${icon}" aria-hidden="true"></i>`;
    btn.addEventListener('click', onClick);
    return btn;
}
