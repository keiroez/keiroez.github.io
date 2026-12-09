// ─────────────────────────────────────────────────────────────────
// REGISTRO DE FERRAMENTAS — fonte única de verdade
//
// Para adicionar uma ferramenta: crie tools/<id>.js e inclua-a em TOOLS.
// A view, a barra lateral, o menu de visibilidade, a rota #/<id> e o backup são gerados daqui.
//
// Contrato de cada ferramenta (export default):
//   id          string   identificador estável: rota #/<id>, elemento "mod-<id>", chave hide_mod-<id>
//   name        string   título da view, da barra lateral e do menu
//   icon        string   classe do Bootstrap Icons (ex.: 'bi-braces')
//   category    string   uma das chaves de CATEGORIES (define a cor de acento)
//   placement?  string   'workbench' (padrão: view própria com rota) | 'home' (widget da página
//                        "Hoje") | 'navbar' (widget compacto na barra superior, sem header)
//   info?       string   texto do ⓘ no header (avisos que antes ocupavam espaço fixo)
//   bodyClass?  string   classes do corpo (padrão: 'd-flex flex-column gap-2')
//   fixed?      boolean  não pode ser ocultado
//   storageKeys? string[] chaves do localStorage incluídas no backup
//   template    string   HTML do corpo (sem handlers inline: a CSP bloqueia)
//   actions?    object   { nome: (el, event) => … } ligadas a data-action / data-enter
//   init?       (el) => void  chamado uma vez, depois que o painel entra no DOM
//   shortcuts?  { run?, copy?, clear? } seletores CSS dentro da view para Ctrl+Enter,
//                        Ctrl+Shift+C e Ctrl+Shift+Backspace (botão é clicado; campo é copiado)
//   keywords?   string   termos extras para a busca da paleta (Ctrl+K)
//   persist?    string[] ids dos campos cujo conteúdo sobrevive ao recarregar (chave state_<id>)
//   ephemeral?  string   para ferramentas com dados sensíveis: não salva nada; o texto explica o quê
//   sidebar?    { position: 'top'|'bottom', title, href, render({ slot, badge }) }
//                        bloco próprio na barra lateral (ex.: tarefas pendentes, links)
// ─────────────────────────────────────────────────────────────────
import tasks from '../tools/tasks.js';
import pomodoro from '../tools/pomodoro.js';
import notes from '../tools/notes.js';
import links from '../tools/links.js';
import json from '../tools/json.js';
import diff from '../tools/diff.js';
import jwt from '../tools/jwt.js';
import encode from '../tools/encode.js';
import base64pdf from '../tools/base64pdf.js';
import timestamp from '../tools/timestamp.js';
import fake from '../tools/fake.js';
import regex from '../tools/regex.js';
import cron from '../tools/cron.js';
import uuid from '../tools/uuid.js';
import api from '../tools/api.js';

// No máximo 4 cores de acento, uma por categoria de ferramenta; "contexto" é neutro.
// As cores ficam em css/app.css (--accent-<categoria>), com variantes para tema claro e escuro.
export const CATEGORIES = {
    contexto:    { name: 'Contexto do dia' },
    formatar:    { name: 'Formatar & Comparar' },
    decodificar: { name: 'Decodificar' },
    gerar:       { name: 'Gerar' },
    rede:        { name: 'Rede' },
};

// Dentro de cada categoria, a barra lateral segue esta ordem
export const TOOLS = [
    tasks, pomodoro, notes, links,
    json, regex, diff,
    jwt, encode, base64pdf, timestamp, cron,
    fake, uuid,
    api,
];

// Pega erros de digitação no registro logo no carregamento, em vez de uma view quebrada
const REQUIRED = ['id', 'name', 'icon', 'category', 'template'];
const PLACEMENTS = ['workbench', 'home', 'navbar'];
const seen = new Set();
for (const tool of TOOLS) {
    const missing = REQUIRED.filter(k => !tool[k]);
    if (missing.length) console.error(`[DevTools] ferramenta "${tool.id ?? '?'}" sem: ${missing.join(', ')}`);
    if (!CATEGORIES[tool.category]) console.error(`[DevTools] "${tool.id}" com categoria desconhecida: ${tool.category}`);
    if (tool.placement && !PLACEMENTS.includes(tool.placement)) console.error(`[DevTools] "${tool.id}" com placement inválido: ${tool.placement}`);
    if (!/^[\w-]+$/.test(tool.id)) console.error(`[DevTools] id inválido para rota: ${tool.id}`);
    if (seen.has(tool.id)) console.error(`[DevTools] id duplicado no registro: ${tool.id}`);
    seen.add(tool.id);
}
