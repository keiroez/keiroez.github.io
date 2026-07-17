"use strict";

// ---------- Constantes ----------
const LADO = 6;                 // tabuleiro 6x6
const TOTAL = LADO * LADO;
const INICIO = 0;               // canto superior esquerdo
const META = TOTAL - 1;         // canto inferior direito

const NOME_OP = { "+": "Soma", "-": "Subtração", "x": "Multiplicação", "/": "Divisão" };
const SIMBOLO_OP = { "+": "+", "-": "−", "x": "×", "/": "÷" };

// ---------- Estado ----------
let opAtual = "+";
let nivelAtual = "iniciante";
let grade = [];                 // {n1, n2, result} por casa
let visitadas = new Set();
let posJogador = INICIO;
let alvo = -1;
let vizinhasAtivas = [];
let vidas = 3;
let pontos = 0;
let sequencia = 0;
let segundos = 0;
let cronometro = null;
let jogoAtivo = false;
let somLigado = true;

// ---------- Elementos ----------
const $ = (id) => document.getElementById(id);
const telas = ["telaMenu", "telaOperacao", "telaNivel", "telaJogo"];

function mostrarTela(id) {
    telas.forEach((t) => $(t).classList.toggle("ativa", t === id));
    $("btnVoltar").style.visibility = id === "telaMenu" ? "hidden" : "visible";
    if (id !== "telaJogo") pararCronometro();
}

// ---------- Geração de contas ----------
function sortear(min, max) {
    return min + Math.floor(Math.random() * (max - min + 1));
}

function gerarConta(op, nivel) {
    if (op === "+") {
        const max = { iniciante: 10, intermediario: 25, avancado: 50 }[nivel];
        const n1 = sortear(1, max);
        const n2 = sortear(1, max);
        return { n1, n2, result: n1 + n2 };
    }
    if (op === "-") {
        const max = { iniciante: 10, intermediario: 25, avancado: 50 }[nivel];
        const result = sortear(0, max);   // nunca negativo
        const n2 = sortear(1, max);
        return { n1: result + n2, n2, result };
    }
    if (op === "x") {
        const [a, b] = { iniciante: [1, 5], intermediario: [2, 9], avancado: [3, 12] }[nivel];
        const n1 = sortear(a, b);
        const n2 = sortear(a, b);
        return { n1, n2, result: n1 * n2 };
    }
    // divisão: sempre exata (resultado inteiro)
    const cfg = {
        iniciante: { resultado: [1, 9], divisor: [2, 5] },
        intermediario: { resultado: [1, 10], divisor: [2, 9] },
        avancado: { resultado: [2, 12], divisor: [2, 12] },
    }[nivel];
    const result = sortear(cfg.resultado[0], cfg.resultado[1]);
    const n2 = sortear(cfg.divisor[0], cfg.divisor[1]);
    return { n1: result * n2, n2, result };
}

// ---------- Tabuleiro ----------
function linhaColuna(i) {
    return [Math.floor(i / LADO), i % LADO];
}

function vizinhos(i) {
    const [l, c] = linhaColuna(i);
    const lista = [];
    for (let dl = -1; dl <= 1; dl++) {
        for (let dc = -1; dc <= 1; dc++) {
            if (dl === 0 && dc === 0) continue;
            const nl = l + dl, nc = c + dc;
            if (nl >= 0 && nl < LADO && nc >= 0 && nc < LADO) lista.push(nl * LADO + nc);
        }
    }
    return lista;
}

function distanciaMeta(i) {
    const [l, c] = linhaColuna(i);
    return Math.max(LADO - 1 - l, LADO - 1 - c); // distância Chebyshev até a meta
}

function montarTabuleiro() {
    grade = [];
    visitadas = new Set();
    posJogador = INICIO;
    const tab = $("tabuleiro");
    tab.innerHTML = "";
    for (let i = 0; i < TOTAL; i++) {
        grade[i] = i === INICIO ? null : gerarConta(opAtual, nivelAtual);
        const casa = document.createElement("div");
        casa.className = "casa";
        casa.id = "casa" + i;
        casa.setAttribute("role", "gridcell");
        if (i === META) casa.classList.add("meta");
        casa.addEventListener("click", () => clicarCasa(i));
        tab.appendChild(casa);
    }
    desenhar();
}

