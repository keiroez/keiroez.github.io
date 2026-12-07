// Base64 / Base64URL com suporte a binário e UTF-8

export function bytesToBase64(bytes) {
    let bin = '';
    const CHUNK = 0x8000; // evita estourar o limite de argumentos do apply
    for (let i = 0; i < bytes.length; i += CHUNK) {
        bin += String.fromCharCode.apply(null, bytes.subarray(i, i + CHUNK));
    }
    return btoa(bin);
}

export function base64ToBytes(b64) {
    const bin = atob(b64.replace(/\s/g, '')); // lança DOMException se inválido
    return Uint8Array.from(bin, c => c.charCodeAt(0));
}

// Base64URL → Base64 padrão com padding
export function b64UrlPad(s) {
    let b64 = s.replace(/-/g, '+').replace(/_/g, '/');
    while (b64.length % 4) b64 += '=';
    return b64;
}

// Decodifica Base64URL preservando acentuação (UTF-8)
export const b64UrlDecode = segment => new TextDecoder('utf-8').decode(base64ToBytes(b64UrlPad(segment)));
