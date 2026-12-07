// Acertos do custo (08/12/2026, aprovado pelo Gustavo): o custo de cada venda
// leva RESERVAS em % (falhas de impressão, manutenção, acabamento). O preço continua
// conservador; aqui o app compara o reservado com o que aconteceu de verdade e a
// diferença vira lucro (ou prejuízo). Nada muda preço sozinho.
//
// 1) Falhas: reservado = partes.falhas das vendas × quantidade; perdido = custo das
//    impressões que FALHARAM (registros_impressao, custo do lote congelado × % em que
//    falhou). Vale a partir de FALHAS_PELAS_VENDAS_DESDE (desde então só a falha é
//    lançada no Registro de impressões). Entra no "Estou ganhando?" (cascataDoPeriodo).
// 2) Manutenção e acabamento: reservado nas vendas × saídas do Caixa nas categorias
//    "Manutenção / peças" e "Acabamento" — só informação, olhando desde o início
//    (gasto de manutenção não acontece todo mês).
// 3) Falha por produto: taxa real de cada produto × a % de falhas do cadastro dele.
//    Acima da reserva = aviso pra conferir (nunca sugere baixar preço).
import { FALHAS_PELAS_VENDAS_DESDE, mesasPelasVendas } from "./registroImpressao.js";
import { dataSP } from "./datas.js";

const num = (v) => {
  const x = Number(v);
  return Number.isFinite(x) ? x : 0;
};
const r2 = (v) => Math.round(v * 100) / 100;
export const ACERTO_FALHAS_DESDE = FALHAS_PELAS_VENDAS_DESDE;
export const MIN_MESAS_PRODUTO = 20; // abaixo disso a taxa do produto ainda é "coletando"
export const MIN_FALHAS_AVISO = 3; // não avisa por 1 ou 2 falhas
export const RESERVA_PADRAO_PCT = 15; // todo produto começa com 15%
export const JANELA_FALHAS_DIAS = 60; // a taxa do produto olha só os últimos 60 dias
export const FALHAS_JUNTAS_DIAS = 30; // as 3 falhas do aviso têm que ser nos últimos 30 dias…
export const FALHA_MUITO_ACIMA = 10; // …ou a taxa passar da reserva em 10 pontos ou mais

const dataDoRegistro = (r) => (r?.criado_em ? dataSP(r.criado_em) : String(r?.data || "").slice(0, 10));
/** Custo perdido numa impressão que falhou (lote × % em que falhou). */
export const custoDaFalha = (r) => num(r?.custo_lote_estimado) * (r?.falha_pct != null && r.falha_pct !== "" ? num(r.falha_pct) / 100 : 1);

/** Impressões que falharam entre de e ate (a partir do início do acerto). */
export function perdidoNasFalhas(registros, de, ate, desde = ACERTO_FALHAS_DESDE) {
  const ini = de > desde ? de : desde;
  const itens = [];
  for (const r of registros || []) {
    if (r?.status !== "falha") continue;
    const d = dataDoRegistro(r);
    if (!d || d < ini || d > ate) continue;
    itens.push({ data: d, nome: r.produto_nome || "impressão", custo: r2(custoDaFalha(r)), pct: r.falha_pct != null ? num(r.falha_pct) : 100, semCusto: r.custo_lote_estimado == null });
  }
  itens.sort((a, b) => b.data.localeCompare(a.data));
  return { total: r2(itens.reduce((s, x) => s + x.custo, 0)), itens, semCusto: itens.filter((x) => x.semCusto).length };
}

/**
 * Acerto das falhas do período. vendas = pedidos válidos já no período (com `partes`).
 * → null (período todo antes do início do acerto) | { desde, reservado, perdido, acerto, itens, semReserva }
 */
export function acertoDeFalhas({ vendas = [], registros = [], de, ate, desde = ACERTO_FALHAS_DESDE }) {
  if (!ate || ate < desde) return null;
  const ini = de > desde ? de : desde;
  let reservado = 0;
  let semReserva = 0;
  for (const p of vendas) {
    const d = String(p.data || "").slice(0, 10);
    if (d < ini || d > ate) continue;
    if (p.partes && p.partes.falhas != null) reservado += num(p.partes.falhas) * (num(p.q) || 1);
    else if (num(p.custo) > 0) semReserva++;
  }
  const perd = perdidoNasFalhas(registros, ini, ate, desde);
  return { desde: ini, reservado: r2(reservado), perdido: perd.total, acerto: r2(reservado - perd.total), itens: perd.itens, semCusto: perd.semCusto, semReserva };
}

/**
 * Manutenção e acabamento (só informação): reservado nas vendas × gasto lançado no Caixa
 * (saídas pagas nas categorias manutencao / acabamento), de `de` até `ate`.
 */
