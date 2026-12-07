// Anúncios para leitores de tela.
// Elementos de status das ferramentas (badges, erros, resultados curtos) levam o atributo
// data-announce: quando o texto deles muda ou eles aparecem, o novo texto é lido numa região
// aria-live única. Evita espalhar regiões live (que falham quando o elemento nasce oculto)
// e não exige chamar nada a cada atualização de badge.
//   data-announce           lê só quando o texto muda (badges que se atualizam enquanto se digita)
//   data-announce="always"  lê a cada atualização, mesmo com o mesmo texto (erros: tentar de novo
//                           e falhar igual também precisa de resposta)
let live = null;

export function announce(message) {
    if (!live || !message) return;
    // Limpa antes: repetir a mesma frase (ex.: o mesmo erro de novo) também é anunciado
    live.textContent = '';
    setTimeout(() => { live.textContent = message; }, 60);
}

const isShown = el => el.getClientRects().length > 0 && !el.closest('[hidden], .d-none');
const textOf = el => (el.getAttribute('aria-label') || el.textContent).replace(/\s+/g, ' ').trim();

export function watchAnnouncements(root = document.body) {
    live = document.createElement('div');
    live.id = 'sr-announcer';
    live.className = 'visually-hidden';
    live.setAttribute('aria-live', 'polite');
    live.setAttribute('aria-atomic', 'true');
    document.body.appendChild(live);

    const lastText = new WeakMap();
    const pending = new Set();
    let timer = null;

    // Mudanças em sequência (ex.: os badges de + e − do diff) viram um único anúncio
    const flush = () => {
        const parts = [];
        // Ordem do documento, para a frase seguir a leitura da tela
        [...pending].sort((a, b) => a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1).forEach(el => {
            const text = isShown(el) ? textOf(el) : '';
            const always = el.dataset.announce === 'always';
            if (text && (always || text !== lastText.get(el))) parts.push(text);
            lastText.set(el, text);   // oculto zera: o mesmo erro, ao voltar, é anunciado de novo
        });
        pending.clear();
        if (parts.length) announce(parts.join('. '));
    };

    new MutationObserver(mutations => {
        for (const m of mutations) {
            const node = m.target.nodeType === Node.TEXT_NODE ? m.target.parentElement : m.target;
            const el = node?.closest?.('[data-announce]');
            if (el) pending.add(el);
        }
        if (!pending.size) return;
        clearTimeout(timer);
        timer = setTimeout(flush, 250);
    }).observe(root, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['class', 'style', 'hidden'] });
}