function desenhar() {
    for (let i = 0; i < TOTAL; i++) {
        const casa = $("casa" + i);
        casa.classList.remove("jogador", "vizinha", "visitada");
        if (i === posJogador) {
            casa.classList.add("jogador");
            casa.textContent = "😺";
        } else if (i === INICIO) {
            casa.textContent = "🏠";
            if (visitadas.has(i)) casa.classList.add("visitada");
        } else {
            casa.textContent = grade[i].result;
            if (visitadas.has(i)) casa.classList.add("visitada");
        }
        if (vizinhasAtivas.includes(i)) casa.classList.add("vizinha");
    }
}

// ---------- Rodada ----------
function escolherAlvo(candidatos) {
    if (candidatos.includes(META) && Math.random() < 0.6) return META;

    const maisPerto = candidatos.filter((c) => distanciaMeta(c) < distanciaMeta(posJogador));
    let grupo = (maisPerto.length > 0 && Math.random() < 0.7) ? maisPerto : candidatos;

    const naoVisitadas = grupo.filter((c) => !visitadas.has(c));
    if (naoVisitadas.length > 0) grupo = naoVisitadas;

    return grupo[Math.floor(Math.random() * grupo.length)];
}

function novaRodada() {
    // o início não tem número, então nunca é alvo nem clicável
    vizinhasAtivas = vizinhos(posJogador).filter((v) => v !== INICIO);
    alvo = escolherAlvo(vizinhasAtivas);

    // garante que só o alvo tenha o valor correto entre as vizinhas
    for (const v of vizinhasAtivas) {
        if (v === alvo) continue;
        let tentativas = 0;
        while (grade[v].result === grade[alvo].result && tentativas < 50) {
            grade[v] = gerarConta(opAtual, nivelAtual);
            tentativas++;
        }
    }

    const { n1, n2 } = grade[alvo];
    $("conta").textContent = `${n1} ${SIMBOLO_OP[opAtual]} ${n2} = ?`;
    desenhar();
}

function clicarCasa(i) {
    if (!jogoAtivo || !vizinhasAtivas.includes(i)) return;

    if (i === alvo) {
        somAcerto();
        sequencia++;
        pontos += 10 + (sequencia - 1) * 5;
        visitadas.add(posJogador);
        posJogador = i;
        atualizarPlacar();
        if (i === META) {
            vizinhasAtivas = [];
            desenhar();
            vencer();
        } else {
            novaRodada();
        }
    } else {
        somErro();
        sequencia = 0;
        vidas--;
        atualizarPlacar();
        const casa = $("casa" + i);
        casa.classList.add("erro");
        setTimeout(() => casa.classList.remove("erro"), 400);
        if (vidas <= 0) perder();
    }
}

// ---------- Placar / cronômetro ----------
function atualizarPlacar() {
    $("vidas").textContent = "❤️".repeat(vidas) + "🖤".repeat(3 - vidas);
    $("pontos").textContent = pontos + " pts";
}

function formatarTempo(s) {
    return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0");
}

function iniciarCronometro() {
    pararCronometro();
    segundos = 0;
    $("tempo").textContent = "0:00";
    cronometro = setInterval(() => {
        segundos++;
        $("tempo").textContent = formatarTempo(segundos);
    }, 1000);
}

function pararCronometro() {
    if (cronometro) {
        clearInterval(cronometro);
        cronometro = null;
    }
}

// ---------- Início / fim de partida ----------
function iniciarJogo() {
    vidas = 3;
    pontos = 0;
    sequencia = 0;
    jogoAtivo = true;
    vizinhasAtivas = [];
    mostrarTela("telaJogo");
    montarTabuleiro();
    atualizarPlacar();
    iniciarCronometro();
    novaRodada();
}

function chaveRecorde() {
    return `campoMatematico-v2-${opAtual}-${nivelAtual}`;
}

function vencer() {
    jogoAtivo = false;
    pararCronometro();
    somVitoria();

    let texto = `Você atravessou o campo de ${NOME_OP[opAtual].toLowerCase()}!\n` +
        `Pontos: ${pontos}\nTempo: ${formatarTempo(segundos)}`;

    let recorde = null;
    try {
        recorde = JSON.parse(localStorage.getItem(chaveRecorde()));
    } catch (e) { /* recorde corrompido: ignora */ }

    if (!recorde || pontos > recorde.pontos || (pontos === recorde.pontos && segundos < recorde.segundos)) {
        try {
            localStorage.setItem(chaveRecorde(), JSON.stringify({ pontos, segundos }));
        } catch (e) { /* armazenamento indisponível: ignora */ }
        texto += "\n🏆 Novo recorde!";
    } else {
        texto += `\nRecorde: ${recorde.pontos} pts em ${formatarTempo(recorde.segundos)}`;
    }

    mostrarModal("🎉", "Parabéns!", texto, [
        { rotulo: "Jogar de novo", acao: iniciarJogo },
        { rotulo: "Menu", acao: () => mostrarTela("telaMenu") },
    ]);
}