export function reservaManutencao({ vendas = [], lancamentos = [], de = "0000-00-00", ate = "9999-12-31" }) {
  const res = { manutencao: 0, acabamento: 0 };
  for (const p of vendas) {
    const d = String(p.data || "").slice(0, 10);
    if (!p.valido || d < de || d > ate || !p.partes) continue;
    res.manutencao += num(p.partes.manut) * (num(p.q) || 1);
    res.acabamento += num(p.partes.acab) * (num(p.q) || 1);
  }
  const gasto = { manutencao: 0, acabamento: 0 };
  const itens = [];
  for (const l of lancamentos || []) {
    if (l.tipo !== "saida" || l.recorrencia === "mensal" || !l.data_realizada) continue;
    if (l.categoria !== "manutencao" && l.categoria !== "acabamento") continue;
    const d = String(l.data_realizada).slice(0, 10);
    if (d < de || d > ate) continue;
    gasto[l.categoria] += num(l.valor);
    itens.push({ data: d, descricao: l.descricao || "", categoria: l.categoria, valor: r2(num(l.valor)) });
  }
  itens.sort((a, b) => b.data.localeCompare(a.data));
  const linha = (k) => ({ reservado: r2(res[k]), gasto: r2(gasto[k]), sobra: r2(res[k] - gasto[k]) });
  const m = linha("manutencao");
  const a = linha("acabamento");
  return { manutencao: m, acabamento: a, total: { reservado: r2(m.reservado + a.reservado), gasto: r2(m.gasto + a.gasto), sobra: r2(m.sobra + a.sobra) }, itens };
}

/** % de falhas do cadastro do produto (reserva). Sem detalhamento = null. */
export function reservaDoProduto(p) {
  const d = p?.producao_detalhe;
  if (!d || p?.origem === "revenda" || d.sem3d) return null;
  return d.falhasPct === "" || d.falhasPct == null ? null : num(d.falhasPct);
}

/**
 * Taxa de falha REAL de cada produto (desde o início do acerto): falhas registradas do
 * produto ÷ (mesas estimadas pelas vendas + falhas). Estado: coletando (pouca mesa) ·
 * acima (taxa > reserva do cadastro E (≥ 3 falhas nos últimos 30 dias OU taxa ≥ reserva +
 * 10 pontos) — falhas espaçadas não avisam) · abaixo · ok. Janela móvel de 60 dias.
 */
export function taxaPorProduto({ registros = [], pedidos = [], produtos = [], desde = ACERTO_FALHAS_DESDE, ate = null, hoje = null }) {
  const fim = ate || hoje || dataSP(new Date());
  const menos = (dias) => {
    const d = new Date(`${fim}T12:00:00`);
    d.setDate(d.getDate() - dias);
    return d.toISOString().slice(0, 10);
  };
  const ini60 = menos(JANELA_FALHAS_DIAS - 1);
  desde = ini60 > desde ? ini60 : desde;
  const ini30 = menos(FALHAS_JUNTAS_DIAS - 1);
  const { porProduto } = mesasPelasVendas({ pedidos, produtos, desde, ate });
  const falhas = new Map();
  for (const r of registros || []) {
    if (r?.status !== "falha" || !r.produto_id) continue;
    const d = dataDoRegistro(r);
    if (d < desde || (ate && d > ate)) continue;
    const f = falhas.get(r.produto_id) || { n: 0, custo: 0, n30: 0 };
    f.n++;
    if (d >= ini30) f.n30++;
    f.custo += custoDaFalha(r);
    falhas.set(r.produto_id, f);
  }
  const ids = new Set([...porProduto.keys(), ...falhas.keys()]);
  const out = [];
  for (const id of ids) {
    const p = (produtos || []).find((x) => x.id === id);
    if (!p) continue;
    const reserva = reservaDoProduto(p);
    if (reserva == null) continue;
    const f = falhas.get(id) || { n: 0, custo: 0, n30: 0 };
    const mesas = Math.round(porProduto.get(id) || 0);
    const base = Math.max(mesas, 0) + f.n;
    const taxa = base > 0 ? f.n / base : 0;
    const taxaPct = Math.round(taxa * 1000) / 10;
    const estado = base < MIN_MESAS_PRODUTO ? "coletando" : taxaPct > reserva && (f.n30 >= MIN_FALHAS_AVISO || taxaPct >= reserva + FALHA_MUITO_ACIMA) ? "acima" : taxaPct < reserva ? "abaixo" : "ok";
    out.push({ produtoId: id, nome: p.nome, reserva, falhas: f.n, falhas30: f.n30, mesas, base, taxaPct, custoFalhas: r2(f.custo), estado });
  }
  return out.sort((a, b) => (a.estado === "acima" ? -1 : 0) - (b.estado === "acima" ? -1 : 0) || b.taxaPct - a.taxaPct);
}

/** Avisos do Início: produtos falhando acima da reserva do cadastro. */
export function avisosFalhaAlta(lista, mes) {
  return (lista || [])
    .filter((x) => x.estado === "acima")
    .map((x) => ({
      id: `falha-alta|${x.produtoId}|${mes}`,
      grupo: "atencao",
      ordem: 5,
      tom: "warn",
      titulo: `${x.nome}: falhando ${String(x.taxaPct).replace(".", ",")}% (reserva ${x.reserva}%)`,
      texto: `${x.falhas} falha${x.falhas === 1 ? "" : "s"} em ~${x.base} mesas desde ${ACERTO_FALHAS_DESDE.slice(8, 10)}/${ACERTO_FALHAS_DESDE.slice(5, 7)} — confira impressora, filamento, arquivo e a posição na mesa. Se continuar alto, suba a % de falhas do produto.`,
      ir: { aba: "registroImpressoes" },
      rotulo: "Ver falhas por produto",
    }));
}
