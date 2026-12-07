/* Anti-FOUC: aplica o tema salvo antes da primeira pintura.
   Script clássico e síncrono no <head>, de propósito: um módulo ES rodaria tarde demais. */
document.documentElement.setAttribute('data-bs-theme', localStorage.getItem('dev_theme') || 'dark');
