// Layout workbench: monta tudo a partir do registro de ferramentas.
//   placement 'workbench' (padrão) → uma view por ferramenta, aberta por rota (#/<id>)
//   placement 'home'                → widget na página "Hoje" (#/)
//   placement 'navbar'              → widget compacto na barra superior
// As views são montadas uma única vez e só trocam de visibilidade: o que foi digitado numa
// ferramenta continua lá ao voltar para ela.
import { bindActions } from './dom.js';
import { setBaseTitle } from './title.js';

const APP_TITLE = 'Dev Workstation';

export const viewId  = toolId => `mod-${toolId}`;            // ids/chaves mantidos das versões anteriores
export const hideKey = toolId => `hide_${viewId(toolId)}`;
export const placementOf = tool => tool.placement || 'workbench';

const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// ── MONTAGEM DOS PAINÉIS ──────────────────────────────────────────
function headerHtml(tool, level) {
    const info = tool.info ? `
        <button type="button" class="btn btn-sm tool-info ms-auto" data-bs-toggle="tooltip" data-bs-placement="bottom"
            data-bs-title="${esc(tool.info)}" aria-label="Sobre ${esc(tool.name)}">
            <i class="bi bi-info-circle" aria-hidden="true"></i>
        </button>` : '';
    return `
        <div class="card-header tool-header">
            <i class="bi ${tool.icon} tool-icon" aria-hidden="true"></i>
            <h${level} class="tool-title" tabindex="-1">${esc(tool.name)}</h${level}>${info}
        </div>`;
}

function buildPanel(tool, { tag, level, className }) {
    const el = document.createElement(tag);
    el.className = `card tool-panel ${className}`;
    el.id = viewId(tool.id);
    el.dataset.tool = tool.id;
    el.dataset.category = tool.category;
    el.innerHTML = headerHtml(tool, level)
        + `<div class="card-body ${tool.bodyClass || 'd-flex flex-column gap-2'}">${tool.template}</div>`;
    return el;
}

function buildNavbarWidget(tool) {
    const el = document.createElement('div');
    el.className = 'navbar-widget';
    el.id = viewId(tool.id);
    el.dataset.tool = tool.id;
    el.dataset.category = tool.category;
    el.innerHTML = tool.template;
    return el;
}

// Falha numa ferramenta fica contida no próprio painel
function initTool(tool, el) {
    try {
        if (tool.actions) bindActions(el, tool.actions);
        tool.init?.(el);
    } catch (err) {
        console.error(`[DevTools] falha ao iniciar "${tool.id}"`, err);
        const target = el.querySelector('.card-body') || el;
        target.innerHTML = '<div class="alert alert-danger tool-error mb-0"><i class="bi bi-bug-fill me-1" aria-hidden="true"></i></div>';
        target.firstChild.append(`${tool.name} não carregou: ${err.message}`);
    }
}

// ── BARRA LATERAL ─────────────────────────────────────────────────
function buildSidebarWidgetSection(tool) {
    const { title, href } = tool.sidebar;
    const section = document.createElement('section');
    section.className = 'sidebar-section';
    section.dataset.sidebarFor = tool.id;
    section.dataset.category = tool.category;
    section.innerHTML = `
        <a class="sidebar-heading sidebar-heading-link" href="${esc(href)}" data-route="${href === '#/' ? '' : esc(tool.id)}">
            <i class="bi ${tool.icon}" aria-hidden="true"></i><span>${esc(title)}</span>
            <span class="badge rounded-pill sidebar-badge ms-auto d-none"></span>
        </a>
        <div class="sidebar-slot"></div>`;
    return section;
}

function buildSidebar(nav, tools, categories) {
    const widgets = tools.filter(t => t.sidebar);
    const top    = widgets.filter(t => t.sidebar.position !== 'bottom');
    const bottom = widgets.filter(t => t.sidebar.position === 'bottom');

    top.forEach(t => nav.appendChild(buildSidebarWidgetSection(t)));

    Object.entries(categories).forEach(([catId, cat]) => {
        const items = tools.filter(t => t.category === catId && placementOf(t) === 'workbench');
        if (!items.length) return;
        const section = document.createElement('section');
        section.className = 'sidebar-section';
        section.dataset.category = catId;
        section.innerHTML = `<h2 class="sidebar-heading"><span class="sidebar-dot" aria-hidden="true"></span>${esc(cat.name)}</h2>`;
        const ul = document.createElement('ul');
        ul.className = 'list-unstyled mb-0';
        items.forEach(t => {
            const li = document.createElement('li');
            li.dataset.sidebarFor = t.id;
            li.innerHTML = `<a class="sidebar-link" href="#/${esc(t.id)}" data-route="${esc(t.id)}">
                <i class="bi ${t.icon}" aria-hidden="true"></i><span>${esc(t.name)}</span></a>`;
            ul.appendChild(li);
        });
        section.appendChild(ul);
        nav.appendChild(section);
    });

    bottom.forEach(t => nav.appendChild(buildSidebarWidgetSection(t)));

    // Cada ferramenta com bloco na lateral recebe o próprio espaço e o badge do título
    widgets.forEach(t => {
        const section = nav.querySelector(`[data-sidebar-for="${t.id}"]`);
        try {
            t.sidebar.render({ slot: section.querySelector('.sidebar-slot'), badge: section.querySelector('.sidebar-badge') });
        } catch (err) {
            console.error(`[DevTools] falha na barra lateral de "${t.id}"`, err);
        }
    });
}

