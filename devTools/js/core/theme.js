export const THEME_KEY = 'dev_theme';

export const currentTheme = () => document.documentElement.getAttribute('data-bs-theme') || 'dark';

export function applyTheme(theme) {
    document.documentElement.setAttribute('data-bs-theme', theme);
    localStorage.setItem(THEME_KEY, theme);
    const btn = document.getElementById('theme-toggle-btn');
    if (!btn) return;
    const label = theme === 'dark' ? 'Modo claro' : 'Modo escuro';
    btn.innerHTML = theme === 'dark' ? '<i class="bi bi-sun-fill"></i>' : '<i class="bi bi-moon-stars-fill"></i>';
    btn.title = label;
    btn.setAttribute('aria-label', label);
}

export function toggleTheme() {
    applyTheme(currentTheme() === 'dark' ? 'light' : 'dark');
}
