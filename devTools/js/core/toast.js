// Substitui alert(): não bloqueia a página e aceita uma ação (ex.: "Desfazer")
const TOAST_ICONS = {
    success: 'bi-check-circle-fill', danger: 'bi-x-circle-fill',
    warning: 'bi-exclamation-triangle-fill', info: 'bi-info-circle-fill', secondary: 'bi-info-circle',
};

export function showToast(message, { type = 'secondary', icon, actionLabel, onAction, delay = 5000 } = {}) {
    const el = document.createElement('div');
    el.className = `toast app-toast toast-${type}`;
    el.setAttribute('role', type === 'danger' ? 'alert' : 'status');

    const row = document.createElement('div');
    row.className = 'd-flex align-items-center';

    const body = document.createElement('div');
    body.className = 'toast-body d-flex align-items-center gap-2 flex-grow-1';
    const i = document.createElement('i');
    i.className = `bi ${icon || TOAST_ICONS[type] || TOAST_ICONS.secondary} toast-icon`;
    i.setAttribute('aria-hidden', 'true');
    const text = document.createElement('span');
    text.textContent = message;
    body.append(i, text);
    row.appendChild(body);

    const toast = new bootstrap.Toast(el, { delay, autohide: delay > 0 });

    if (actionLabel && onAction) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'btn btn-sm btn-link fw-semibold text-decoration-none flex-shrink-0';
        btn.textContent = actionLabel;
        btn.addEventListener('click', () => { onAction(); toast.hide(); });
        row.appendChild(btn);
    }

    const close = document.createElement('button');
    close.type = 'button';
    close.className = 'btn-close me-2 flex-shrink-0';
    close.setAttribute('aria-label', 'Fechar');
    close.addEventListener('click', () => toast.hide());
    row.appendChild(close);

    el.appendChild(row);
    document.getElementById('toast-container').appendChild(el);
    el.addEventListener('hidden.bs.toast', () => el.remove());
    toast.show();
    return toast;
}

// Toast padrão de exclusão com "Desfazer"
export function toastUndo(message, undo) {
    showToast(message, { type: 'secondary', icon: 'bi-trash3', actionLabel: 'Desfazer', onAction: undo, delay: 6000 });
}
