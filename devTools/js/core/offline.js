// PWA: registra o service worker (sw.js) e conversa com ele.
//   1ª visita: avisa quando o app fica disponível offline
//   visitas seguintes: o worker confere a rede em segundo plano e avisa se houver versão nova
import { showToast } from './toast.js';

export function registerOffline() {
    // file:// e navegadores sem suporte seguem funcionando, só que sem offline
    if (!('serviceWorker' in navigator) || location.protocol === 'file:') return;
    // Em desenvolvimento local o cache serviria arquivos antigos a cada edição: só com ?pwa na URL
    const local = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
    if (local && !new URLSearchParams(location.search).has('pwa')) return;

    const firstInstall = !navigator.serviceWorker.controller;

    navigator.serviceWorker.addEventListener('message', e => {
        if (e.data?.type !== 'update-available') return;
        showToast('Nova versão do Dev Workstation disponível.', {
            type: 'info', icon: 'bi-arrow-repeat', actionLabel: 'Recarregar', onAction: () => location.reload(), delay: 30000,
        });
    });

    navigator.serviceWorker.register('./sw.js', { scope: './' })
        .then(() => navigator.serviceWorker.ready)
        .then(() => {
            if (firstInstall) showToast('Pronto para usar offline: as ferramentas funcionam mesmo sem internet.', { type: 'success', icon: 'bi-wifi-off', delay: 6000 });
        })
        .catch(err => console.warn('[DevTools] modo offline indisponível:', err));
}
