import { dataSP } from "./datas.js";
// Lógica da aba "Registro de Impressões" — taxa de falha real e recomendação
// de lote máximo seguro, a partir do histórico de impressões registradas.
//
// Modelo assumido (confirmado com o Gustavo): cada registro é UM job de
// impressão (uma "chapa"/lote); se ela falha, o LOTE INTEIRO é considerado
// perdido — não dá pra separar peças boas de uma chapa que deu errado. O
// campo "em que % a impressão falhou" mede quanto do material/tempo
// realmente foi gasto até o problema acontecer (uma impressão que falha aos
// 90% desperdiçou muito mais recurso do que uma que falha aos 10%), então é
// isso que usamos pra estimar o prejuízo em R$ — não simplesmente "perdeu
// tudo" pro cálculo de custo, só pra contagem de peças perdidas.

// Taxa de falha = a REAL dos registros (29/10/2026, pedido do Gustavo: "começa
// do zero"): sem registro = 0%, depois falhas ÷ impressões registradas. Antes
// partia de 12,5% com peso de 15 registros (blend); os registros não mudaram.
export const TAXA_FALHA_PRIOR_PCT = 0;
export const TAXA_FALHA_PRIOR_PESO = 0;

export function calcTaxaFalhaAtual(registros, { priorPct = TAXA_FALHA_PRIOR_PCT, priorPeso = TAXA_FALHA_PRIOR_PESO } = {}) {
  const total = registros.length;
  const falhas = registros.filter((r) => r.status === "falha").length;
  const base = priorPeso + total;
  const taxa = base > 0 ? ((priorPct / 100) * priorPeso + falhas) / base : 0;
  return { taxa, total, falhas };
}

// Fração média de quanto uma impressão costuma avançar antes de falhar
// (0–1). Sem nenhuma falha registrada ainda, assume o pior caso (100% do
// custo perdido) como ponto de partida conservador — vai caindo conforme
// falhas reais, com seu "% que avançou", entrarem no histórico.
export function calcFracaoMediaFalha(registros) {
  const falhas = registros.filter((r) => r.status === "falha" && r.falha_pct != null);
  if (falhas.length === 0) return 1;
  const soma = falhas.reduce((s, r) => s + Number(r.falha_pct) / 100, 0);
  return soma / falhas.length;
}

// Prejuízo médio real por impressão perdida (R$) — média do custo do lote
// no momento de cada falha, ponderado por quanto daquela impressão específica
// já tinha avançado. null enquanto não há nenhuma falha registrada.
export function calcPrejuizoMedioPorFalha(registros) {
  const falhas = registros.filter((r) => r.status === "falha" && r.custo_lote_estimado != null);
  if (falhas.length === 0) return null;
  const soma = falhas.reduce((s, r) => s + Number(r.custo_lote_estimado) * (r.falha_pct != null ? Number(r.falha_pct) / 100 : 1), 0);
  return soma / falhas.length;
}

// Pra um tamanho de lote N: quanto se espera perder, em média, todas as
// vezes que se imprime esse tamanho (probabilidade de falhar × prejuízo se
// falhar) — é o "custo médio de fazer esse tamanho de lote no longo prazo".
export function calcPrejuizoEsperado({ custoPorPeca, quantidade, taxaFalha, fracaoMediaFalha }) {
  const custoLote = custoPorPeca * quantidade;
  const prejuizoSeFalhar = custoLote * fracaoMediaFalha;
  return { custoLote, prejuizoSeFalhar, prejuizoEsperado: taxaFalha * prejuizoSeFalhar };
}

// Maior lote (nº de peças) cujo prejuízo SE FALHAR (não o médio ponderado —
// o de "deu errado essa noite específica") ainda fica dentro do teto em R$
// que você está disposto a arriscar de uma vez. É essa conta, e não a
// média, que decide o tamanho seguro: a média dilui o risco ao longo de
// muitas impressões, mas numa impressora rodando sozinha de madrugada o que
// importa é quanto se perde SE der errado dessa vez.
export function calcLoteMaximoSeguro({ custoPorPeca, fracaoMediaFalha, tetoReais }) {
  if (!custoPorPeca || custoPorPeca <= 0 || !fracaoMediaFalha || fracaoMediaFalha <= 0) return null;
  const maximo = Math.floor(tetoReais / (custoPorPeca * fracaoMediaFalha));
  return Math.max(0, maximo);
}