function perder() {
    jogoAtivo = false;
    pararCronometro();
    mostrarModal("💔", "Fim de jogo", `Suas vidas acabaram!\nPontos: ${pontos}`, [
        { rotulo: "Tentar de novo", acao: iniciarJogo },
        { rotulo: "Menu", acao: () => mostrarTela("telaMenu") },
    ]);
}

// ---------- Modal ----------
function mostrarModal(icone, titulo, texto, botoes) {
    $("modalIcone").textContent = icone;
    $("modalTitulo").textContent = titulo;
    $("modalTexto").textContent = texto;
    const area = $("modalBotoes");
    area.innerHTML = "";
    botoes.forEach((b) => {
        const btn = document.createElement("button");
        btn.className = "btnMenu";
        btn.textContent = b.rotulo;
        btn.addEventListener("click", () => {
            $("modalFundo").classList.add("oculto");
            if (b.acao) b.acao();
        });
        area.appendChild(btn);
    });
    $("modalFundo").classList.remove("oculto");
}

function mostrarAjuda() {
    mostrarModal(
        "🧮",
        "Como jogar",
        "O gatinho 😺 precisa chegar até a bandeira 🏁 no canto do tabuleiro.\n\n" +
        "Resolva a conta mostrada no alto e clique na casa vizinha (destacada em amarelo) " +
        "que tem o resultado certo.\n\n" +
        "Cada erro custa uma vida ❤️ — com três erros o jogo acaba. " +
        "Acertos seguidos valem pontos extras!",
        [{ rotulo: "Entendi!" }]
    );
}

// ---------- Sons (WebAudio, sem arquivos) ----------
let audioCtx = null;

function tocar(freq, duracao, atraso, tipo) {
    if (!somLigado) return;
    if (!audioCtx) {
        try {
            audioCtx = new (window.AudioContext || window.webkitAudioContext)();
        } catch (e) {
            return;
        }
    }
    const osc = audioCtx.createOscillator();
    const ganho = audioCtx.createGain();
    const t = audioCtx.currentTime + atraso;
    osc.type = tipo || "triangle";
    osc.frequency.value = freq;
    ganho.gain.setValueAtTime(0.15, t);
    ganho.gain.exponentialRampToValueAtTime(0.001, t + duracao);
    osc.connect(ganho).connect(audioCtx.destination);
    osc.start(t);
    osc.stop(t + duracao);
}

function somAcerto() {
    tocar(523, 0.12, 0);
    tocar(784, 0.15, 0.1);
}

function somErro() {
    tocar(180, 0.25, 0, "sawtooth");
}

function somVitoria() {
    [523, 659, 784, 1047].forEach((f, i) => tocar(f, 0.2, i * 0.13));
}

// ---------- Navegação ----------
function voltar() {
    const atual = telas.find((t) => $(t).classList.contains("ativa"));
    if (atual === "telaJogo") {
        jogoAtivo = false;
        mostrarTela("telaMenu");
    } else if (atual === "telaNivel") {
        mostrarTela("telaOperacao");
    } else if (atual === "telaOperacao") {
        mostrarTela("telaMenu");
    }
}

document.addEventListener("DOMContentLoaded", () => {
    $("btnJogar").addEventListener("click", () => mostrarTela("telaOperacao"));
    $("btnAjuda").addEventListener("click", mostrarAjuda);
    $("btnVoltar").addEventListener("click", voltar);

    $("btnSom").addEventListener("click", () => {
        somLigado = !somLigado;
        $("btnSom").textContent = somLigado ? "🔊" : "🔇";
    });

    document.querySelectorAll(".btnOp").forEach((btn) => {
        btn.addEventListener("click", () => {
            opAtual = btn.dataset.op;
            mostrarTela("telaNivel");
        });
    });

    document.querySelectorAll(".btnNivel").forEach((btn) => {
        btn.addEventListener("click", () => {
            nivelAtual = btn.dataset.nivel;
            iniciarJogo();
        });
    });

    mostrarTela("telaMenu");
});
