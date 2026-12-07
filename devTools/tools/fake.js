import { $, copyWithFeedback, pad2 } from '../js/core/dom.js';

const template = `
    <div class="d-flex gap-2 align-items-center flex-wrap">
        <button type="button" data-action="generate" class="btn btn-sm btn-fake">
            <i class="bi bi-shuffle me-1" aria-hidden="true"></i>Gerar tudo
        </button>
        <div class="form-check form-switch ms-auto">
            <input class="form-check-input" type="checkbox" id="fake-mask" checked>
            <label class="form-check-label small" for="fake-mask">Com máscara</label>
        </div>
    </div>

    <table class="fake-table"><tbody id="fake-rows"></tbody></table>

    <hr class="my-1">

    <label class="form-label small fw-semibold mb-1" for="fake-validate-input">
        <i class="bi bi-patch-check me-1" aria-hidden="true"></i>Validar CPF / CNPJ
    </label>
    <input type="text" id="fake-validate-input" class="form-control form-control-sm font-monospace"
        placeholder="CPF, CNPJ numérico ou alfanumérico...">
    <div id="fake-validate-result" class="small">&nbsp;</div>

    <div class="alert alert-warning py-1 px-2 mb-0 small mt-auto">
        <i class="bi bi-exclamation-triangle-fill me-1" aria-hidden="true"></i>
        Dados fictícios para <strong>testes</strong>. Números válidos no dígito verificador, mas sem vínculo com pessoas ou empresas reais.
    </div>`;

const FAKE_FIRST = ['Ana','Bruno','Carla','Diego','Eduarda','Felipe','Gabriela','Henrique','Isabela','João',
                    'Larissa','Marcelo','Natália','Otávio','Paula','Rafael','Sabrina','Thiago','Vanessa','William'];
const FAKE_LAST  = ['Silva','Santos','Oliveira','Souza','Rodrigues','Ferreira','Alves','Pereira','Lima','Gomes',
                    'Costa','Ribeiro','Martins','Carvalho','Almeida','Lopes','Soares','Fernandes','Vieira','Barbosa'];
const FAKE_DDD   = [11,12,13,14,15,16,17,18,19,21,22,24,27,28,31,32,33,34,35,37,38,41,42,43,44,45,46,47,48,49,
                    51,53,54,55,61,62,63,64,65,66,67,68,69,71,73,74,75,77,79,81,82,83,84,85,86,87,88,89,
                    91,92,93,94,95,96,97,98,99];
const FAKE_DOMAINS = ['example.com','exemplo.com.br','teste.dev'];

const randInt    = max => Math.floor(Math.random() * max);
const randItem   = arr => arr[randInt(arr.length)];
const randDigits = n => Array.from({ length: n }, () => randInt(10));

// CPF: 9 dígitos base + 2 verificadores (pesos 10..2 e 11..2)
function cpfCheckDigits(base) {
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
const CNPJ_ALNUM = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const cnpjCharValues = str => [...str].map(c => c.charCodeAt(0) - 48);

function cnpjCheckDigits(base) {
    const W1 = [5,4,3,2,9,8,7,6,5,4,3,2];
    const W2 = [6,5,4,3,2,9,8,7,6,5,4,3,2];
    const calc = (arr, w) => {
        const r = arr.reduce((acc, d, i) => acc + d * w[i], 0) % 11;
        return r < 2 ? 0 : 11 - r;
    };
    const d1 = calc(base, W1);
    return [d1, calc([...base, d1], W2)];
}

function isValidCpf(value) {
    const d = String(value).replace(/\D/g, '');
    if (d.length !== 11 || /^(\d)\1{10}$/.test(d)) return false;
    const n = d.split('').map(Number);
    const [d1, d2] = cpfCheckDigits(n.slice(0, 9));
    return d1 === n[9] && d2 === n[10];
}

// Aceita CNPJ numérico ou alfanumérico, com ou sem máscara
const normalizeCnpj = value => String(value).toUpperCase().replace(/[^0-9A-Z]/g, '');

function isValidCnpj(value) {
    const c = normalizeCnpj(value);
    if (!/^[0-9A-Z]{12}\d{2}$/.test(c) || /^(.)\1{13}$/.test(c)) return false;
    const [d1, d2] = cnpjCheckDigits(cnpjCharValues(c.slice(0, 12)));
    return d1 === +c[12] && d2 === +c[13];
}

const maskCnpj = raw => raw.replace(/^(\w{2})(\w{3})(\w{3})(\w{4})(\d{2})$/, '$1.$2.$3/$4-$5');
const stripAccents = s => s.normalize('NFD').replace(/[̀-ͯ]/g, '');

// Cada gerador devolve { raw, masked }
const FAKE_FIELDS = [
    ['CPF', () => {
        const base = randDigits(9);
        const raw = [...base, ...cpfCheckDigits(base)].join('');
        return { raw, masked: raw.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, '$1.$2.$3-$4') };
    }],
    ['CNPJ', () => {
        const base = [...randDigits(8), 0, 0, 0, 1];
        const raw = [...base, ...cnpjCheckDigits(base)].join('');
        return { raw, masked: maskCnpj(raw) };
    }],
    ['CNPJ alfanum.', () => {
        // Raiz com 8 caracteres alfanuméricos (garante ao menos uma letra) + filial 0001
        let root;
        do { root = Array.from({ length: 8 }, () => randItem([...CNPJ_ALNUM])).join(''); }
        while (!/[A-Z]/.test(root));
        const base = `${root}0001`;
        const raw = base + cnpjCheckDigits(cnpjCharValues(base)).join('');
        return { raw, masked: maskCnpj(raw) };
    }],
    ['CEP', () => {
        const raw = randDigits(8).join('');
        return { raw, masked: raw.replace(/(\d{5})(\d{3})/, '$1-$2') };
    }],
    ['Celular', () => {
        const ddd = randItem(FAKE_DDD);
        const num = `9${randDigits(8).join('')}`;
        return { raw: `${ddd}${num}`, masked: `(${ddd}) ${num.slice(0,5)}-${num.slice(5)}` };
    }],
    ['Nome', () => {
        const nome = `${randItem(FAKE_FIRST)} ${randItem(FAKE_LAST)} ${randItem(FAKE_LAST)}`;
        return { raw: nome, masked: nome };
    }],
    ['E-mail', () => {
        const local = stripAccents(`${randItem(FAKE_FIRST)}.${randItem(FAKE_LAST)}`).toLowerCase();
        const mail = `${local}${randInt(100)}@${randItem(FAKE_DOMAINS)}`;
        return { raw: mail, masked: mail };
    }],
    ['Nascimento', () => {
        const now = new Date();
        const d = new Date(now.getFullYear() - (18 + randInt(45)), randInt(12), 1 + randInt(28));
        return {
            raw: `${d.getFullYear()}-${pad2(d.getMonth()+1)}-${pad2(d.getDate())}`,
            masked: `${pad2(d.getDate())}/${pad2(d.getMonth()+1)}/${d.getFullYear()}`,
        };
    }],
];

