// Leitura/escrita de JSON no localStorage. Um valor corrompido não derruba a ferramenta:
// volta ao padrão.
export function loadJSON(key, fallback) {
    try {
        const value = JSON.parse(localStorage.getItem(key));
        return value ?? fallback;
    } catch {
        return fallback;
    }
}

export function saveJSON(key, value) {
    localStorage.setItem(key, JSON.stringify(value));
}
