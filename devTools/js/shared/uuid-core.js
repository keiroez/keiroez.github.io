// Geração e decodificação de UUID v4/v7 (RFC 9562), ULID e strings aleatórias.
// Toda aleatoriedade vem de crypto.getRandomValues / crypto.randomUUID.

const HEX = Array.from({ length: 256 }, (_, i) => i.toString(16).padStart(2, '0'));
export const CROCKFORD = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

const randomBytes = n => crypto.getRandomValues(new Uint8Array(n));

function bytesToUuid(b) {
    const h = Array.from(b, x => HEX[x]).join('');
    return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

export const uuidV4 = () => crypto.randomUUID();

// UUID v7: 48 bits de timestamp (ms) + versão 7 + 74 bits aleatórios (variante 10).
// Dentro do mesmo ms, os 12 bits "rand_a" funcionam como contador (RFC 9562 §6.2, método 1),
// o que mantém a ordem lexicográfica crescente em lote.
export function uuidV7Batch(count, now = Date.now()) {
    const out = [];
    let lastMs = -1, counter = 0;
    for (let i = 0; i < count; i++) {
        let ms = now;
        if (ms <= lastMs) {
            ms = lastMs;
            counter++;
            if (counter > 0xfff) { ms = lastMs + 1; counter = 0; }
        } else {
            // Contador inicia em valor aleatório baixo (bit alto 0), deixando folga para incrementos
            const r = randomBytes(2);
            counter = ((r[0] << 8) | r[1]) & 0x7ff;
        }
        lastMs = ms;
        now = ms;
        const b = randomBytes(16);
        // timestamp big-endian em 48 bits (sem usar operadores de 32 bits sobre ms)
        let t = ms;
        for (let k = 5; k >= 0; k--) { b[k] = t % 256; t = Math.floor(t / 256); }
        b[6] = 0x70 | (counter >> 8);
        b[7] = counter & 0xff;
        b[8] = 0x80 | (b[8] & 0x3f);
        out.push(bytesToUuid(b));
    }
    return out;
}

// ULID: 48 bits de timestamp + 80 aleatórios, Crockford base32, 26 caracteres.
// No mesmo ms, o ULID anterior é incrementado em 1 (spec de monotonicidade).
export function ulidBatch(count, now = Date.now()) {
    const out = [];
    let lastMs = -1, rand = null; // rand: 16 símbolos de 5 bits
    for (let i = 0; i < count; i++) {
        let ms = now;
        if (ms <= lastMs && rand) {
            ms = lastMs;
            let k = 15;
            while (k >= 0 && rand[k] === 31) { rand[k] = 0; k--; }
            if (k < 0) { ms = lastMs + 1; rand = randomUlidSymbols(); }
            else rand[k]++;
        } else {
            rand = randomUlidSymbols();
        }
        lastMs = ms;
        now = ms;
        let t = ms, time = '';
        for (let k = 0; k < 10; k++) { time = CROCKFORD[t % 32] + time; t = Math.floor(t / 32); }
        out.push(time + rand.map(s => CROCKFORD[s]).join(''));
    }
    return out;
}

function randomUlidSymbols() {
    return Array.from(randomBytes(16), x => x & 31);
}

// Inteiro uniforme em [0, max) por rejection sampling (sem viés de módulo)
export function randomInt(max) {
    if (!(max >= 1 && max <= 0x100000000)) throw new RangeError('max fora do intervalo');
    if (max === 1) return 0;
    const range = 0x100000000;
    const limit = range - (range % max);
    const buf = new Uint32Array(1);
    do { crypto.getRandomValues(buf); } while (buf[0] >= limit);
    return buf[0] % max;
}

export const CHARSETS = {
    lower:   'abcdefghijklmnopqrstuvwxyz',
    upper:   'ABCDEFGHIJKLMNOPQRSTUVWXYZ',
    digits:  '0123456789',
    symbols: '!@#$%^&*()-_=+[]{};:,.<>?/~',
};
export const AMBIGUOUS = '0O1lI';

// Monta o alfabeto a partir dos conjuntos marcados; [] se nenhum
export function buildAlphabet({ lower, upper, digits, symbols, noAmbiguous }) {
    let s = '';
    if (lower) s += CHARSETS.lower;
    if (upper) s += CHARSETS.upper;
    if (digits) s += CHARSETS.digits;
    if (symbols) s += CHARSETS.symbols;
    if (noAmbiguous) s = [...s].filter(c => !AMBIGUOUS.includes(c)).join('');
    return [...s];
}

// Garante ao menos um caractere de cada conjunto marcado (quando couber no tamanho)
export function randomString(length, opts) {
    const alphabet = buildAlphabet(opts);
    if (!alphabet.length) return '';
    const groups = ['lower', 'upper', 'digits', 'symbols']
        .filter(k => opts[k])
        .map(k => [...CHARSETS[k]].filter(c => !(opts.noAmbiguous && AMBIGUOUS.includes(c))))
        .filter(g => g.length);
    const chars = Array.from({ length }, () => alphabet[randomInt(alphabet.length)]);
    if (length >= groups.length) {
        // posições distintas por Fisher-Yates parcial
        const pos = Array.from({ length }, (_, i) => i);
        groups.forEach((g, gi) => {
            const j = gi + randomInt(length - gi);
            [pos[gi], pos[j]] = [pos[j], pos[gi]];
            chars[pos[gi]] = g[randomInt(g.length)];
        });
    }
    return chars.join('');
}

export const entropyBits = (length, alphabetSize) =>
    alphabetSize > 1 ? length * Math.log2(alphabetSize) : 0;

// Interpreta texto colado: { kind:'uuid', version, variant, ms? } | { kind:'ulid', ms } | null
export function decodeId(text) {
    const s = text.trim();
    const hex = s.replace(/^urn:uuid:/i, '').replace(/[{}]/g, '');
    if (/^[0-9a-f]{8}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{12}$/i.test(hex)) {
        const h = hex.replace(/-/g, '').toLowerCase();
        const version = parseInt(h[12], 16);
        const v = parseInt(h[16], 16);
        const variant = v < 8 ? 'NCS (reservada)' : v < 12 ? 'RFC 9562 (10xx)' : v < 14 ? 'Microsoft (110x)' : 'Reservada (111x)';
        const nil = /^0+$/.test(h), max = /^f+$/.test(h);
        const res = { kind: 'uuid', version: nil ? 'nil' : max ? 'max' : version, variant, canonical: `${h.slice(0,8)}-${h.slice(8,12)}-${h.slice(12,16)}-${h.slice(16,20)}-${h.slice(20)}` };
        if (version === 7 && !nil && !max && v >= 8 && v < 12) res.ms = parseInt(h.slice(0, 12), 16);
        return res;
    }
    if (/^[0-9A-HJKMNP-TV-Z]{26}$/i.test(s)) {
        const u = s.toUpperCase();
        if (CROCKFORD.indexOf(u[0]) > 7) return { kind: 'ulid', overflow: true };
        let ms = 0;
        for (let k = 0; k < 10; k++) ms = ms * 32 + CROCKFORD.indexOf(u[k]);
        return { kind: 'ulid', ms };
    }
    return null;
}
