import { showToast } from './toast.js';
import { dateStamp } from './dom.js';
import { THEME_KEY } from './theme.js';
import { hideKey } from './workbench.js';
import { stateKey } from './persist.js';

// Chaves cobertas pelo backup: as do app + as que cada ferramenta declara no registro
export function backupKeys(tools) {
    return [
        THEME_KEY,
        ...tools.flatMap(t => t.storageKeys || []),
        ...tools.filter(t => !t.fixed).map(t => hideKey(t.id)),
        ...tools.filter(t => t.persist?.length).map(t => stateKey(t.id)),
    ];
}

export function exportBackup(tools) {
    const data = {};
    backupKeys(tools).forEach(k => { const v = localStorage.getItem(k); if (v !== null) data[k] = v; });

    const payload = JSON.stringify({ version: 1, exportedAt: new Date().toISOString(), data }, null, 2);
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([payload], { type: 'application/json' }));
    a.download = `dev-dashboard-${dateStamp()}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
}

export function importBackup(file, tools) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = e => {
        try {
            const backup = JSON.parse(e.target.result);
            if (!backup.version || !backup.data || typeof backup.data !== 'object') throw new Error('Formato de arquivo inválido.');
            const exportDate = new Date(backup.exportedAt).toLocaleString('pt-BR');
            if (!confirm(`Restaurar backup de ${exportDate}?\n\nIsso sobrescreverá o estado atual do dashboard.`)) return;
            // Só restaura chaves conhecidas: um arquivo adulterado não injeta nada além disso
            const allowed = new Set(backupKeys(tools));
            Object.entries(backup.data).forEach(([k, v]) => {
                if (allowed.has(k) && typeof v === 'string') localStorage.setItem(k, v);
            });
            location.reload();
        } catch (err) {
            showToast(`Erro ao importar backup: ${err.message}`, { type: 'danger', delay: 8000 });
        }
    };
    reader.readAsText(file);
}

export function resetApp() {
    if (!confirm('Resetar o dashboard?\n\nTodos os dados serão apagados:\n• Tarefas (e suas subtarefas)\n• Notas\n• Links rápidos\n• Ferramentas ocultas\n• Conteúdo salvo nas ferramentas (JSON, Diff, Encoder)\n• Histórico da API\n\nO tema atual será mantido.')) return;
    const theme = localStorage.getItem(THEME_KEY);
    localStorage.clear();
    if (theme) localStorage.setItem(THEME_KEY, theme);
    location.reload();
}
