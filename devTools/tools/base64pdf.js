import { $, dateStamp } from '../js/core/dom.js';

let b64PdfUrl = null;

const template = `
    <textarea id="b64-input" class="form-control form-control-sm editor" rows="6" spellcheck="false" aria-label="Base64 do PDF"
        placeholder="Cole aqui o Base64 do PDF...&#10;Aceita com ou sem prefixo: data:application/pdf;base64,..."></textarea>

    <div class="d-flex gap-2 align-items-center flex-wrap">
        <button type="button" data-action="convert" class="btn btn-sm btn-accent">
            <i class="bi bi-arrow-repeat me-1" aria-hidden="true"></i>Converter
        </button>
        <button type="button" data-action="clear" class="btn btn-sm btn-outline-secondary">
            <i class="bi bi-x-lg me-1" aria-hidden="true"></i>Limpar
        </button>
        <a id="b64-download-btn" class="btn btn-sm btn-success ms-auto d-none">
            <i class="bi bi-file-earmark-arrow-down me-1" aria-hidden="true"></i>Baixar PDF
        </a>
    </div>

    <div id="b64-status" data-announce class="small"></div>

    <div id="b64-preview-wrap" class="d-none flex-grow-1">
        <iframe id="b64-preview" class="b64-preview" title="Preview do PDF"></iframe>
    </div>`;

function convertBase64toPdf() {
    const raw = $('b64-input').value.trim();
    const statusEl = $('b64-status');
    const dlBtn    = $('b64-download-btn');
    const prevWrap = $('b64-preview-wrap');

    statusEl.innerHTML = '';
    dlBtn.classList.add('d-none');
    prevWrap.classList.add('d-none');

    if (!raw) return;

    // Aceita data URI com ou sem prefixo
    const base64 = raw.replace(/^data:application\/pdf;base64,/i, '').replace(/[\s]/g, '');

    try {
        const binary = atob(base64); // lança se Base64 inválido
        const bytes  = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);

        // Valida magic bytes do PDF: %PDF = 0x25 0x50 0x44 0x46
        if (!(bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46)) {
            throw new Error('Conteúdo decodificado não é um PDF válido (magic bytes %PDF ausentes).');
        }

        // Revoga URL anterior para liberar memória
        if (b64PdfUrl) URL.revokeObjectURL(b64PdfUrl);
        b64PdfUrl = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));

        dlBtn.href     = b64PdfUrl;
        dlBtn.download = `documento-${dateStamp()}.pdf`;
        dlBtn.classList.remove('d-none');

        $('b64-preview').src = b64PdfUrl;
        prevWrap.classList.remove('d-none');

        statusEl.innerHTML = '<span class="text-success"><i class="bi bi-check-circle-fill me-1" aria-hidden="true"></i>PDF convertido com sucesso!</span>';
    } catch (e) {
        const msg = e instanceof DOMException
            ? 'Base64 inválido — verifique se o conteúdo não está truncado ou corrompido.'
            : e.message;
        statusEl.innerHTML = '<span class="text-danger"><i class="bi bi-x-circle-fill me-1" aria-hidden="true"></i></span>';
        statusEl.firstChild.append(msg);
    }
}

function clearBase64() {
    $('b64-input').value = '';
    $('b64-status').innerHTML = '';
    $('b64-download-btn').classList.add('d-none');
    $('b64-preview-wrap').classList.add('d-none');
    $('b64-preview').src = '';
    if (b64PdfUrl) { URL.revokeObjectURL(b64PdfUrl); b64PdfUrl = null; }
}

export default {
    id: 'base64pdf',
    name: 'Base64 → PDF',
    icon: 'bi-filetype-pdf',
    category: 'decodificar',
    keywords: 'arquivo documento',
    info: 'Conversão 100% local: o PDF é montado no navegador e nada é enviado.',
    template,
    ephemeral: 'O conteúdo colado não é salvo: some ao recarregar a página.',
    shortcuts: { run: '[data-action="convert"]', clear: '[data-action="clear"]' },
    actions: { convert: convertBase64toPdf, clear: clearBase64 },
};
