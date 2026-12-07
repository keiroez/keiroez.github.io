// Editor chave-valor (params, headers, variáveis): cada linha tem liga/desliga, nome, valor e remover.
// Sempre há uma linha vazia no fim; digitar nela cria a próxima.
//
//   const ed = kvEditor(container, { noun: 'header', keyPlaceholder, valuePlaceholder, onChange })
//   ed.rows()        → [[nome, valor, ligado], …] sem a linha vazia
//   ed.pairs()       → [[nome, valor], …] só as ligadas e com nome
//   ed.set(rows)     substitui tudo (não chama onChange)
import { iconButton } from '../core/dom.js';

export function kvEditor(container, { noun, keyPlaceholder = 'nome', valuePlaceholder = 'valor', onChange = () => {}, secret } = {}) {
    container.classList.add('kv-editor');
    const list = document.createElement('div');
    list.className = 'kv-rows';
    container.append(list);

    const rowsEls = () => [...list.children];
    const isBlank = row => !row.querySelector('.kv-key').value && !row.querySelector('.kv-value').value;

    // Nomes acessíveis com o número da linha: "Nome do header 2"
    function relabel() {
        rowsEls().forEach((row, i) => {
            const n = i + 1;
            row.querySelector('.kv-on').setAttribute('aria-label', `Usar ${noun} ${n}`);
            row.querySelector('.kv-key').setAttribute('aria-label', `Nome do ${noun} ${n}`);
            row.querySelector('.kv-value').setAttribute('aria-label', `Valor do ${noun} ${n}`);
            const del = row.querySelector('.kv-del');
            del.title = `Remover ${noun} ${n}`;
            del.setAttribute('aria-label', del.title);
        });
    }

    // Valor de nome sensível (token, senha…) aparece mascarado até receber foco
    function markSecret(row) {
        if (!secret) return;
        const value = row.querySelector('.kv-value');
        const sensitive = secret(row.querySelector('.kv-key').value);
        row.classList.toggle('kv-secret', sensitive);
        if (document.activeElement !== value) value.type = sensitive ? 'password' : 'text';
    }

    function addRow([k = '', v = '', on = true] = []) {
        const row = document.createElement('div');
        row.className = 'kv-row';
        const check = Object.assign(document.createElement('input'), { type: 'checkbox', className: 'form-check-input kv-on', checked: on });
        const key = Object.assign(document.createElement('input'), {
            type: 'text', className: 'form-control form-control-sm font-monospace kv-key', value: k, placeholder: keyPlaceholder, spellcheck: false, autocomplete: 'off',
        });
        const value = Object.assign(document.createElement('input'), {
            type: 'text', className: 'form-control form-control-sm font-monospace kv-value', value: v, placeholder: valuePlaceholder, spellcheck: false, autocomplete: 'off',
        });
        const del = iconButton('btn btn-sm btn-link text-body-secondary kv-del', 'Remover', 'bi-x-lg', () => {
            const next = row.nextElementSibling || row.previousElementSibling;
            const wasBlank = isBlank(row);
            if (row === list.lastElementChild && wasBlank) return;   // a linha vazia do fim fica
            row.remove();
            relabel();
            next?.querySelector('.kv-key')?.focus();
            if (!wasBlank) onChange();
        });
        row.append(check, key, value, del);
        list.append(row);
        markSecret(row);
        return row;
    }

    function ensureTrailingBlank() {
        const last = list.lastElementChild;
        if (!last || !isBlank(last)) { addRow(); relabel(); }
    }

    list.addEventListener('input', e => {
        const row = e.target.closest('.kv-row');
        if (e.target.classList.contains('kv-key')) markSecret(row);
        // Linha nova ligada por padrão; ligar/desligar a vazia não conta
        ensureTrailingBlank();
        onChange();
    });
    list.addEventListener('change', e => { if (e.target.classList.contains('kv-on')) onChange(); });
    list.addEventListener('focusin', e => { if (e.target.classList.contains('kv-value')) e.target.type = 'text'; });
    list.addEventListener('focusout', e => { if (e.target.classList.contains('kv-value')) markSecret(e.target.closest('.kv-row')); });

    const api = {
        rows: () => rowsEls().filter(r => !isBlank(r)).map(r => [r.querySelector('.kv-key').value, r.querySelector('.kv-value').value, r.querySelector('.kv-on').checked]),
        pairs: () => api.rows().filter(([k, , on]) => on && k.trim()).map(([k, v]) => [k.trim(), v]),
        set(rows) {
            list.replaceChildren();
            rows.forEach(addRow);
            addRow();
            relabel();
        },
        // Quantas linhas ligadas: vai no rótulo da aba ("Headers 3")
        count: () => api.pairs().length,
    };
    api.set([]);
    return api;
}
