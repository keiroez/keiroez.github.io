// URLs digitadas ou importadas pelo usuário.

// Só http/https: bloqueia javascript: e data: em href. Sem esquema, assume https.
// Devolve a URL normalizada ou null se for inválida.
export function normalizeHttpUrl(raw) {
    const value = String(raw ?? '').trim();
    if (!value) return null;
    const withScheme = /^[a-z][a-z0-9+.-]*:/i.test(value) ? value : `https://${value}`;
    let url;
    try { url = new URL(withScheme); } catch { return null; }
    return ['http:', 'https:'].includes(url.protocol) ? url.href : null;
}

// Rastreadores conhecidos: o badge mostra o nome do serviço em vez de um rótulo fixo.
// Qualquer outro endereço funciona igual, com o nome do domínio.
const TRACKERS = [
    { name: 'GitHub',       icon: 'bi-github',    match: h => h === 'github.com' },
    { name: 'GitLab',       icon: 'bi-gitlab',    match: h => h === 'gitlab.com' || h.startsWith('gitlab.') },
    { name: 'Jira',         icon: 'bi-kanban',    match: h => h.endsWith('.atlassian.net') || h.startsWith('jira.') },
    { name: 'Azure DevOps', icon: 'bi-microsoft', match: h => h === 'dev.azure.com' || h.endsWith('.visualstudio.com') },
    { name: 'Linear',       icon: 'bi-lightning', match: h => h === 'linear.app' },
    { name: 'Trello',       icon: 'bi-trello',    match: h => h === 'trello.com' },
    { name: 'Redmine',      icon: 'bi-bug',       match: h => h.includes('redmine') },
];

// Identificador do item, quando a URL deixa claro: PROJ-123 (Jira, Linear), PR #12, !7 (GitLab MR), #45
function itemId(url) {
    const path = decodeURIComponent(url.pathname);
    const key = (path + url.search).match(/\b([A-Z][A-Z0-9]+-\d+)\b/);
    if (key) return key[1];
    const gh = path.match(/\/(pull|merge_requests|issues)\/(\d+)/);
    if (gh) return gh[1] === 'pull' ? `PR #${gh[2]}` : gh[1] === 'merge_requests' ? `!${gh[2]}` : `#${gh[2]}`;
    const tail = path.match(/\/(\d+)\/?$/);
    return tail ? `#${tail[1]}` : '';
}

// { label, icon } para exibir um link de ticket/issue/PR. url já normalizada.
export function describeTicketLink(href) {
    let url;
    try { url = new URL(href); } catch { return { label: 'Link', icon: 'bi-link-45deg' }; }
    const host = url.hostname.replace(/^www\./, '');
    const tracker = TRACKERS.find(t => t.match(host));
    const id = itemId(url);
    const name = tracker ? tracker.name : host;
    return { label: id ? `${name} ${id}` : name, icon: tracker ? tracker.icon : 'bi-link-45deg' };
}
