// Documentos brasileiros: dígitos verificadores de CPF e CNPJ (numérico e alfanumérico).
// Usado pelo Gerador BR e pela detecção do que foi colado (smart paste).

// CPF: 9 dígitos base + 2 verificadores (pesos 10..2 e 11..2)
export function cpfCheckDigits(base) {
    const calc = (arr, weight) => {
        const sum = arr.reduce((acc, d, i) => acc + d * (weight - i), 0);
        const r = (sum * 10) % 11;
        return r === 10 ? 0 : r;
    };
    const d1 = calc(base, 10);
    return [d1, calc([...base, d1], 11)];
}

// CNPJ: 12 posições base + 2 verificadores. Recebe valores numéricos já convertidos:
// no CNPJ alfanumérico (IN RFB 2.229/2024, emitido desde jul/2026) cada caractere vale
// seu código ASCII − 48 ('0'..'9' → 0..9, 'A' → 17 … 'Z' → 42). Para dígitos o resultado
// é o mesmo do CNPJ numérico tradicional, então um único cálculo serve aos dois.
export const CNPJ_ALNUM = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';
export const cnpjCharValues = str => [...str].map(c => c.charCodeAt(0) - 48);

export function cnpjCheckDigits(base) {
    const W1 = [5,4,3,2,9,8,7,6,5,4,3,2];
    const W2 = [6,5,4,3,2,9,8,7,6,5,4,3,2];
    const calc = (arr, w) => {
        const r = arr.reduce((acc, d, i) => acc + d * w[i], 0) % 11;
        return r < 2 ? 0 : 11 - r;
    };
    const d1 = calc(base, W1);
    return [d1, calc([...base, d1], W2)];
}

export function isValidCpf(value) {
    const d = String(value).replace(/\D/g, '');
    if (d.length !== 11 || /^(\d)\1{10}$/.test(d)) return false;
    const n = d.split('').map(Number);
    const [d1, d2] = cpfCheckDigits(n.slice(0, 9));
    return d1 === n[9] && d2 === n[10];
}

// Aceita CNPJ numérico ou alfanumérico, com ou sem máscara
export const normalizeCnpj = value => String(value).toUpperCase().replace(/[^0-9A-Z]/g, '');

export function isValidCnpj(value) {
    const c = normalizeCnpj(value);
    if (!/^[0-9A-Z]{12}\d{2}$/.test(c) || /^(.)\1{13}$/.test(c)) return false;
    const [d1, d2] = cnpjCheckDigits(cnpjCharValues(c.slice(0, 12)));
    return d1 === +c[12] && d2 === +c[13];
}

export const maskCnpj = raw => raw.replace(/^(\w{2})(\w{3})(\w{3})(\w{4})(\d{2})$/, '$1.$2.$3/$4-$5');