// ── VISIBILIDADE (menu ⚙) ─────────────────────────────────────────
function setHidden(tool, hidden) {
    localStorage.setItem(hideKey(tool.id), hidden);
    const chk = $(`chk-${tool.id}`);
    if (chk) chk.checked = !hidden;

    // Widgets somem da tela; ferramentas somem da lateral (o link direto #/<id> continua valendo)
    if (placementOf(tool) !== 'workbench') $(viewId(tool.id))?.classList.toggle('d-none', hidden);
    document.querySelectorAll(`#sidebar-nav [data-sidebar-for="${tool.id}"]`).forEach(el => el.classList.toggle('d-none', hidden));

    // Categoria sem nenhuma ferramenta visível some inteira
    document.querySelectorAll('#sidebar-nav .sidebar-section[data-category]').forEach(section => {
        const items = section.querySelectorAll('li[data-sidebar-for]');
        if (items.length) section.classList.toggle('d-none', [...items].every(li => li.classList.contains('d-none')));
    });
}

function buildVisibilityMenu(list, tools) {
    tools.filter(t => !t.fixed).forEach(tool => {
        const li = document.createElement('li');
        li.innerHTML = `
            <div class="form-check form-switch dropdown-item-text py-1">
                <input class="form-check-input" type="checkbox" id="chk-${esc(tool.id)}" checked>
                <label class="form-check-label" for="chk-${esc(tool.id)}">${esc(tool.name)}</label>
            </div>`;
        li.querySelector('input').addEventListener('change', e => setHidden(tool, !e.target.checked));
        list.appendChild(li);
    });
}

// ── ROTEAMENTO POR HASH ───────────────────────────────────────────
// Só o id da ferramenta vai na URL: nenhum dado digitado é refletido nela.
const routeId = () => (location.hash.match(/^#\/([\w-]+)/) || [])[1] || '';

let mountedTools = [];

// Ferramenta da rota atual (null na página "Hoje")
export function activeRouteTool() {
    const tool = mountedTools.find(t => t.id === routeId());
    return tool && placementOf(tool) === 'workbench' ? tool : null;
}

// Navega para uma rota e, depois que o roteador trocou a view e moveu o foco, roda `then`
// (ex.: focar um campo). Se já estiver na rota, roda na hora.
export function goTo(route, then) {
    const target = route.replace(/^#?\/?/, '');
    if (routeId() === target) { if (then) then(); else showRoute(mountedTools, { moveFocus: true }); return; }
    if (then) window.addEventListener('hashchange', () => then(), { once: true });
    location.hash = `#/${target}`;
}

function showRoute(tools, { moveFocus }) {
    const id = routeId();
    const tool = tools.find(t => t.id === id);
    const active = tool && placementOf(tool) === 'workbench' ? tool : null;

    $('view-home').hidden = !!active;
    tools.filter(t => placementOf(t) === 'workbench').forEach(t => { $(viewId(t.id)).hidden = t !== active; });

    document.querySelectorAll('#sidebar-nav [data-route]').forEach(a => {
        const current = active ? a.dataset.route === active.id : a.dataset.route === '';
        if (current) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });

    setBaseTitle(active ? `${active.name} · ${APP_TITLE}` : `Hoje · ${APP_TITLE}`);

    // No celular a lateral é um offcanvas: fecha ao navegar
    window.bootstrap?.Offcanvas.getInstance($('sidebar'))?.hide();

    if (!moveFocus) return;
    // #/<widget-da-home> abre a Hoje já no widget; nos demais casos o foco vai para o título da view
    const target = active ? $(viewId(active.id)) : tool && placementOf(tool) === 'home' ? $(viewId(tool.id)) : $('view-home');
    if (!target || target.classList.contains('d-none')) return;
    if (target === $('view-home') || active) window.scrollTo(0, 0); else target.scrollIntoView({ block: 'start' });
    target.querySelector('.tool-title, .home-title')?.focus({ preventScroll: true });
}

export function mountWorkbench({ tools, categories }) {
    mountedTools = tools;
    tools.forEach(tool => {
        const placement = placementOf(tool);
        let el;
        if (placement === 'navbar') {
            el = buildNavbarWidget(tool);
            $('navbar-widgets').appendChild(el);
        } else if (placement === 'home') {
            el = buildPanel(tool, { tag: 'section', level: 2, className: 'home-widget' });
            $('home-grid').appendChild(el);
        } else {
            el = buildPanel(tool, { tag: 'section', level: 1, className: 'tool-view' });
            el.hidden = true;
            $('views').appendChild(el);
        }
        initTool(tool, el);
    });

    buildSidebar($('sidebar-nav'), tools, categories);
    buildVisibilityMenu($('visibility-list'), tools);
    tools.forEach(tool => {
        if (!tool.fixed && localStorage.getItem(hideKey(tool.id)) === 'true') setHidden(tool, true);
    });

    document.querySelectorAll('[data-bs-toggle="tooltip"]').forEach(el => new bootstrap.Tooltip(el));

    showRoute(tools, { moveFocus: false });
    window.addEventListener('hashchange', () => {
        // Âncoras comuns (ex.: o link "Pular para o conteúdo") não são rotas: mantêm a view atual
        if (location.hash && !location.hash.startsWith('#/')) return;
        showRoute(tools, { moveFocus: true });
    });
}