// ---------- Taxa de falha pelas VENDAS (05/12/2026, combinado com o Gustavo) ----------
// Na correria as impressões boas não eram registradas, e a taxa (falhas ÷ registradas)
// ficava errada. Daqui pra frente: só a FALHA é registrada; quantas mesas foram impressas
// o app ESTIMA pelas vendas (peças vendidas ÷ quantas cabem na mesa; várias mesas = cada
// mesa pela quantidade que rende e que o conjunto leva). Se você também registrar as boas,
// vale o maior entre o registrado e o estimado. Os registros antigos ficam como histórico.
export const FALHAS_PELAS_VENDAS_DESDE = "2026-12-05";
export const MESAS_MIN_TAXA = 10; // abaixo disso a taxa ainda é "coletando"

const n0 = (v) => {
  const x = Number(v);
  return Number.isFinite(x) ? x : 0;
};

/** Mesas de impressão por UNIDADE de um produto cadastrado (null = não é impresso). */
export function mesasPorUnidade(p) {
  if (!p || p.origem === "revenda" || p.producao_detalhe?.sem3d) return null;
  const d = p.producao_detalhe || {};
  if (d.impressao === "varias" && Array.isArray(d.mesas) && d.mesas.length) {
    const t = d.mesas.reduce((s, m) => s + (n0(m.rende) > 0 ? (n0(m.leva) || 1) / n0(m.rende) : 0), 0);
    return t > 0 ? t : null;
  }
  return 1 / Math.max(1, n0(p.pecas_por_impressao) || 1);
}

/** Mesas impressas estimadas pelas vendas (pedidos válidos) entre `desde` e `ate`. */
export function mesasPelasVendas({ pedidos = [], produtos = [], desde, ate = null }) {
  const porId = new Map((produtos || []).map((p) => [p.id, p]));
  const porProduto = new Map();
  let mesas = 0;
  const add = (pid, pecas) => {
    const m = mesasPorUnidade(porId.get(pid));
    if (!m || !(pecas > 0)) return;
    mesas += m * pecas;
    porProduto.set(pid, (porProduto.get(pid) || 0) + m * pecas);
  };
  for (const l of pedidos || []) {
    if (!l.valido || !l.item) continue;
    const d = String(l.data || "").slice(0, 10);
    if (desde && d < desde) continue;
    if (ate && d > ate) continue;
    const it = l.item;
    const q = n0(l.q);
    if (it.id?.startsWith("k:")) for (const c of it.componentes || []) add(c.produtoId, (n0(c.quantidade) || 1) * q);
    else if (it.id?.startsWith("v:")) add(it.produtoId, (n0(it.quantidade || it.pecas) || 1) * q);
    else if (it.id?.startsWith("p:")) add(it.id.slice(2), q);
  }
  return { mesas, porProduto };
}

/** Taxa de falha: falhas registradas ÷ (mesas impressas estimadas + falhas), desde `desde`. */
export function taxaPelasVendas({ registros = [], mesasEstimadas = 0, desde = FALHAS_PELAS_VENDAS_DESDE }) {
  const depois = (registros || []).filter((r) => (r.criado_em ? dataSP(r.criado_em) : "") >= desde);
  const falhas = depois.filter((r) => r.status === "falha").length;
  const sucessos = depois.filter((r) => r.status !== "falha").length;
  const boas = Math.max(Math.round(mesasEstimadas), sucessos);
  const base = boas + falhas;
  return { taxa: base > 0 ? falhas / base : 0, falhas, boas, estimadas: Math.round(mesasEstimadas), sucessos, base, coletando: base < MESAS_MIN_TAXA, desde };
}
