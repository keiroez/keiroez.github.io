// Ponto de entrada (módulo ES). Módulos rodam depois do parse do HTML: o DOM já existe.
import { TOOLS } from './registry.js';
import { applyTheme, currentTheme, toggleTheme } from './core/theme.js';
import { mountDashboard } from './core/dashboard.js';
import { exportBackup, importBackup, resetApp } from './core/backup.js';

applyTheme(currentTheme());

mountDashboard({
    grid: document.getElementById('dashboard-grid'),
    menu: document.getElementById('module-menu'),
    tools: TOOLS,
});

// ── NAVBAR ────────────────────────────────────────────────────────
const importInput = document.getElementById('import-file');
document.getElementById('btn-export').addEventListener('click', () => exportBackup(TOOLS));
document.getElementById('btn-import').addEventListener('click', () => importInput.click());
importInput.addEventListener('change', () => {
    importBackup(importInput.files[0], TOOLS);
    importInput.value = '';
});
document.getElementById('btn-reset').addEventListener('click', resetApp);
document.getElementById('theme-toggle-btn').addEventListener('click', toggleTheme);