const fakeData = {};

function generateFakeData(onlyLabel) {
    FAKE_FIELDS.forEach(([label, gen]) => {
        if (onlyLabel && onlyLabel !== label) return;
        fakeData[label] = gen();
    });
    renderFakeData();
}

function renderFakeData() {
    const masked = $('fake-mask').checked;
    const tbody = $('fake-rows');
    tbody.innerHTML = '';

    FAKE_FIELDS.forEach(([label]) => {
        const value = masked ? fakeData[label].masked : fakeData[label].raw;

        const tr = document.createElement('tr');

        const tdLabel = document.createElement('td');
        tdLabel.className = 'fake-label';
        tdLabel.textContent = label;

        const tdValue = document.createElement('td');
        tdValue.className = 'fake-value';
        tdValue.textContent = value;

        const tdActions = document.createElement('td');
        tdActions.className = 'fake-actions';

        const copyBtn = document.createElement('button');
        copyBtn.type = 'button';
        copyBtn.className = 'btn btn-link text-secondary p-0 border-0 me-2';
        copyBtn.title = 'Copiar';
        copyBtn.setAttribute('aria-label', `Copiar ${label}`);
        copyBtn.innerHTML = '<i class="bi bi-clipboard" aria-hidden="true"></i>';
        copyBtn.addEventListener('click', () =>
            copyWithFeedback(copyBtn, value, '<i class="bi bi-check-lg text-success" aria-hidden="true"></i>', 1500));

        const againBtn = document.createElement('button');
        againBtn.type = 'button';
        againBtn.className = 'btn btn-link text-secondary p-0 border-0';
        againBtn.title = 'Gerar outro';
        againBtn.setAttribute('aria-label', `Gerar outro ${label}`);
        againBtn.innerHTML = '<i class="bi bi-arrow-repeat" aria-hidden="true"></i>';
        againBtn.addEventListener('click', () => generateFakeData(label));

        tdActions.append(copyBtn, againBtn);
        tr.append(tdLabel, tdValue, tdActions);
        tbody.appendChild(tr);
    });
}

function validateDocument() {
    const raw = $('fake-validate-input').value;
    const el  = $('fake-validate-result');
    const clean  = normalizeCnpj(raw);
    const digits = raw.replace(/\D/g, '');

    const ok  = msg => `<span class="text-success"><i class="bi bi-check-circle-fill me-1" aria-hidden="true"></i>${msg}</span>`;
    const bad = msg => `<span class="text-danger"><i class="bi bi-x-circle-fill me-1" aria-hidden="true"></i>${msg}</span>`;
    const hint = msg => `<span class="text-muted">${msg}</span>`;

    if (!clean) { el.innerHTML = '&nbsp;'; return; }

    // Tem letra → só pode ser CNPJ alfanumérico
    if (/[A-Z]/.test(clean)) {
        if (clean.length !== 14 || !/\d{2}$/.test(clean)) {
            el.innerHTML = hint(`${clean.length} caractere(s) — CNPJ alfanumérico tem 12 alfanuméricos + 2 dígitos verificadores.`);
        } else {
            el.innerHTML = isValidCnpj(clean)
                ? ok('CNPJ alfanumérico válido')
                : bad('CNPJ alfanumérico inválido (dígito verificador não confere)');
        }
        return;
    }

    if (digits.length === 11) {
        el.innerHTML = isValidCpf(digits) ? ok('CPF válido') : bad('CPF inválido (dígito verificador não confere)');
    } else if (digits.length === 14) {
        el.innerHTML = isValidCnpj(digits) ? ok('CNPJ válido') : bad('CNPJ inválido (dígito verificador não confere)');
    } else {
        el.innerHTML = hint(`${digits.length} dígito(s) — CPF tem 11, CNPJ tem 14.`);
    }
}

export default {
    id: 'fake',
    name: 'Gerador de Dados (BR)',
    icon: 'bi-person-vcard',
    category: 'gerar',
    width: 'third',
    header: 'bg-fake',
    template,
    actions: { generate: () => generateFakeData() },
    init() {
        // Alternar a máscara só reformata: os valores gerados continuam os mesmos
        $('fake-mask').addEventListener('change', renderFakeData);
        $('fake-validate-input').addEventListener('input', validateDocument);
        generateFakeData();
    },
};
