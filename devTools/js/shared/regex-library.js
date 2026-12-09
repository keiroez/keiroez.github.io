// Padrões comuns para inserir com um clique. `flags` (opcional) são as flags sugeridas.
export const REGEX_LIBRARY = [
    { name: 'E-mail',        pattern: String.raw`[\w.%+-]+@[\w-]+(?:\.[\w-]+)+`, flags: 'g' },
    { name: 'UUID',          pattern: String.raw`\b[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\b`, flags: 'gi' },
    { name: 'CPF',           pattern: String.raw`\b\d{3}\.?\d{3}\.?\d{3}-?\d{2}\b`, flags: 'g' },
    { name: 'CNPJ',          pattern: String.raw`\b\d{2}\.?\d{3}\.?\d{3}/?\d{4}-?\d{2}\b`, flags: 'g' },
    { name: 'Data ISO',      pattern: String.raw`(?<ano>\d{4})-(?<mes>0[1-9]|1[0-2])-(?<dia>0[1-9]|[12]\d|3[01])`, flags: 'g' },
    { name: 'Hora HH:MM',    pattern: String.raw`\b(?:[01]\d|2[0-3]):[0-5]\d\b`, flags: 'g' },
    { name: 'URL',           pattern: String.raw`https?://[^\s/$.?#][^\s]*`, flags: 'gi' },
    { name: 'IPv4',          pattern: String.raw`\b(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)\b`, flags: 'g' },
    { name: 'Telefone BR',   pattern: String.raw`\(?\d{2}\)?\s?9?\d{4}-?\d{4}`, flags: 'g' },
    { name: 'CEP',           pattern: String.raw`\b\d{5}-?\d{3}\b`, flags: 'g' },
    { name: 'Cor hexadecimal', pattern: String.raw`#(?:[0-9a-f]{3}){1,2}\b`, flags: 'gi' },
    { name: 'Espaços sobrando', pattern: String.raw`^[ \t]+|[ \t]+$`, flags: 'gm' },
];
