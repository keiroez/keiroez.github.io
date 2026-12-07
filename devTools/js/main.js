// Ponto de entrada (módulo ES). Módulos rodam depois do parse do HTML: o DOM já existe.
import { TOOLS, CATEGORIES } from './registry.js';
import { applyTheme, currentTheme, toggleTheme } from './core/theme.js';
import { mountWorkbench } from './core/workbench.js';
import { initKeyboard } from './core/keyboard.js';
import { watchAnnouncements } from './core/announce.js';
import { initPersistence, clearToolState } from './core/persist.js';
import { registerOffline } from './core/offline.js';
import { exportBackup, importBackup, resetApp } from './core/backup.js';

// A ordem dos cards deixou de existir com o layout workbench
localStorage.removeItem('card_order');

applyTheme(currentTheme());
mountWorkbench({ tools: TOOLS, categories: CATEGORIES });
initPersistence(TOOLS);
initKeyboard(TOOLS);
watchAnnouncements(document.getElementById('workspace'));
registerOffline();

// Data por extenso no título da página "Hoje"
const today = new Date().toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' });
document.getElementById('home-date').textContent = today;

// ── NAVBAR ────────────────────────────────────────────────────────
const importInput = document.getElementById('import-file');
document.getElementById('btn-export').addEventListener('click', () => exportBackup(TOOLS));
document.getElementById('btn-import').addEventListener('click', () => importInput.click());
importInput.addEventListener('change', () => {
    importBackup(importInput.files[0], TOOLS);
    importInput.value = '';
});
document.getElementById('btn-clear-tools').addEventListener('click', () => clearToolState(TOOLS));
document.getElementById('btn-reset').addEventListener('click', resetApp);
document.getElementById('theme-toggle-btn').addEventListener('click', toggleTheme);
