import { $ } from '../js/core/dom.js';

const KEY = 'dev_notes';

const template = `
    <textarea id="scratchpad" class="form-control form-control-sm editor-mid"
        placeholder="Rascunhos temporários salvos automaticamente..." aria-label="Notas rápidas"></textarea>`;

export default {
    id: 'notes',
    name: 'Notas Rápidas',
    icon: 'bi-sticky',
    category: 'contexto',
    keywords: 'rascunho scratchpad',
    placement: 'home',
    bodyClass: 'd-flex flex-column',
    storageKeys: [KEY],
    template,
    init() {
        const pad = $('scratchpad');
        pad.value = localStorage.getItem(KEY) || '';
        pad.addEventListener('input', () => localStorage.setItem(KEY, pad.value));
    },
};
