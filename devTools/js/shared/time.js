// "3d 4h", "2h 15min", "40min", "12s" (sinal ignorado)
export function formatDuration(ms) {
    const s = Math.floor(Math.abs(ms) / 1000);
    const d = Math.floor(s / 86400);
    const h = Math.floor((s % 86400) / 3600);
    const m = Math.floor((s % 3600) / 60);
    if (d) return `${d}d ${h}h`;
    if (h) return `${h}h ${m}min`;
    if (m) return `${m}min`;
    return `${s}s`;
}

// "daqui a 2h 15min" / "há 40min" / "agora"
export function relativeTime(ms) {
    const diff = ms - Date.now();
    if (Math.abs(diff) < 1000) return 'agora';
    return diff > 0 ? `daqui a ${formatDuration(diff)}` : `há ${formatDuration(diff)}`;
}
