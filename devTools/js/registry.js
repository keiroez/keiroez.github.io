// ─────────────────────────────────────────────────────────────────
// REGISTRO DE FERRAMENTAS — fonte única de verdade
//
// Para adicionar uma ferramenta: crie tools/<id>.js e inclua-a em TOOLS.
// O card, o menu "Gerenciar Módulos" e o backup são gerados daqui.
//
// Contrato de cada ferramenta (export default):
//   id          string   identificador estável (vira o id "mod-<id>" e as chaves hide_mod-<id>)
//   name        string   título do card e do menu
//   icon        string   classe do Bootstrap Icons (ex.: 'bi-braces')
//   category    string   uma das chaves de CATEGORIES
//   width       string   'quarter' | 'third' | 'half' (largura no grid em telas grandes)
//   header      string   classes do header do card
//   bodyClass?  string   classes do corpo do card (padrão: 'd-flex flex-column gap-2')
//   fixed?      boolean  não pode ser ocultado
//   storageKeys? string[] chaves do localStorage incluídas no backup
//   template    string   HTML do corpo do card (sem handlers inline)
//   actions?    object   { nome: (el, event) => … } ligadas a data-action / data-enter
//   init?       (cardEl) => void  chamado uma vez, depois que o card entra no DOM
// ─────────────────────────────────────────────────────────────────
import tasks from '../tools/tasks.js';
import pomodoro from '../tools/pomodoro.js';
import json from '../tools/json.js';
import notes from '../tools/notes.js';
import timestamp from '../tools/timestamp.js';
import api from '../tools/api.js';
import base64pdf from '../tools/base64pdf.js';
import jwt from '../tools/jwt.js';
import diff from '../tools/diff.js';
import fake from '../tools/fake.js';
import encode from '../tools/encode.js';
import links from '../tools/links.js';

export const CATEGORIES = {
    contexto:    { name: 'Contexto do dia' },
    formatar:    { name: 'Formatar & Comparar' },
    decodificar: { name: 'Decodificar' },
    gerar:       { name: 'Gerar' },
    rede:        { name: 'Rede' },
};

// A ordem aqui é a ordem padrão dos cards
export const TOOLS = [
    tasks, pomodoro, json, notes, timestamp,
    api, base64pdf, jwt, diff,
    fake, encode, links,
];

// Pega erros de digitação no registro logo no carregamento, em vez de um card quebrado
const REQUIRED = ['id', 'name', 'icon', 'category', 'width', 'header', 'template'];
const seen = new Set();
for (const tool of TOOLS) {
    const missing = REQUIRED.filter(k => !tool[k]);
    if (missing.length) console.error(`[DevTools] ferramenta "${tool.id ?? '?'}" sem: ${missing.join(', ')}`);
    if (!CATEGORIES[tool.category]) console.error(`[DevTools] "${tool.id}" com categoria desconhecida: ${tool.category}`);
    if (seen.has(tool.id)) console.error(`[DevTools] id duplicado no registro: ${tool.id}`);
    seen.add(tool.id);
}
