// Executa a avaliação da regex num Web Worker com timeout.
// Regex catastrófica (ex.: (a+)+$) não dá para interromper na própria thread: o único jeito de
// recuperar o controle é terminar o worker. Uma nova avaliação enquanto outra roda também
// descarta o worker ocupado, senão ele continuaria queimando CPU em segundo plano.

export const TIMEOUT_MS = 1500;

const WORKER_URL = new URL('./regex-worker.js', import.meta.url);

export function createRunner(timeoutMs = TIMEOUT_MS) {
    let worker = null;
    let pending = null;   // { resolve, timer }
    let seq = 0;

    const kill = () => {
        worker?.terminate();
        worker = null;
    };

    // Resolve a avaliação em curso (se houver) e libera o timer
    const settle = value => {
        if (!pending) return;
        clearTimeout(pending.timer);
        pending.resolve(value);
        pending = null;
    };

    function ensureWorker() {
        if (worker) return worker;
        worker = new Worker(WORKER_URL, { type: 'module' });
        worker.onmessage = ({ data }) => { if (data.id === seq) settle(data.result); };
        worker.onerror = e => {
            e.preventDefault();
            kill();
            settle({ error: 'Não foi possível executar o avaliador de regex neste navegador.' });
        };
        return worker;
    }

    return {
        // Cancela a avaliação em curso (ex.: Limpar): encerra o worker e resolve com { superseded: true }
        cancel() {
            if (!pending) return;
            kill();
            settle({ superseded: true });
        },
        // Resolve com { matches, replaced, truncated } | { error } | { timeout: true } | { superseded: true }
        run(payload) {
            if (pending) { kill(); settle({ superseded: true }); }
            const id = ++seq;
            return new Promise(resolve => {
                const timer = setTimeout(() => { kill(); settle({ timeout: true }); }, timeoutMs);
                pending = { resolve, timer };
                try {
                    ensureWorker().postMessage({ ...payload, id });
                } catch {
                    kill();
                    settle({ error: 'Não foi possível executar o avaliador de regex neste navegador.' });
                }
            });
        },
    };
}
