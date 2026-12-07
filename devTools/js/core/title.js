// Título da aba com dois donos: o roteador define a base ("JWT · Dev Workstation") e o
// Pomodoro pode prefixar a contagem regressiva. Quem decora o título escuta 'basetitlechange'.
let base = document.title;

export const baseTitle = () => base;

export function setBaseTitle(title) {
    base = title;
    document.title = title;
    document.dispatchEvent(new Event('basetitlechange'));
}
