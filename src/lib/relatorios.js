// Relatórios exportáveis do consultor (24/10/2026, aprovado pelo Gustavo):
// modelos FIXOS (sempre o mesmo formato, pra comparar um mês com o outro).
// Montados só no clique ("Gerar"), a partir das contas que já existem:
// pedidos importados (somaPedidos), Ads (adsNaJanela/adsNoPeriodo), contas
// fixas (despesasFixasDoMes). PDF pelo próprio navegador ("salvar como PDF")
// e CSV das tabelas (abre no Excel). Nada aqui grava dado.
import { adsNoPeriodo, cascataDoPeriodo, despesasFixasDoMes, mesAnterior, somaPedidos } from "./resumoLoja.js";
import { adsNaJanela, pausasDoPeriodo, periodoLigado } from "./ads.js";
import { BRL } from "./format.js";

const num = (v) => Number(v) || 0;
const somarDias = (iso, n) => {
  const d = new Date(`${iso}T12:00:00`);
  d.setDate(d.getDate() + n);
  return d.toISOString().slice(0, 10);
};
const fimDoMes = (mes) => {
  const [a, m] = mes.split("-").map(Number);
  return `${mes}-${String(new Date(a, m, 0).getDate()).padStart(2, "0")}`;
};
const dm = (iso) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}` : "—");
const pct = (v) => (v == null || !isFinite(v) ? "—" : `${Math.round(v * 100)}%`);
const variacao = (a, b) => (b > 0 ? (a - b) / b : null);
const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
export const nomeDoMes = (mes) => `${MESES[Number(mes.slice(5, 7)) - 1]} de ${mes.slice(0, 4)}`;

export const MODELOS_RELATORIO = [
  { k: "fechamento", nome: "Fechamento do mês", quando: "todo dia 1, do mês que fechou", desc: "faturamento, taxas, custo, Ads, contas fixas, lucro líquido, mês × mês anterior, top produtos" },
  { k: "ads", nome: "Ads do mês", quando: "todo dia 1, do mês que fechou", desc: "gasto por anúncio, vendas via Ads, retorno — o que se pagou e o que não" },
  { k: "semana", nome: "Reunião da semana", quando: "toda segunda, da semana que passou", desc: "o que entrou, ideias da equipe (com crédito), o que foi decidido e se deu certo, produtos parados" },
  { k: "parados", nome: "Produtos parados", quando: "quando quiser (também vai na Reunião da semana)", desc: "sem venda há 30 dias ou mais — só informação" },
];

/** Segunda-feira da semana que passou (relatório da semana). */
export function semanaPassada(hoje) {
  const d = new Date(`${hoje}T12:00:00`).getDay(); // 0 dom
  const segundaAtual = somarDias(hoje, -((d + 6) % 7));
  return somarDias(segundaAtual, -7);
}
/** Período padrão de cada modelo. */
export function periodoPadrao(k, hoje) {
  if (k === "semana") return semanaPassada(hoje);
  if (k === "parados") return hoje;
  return mesAnterior(hoje.slice(0, 7));
}
/** Relatórios que o consultor oferece agora (período padrão ainda não gerado). */
export function relatoriosDevidos(gerados, hoje) {
  return ["fechamento", "ads", "semana"].filter((k) => (gerados || {})[k] !== periodoPadrao(k, hoje)).map((k) => ({ ...MODELOS_RELATORIO.find((m) => m.k === k), periodo: periodoPadrao(k, hoje) }));
}

// ---------- peças ----------
const paiDe = (it) => (it?.id?.startsWith("v:") && it.produtoId ? `p:${it.produtoId}` : it?.id);
function porProdutoPai(pedidos, de, ate, nomeDe) {
  const m = new Map();
  for (const p of pedidos || []) {
    if (!p.valido) continue;
    const d = String(p.data).slice(0, 10);
    if (d < de || d > ate) continue;
    const k = paiDe(p.item) || `sku:${p.sku}`;
    const g = m.get(k) || { nome: nomeDe(k) || p.item?.nome || p.sku, unidades: 0, vendas: 0, lucro: 0 };
    g.unidades += num(p.q);
    g.vendas += num(p.pago);
    g.lucro += num(p.lucro);
    m.set(k, g);
  }
  return [...m.values()];
}
const linhasDeAds = (linhasAds) => [...(linhasAds?.linhas || []), ...(linhasAds?.lojaLinha ? [linhasAds.lojaLinha] : [])];

/** Produtos e kits com preço salvo sem venda há ≥ dias (ou que nunca venderam). */
export function produtosParados({ pedidos, produtos = [], kits = [], precos = [], canais = [], linhasAds, hoje, dias = 30 }) {
  const ultima = new Map();
  for (const p of pedidos || []) {
    if (!p.valido || !p.item) continue;
    const k = paiDe(p.item);
    const d = String(p.data).slice(0, 10);
    if (!ultima.has(k) || ultima.get(k) < d) ultima.set(k, d);
  }
  const comPreco = new Set((precos || []).filter((x) => num(x.preco) > 0).map((x) => `${x.item_tipo === "kit" ? "k" : x.item_tipo === "variacao" ? "v" : "p"}:${x.item_id}`));
  const gasto = new Map();
  for (const l of linhasDeAds(linhasAds)) {
    const a = adsNaJanela(l.periodos || [], l.semanas || [], somarDias(hoje, -29), hoje);
    if (num(a?.gasto) > 0 && l.item?.id) gasto.set(l.item.id, (gasto.get(l.item.id) || 0) + num(a.gasto));
  }
  const limite = somarDias(hoje, -dias);
  const out = [];
  for (const it of [...produtos.map((p) => ({ id: `p:${p.id}`, nome: p.nome })), ...kits.map((k) => ({ id: `k:${k.id}`, nome: k.nome }))]) {
    if (!comPreco.has(it.id)) continue;
    const u = ultima.get(it.id) || null;
    if (u && u > limite) continue;
    out.push({ id: it.id, nome: it.nome, ultima: u, dias: u ? Math.round((new Date(`${hoje}T12:00:00`) - new Date(`${u}T12:00:00`)) / 86400000) : null, adsGasto: gasto.get(it.id) || 0 });
  }
  void canais;
  return out.sort((a, b) => (b.adsGasto > 0) - (a.adsGasto > 0) || (a.dias == null) - (b.dias == null) || (b.dias || 0) - (a.dias || 0));
}

// ---------- modelos ----------
// Relatório = { titulo, subtitulo, blocos: [{ tipo: "kpis", itens: [{rotulo, valor, sub}] } | { tipo: "tabela", titulo, colunas, linhas } | { tipo: "texto", titulo?, linhas }] }
export function relatorioFechamento(ctx, mes) {
  const { hoje } = ctx;
  const de = `${mes}-01`, ate = fimDoMes(mes) < hoje ? fimDoMes(mes) : hoje;
  const ma = mesAnterior(mes);
  return relatorioDoPeriodo(ctx, { de, ate, titulo: `Fechamento de ${nomeDoMes(mes)}`, aberto: ate < fimDoMes(mes), deA: `${ma}-01`, ateA: fimDoMes(ma), rotA: MESES[Number(ma.slice(5, 7)) - 1] });
}

/**
 * Relatório do faturamento ao lucro (28/10/2026, aprovado pela prévia): DUAS folhas.
 * Folha 1 = quanto sobrou e por quê (3 números grandes, a conta × período anterior, de
 * cada R$ 100, o que mudou — só fatos). Folha 2 = por canal, os 5 que mais deram lucro
 * e as contas fixas. Conta ÚNICA: cascataDoPeriodo (a mesma tabela do Resumo do mês).
 */
export function relatorioDoPeriodo(ctx, { de, ate, titulo, aberto = false, deA, ateA, rotA = "antes" }) {
  const { pedidos, linhasAds, lancamentos = [], nomeDe = () => null } = ctx;
  const c = cascataDoPeriodo({ pedidos, linhasAds, lancamentos, de, ate });
  const a = cascataDoPeriodo({ pedidos, linhasAds, lancamentos, de: deA, ate: ateA });
  const t = c.total, ta = a.total;
  const p100 = (v, base = t.pago) => (base > 0 ? `${Math.round((v / base) * 100)}%` : "—");
  const mud = (x, y) => {
    const v = variacao(x, y);
    return v == null ? "—" : `${v >= 0 ? "+" : ""}${Math.round(v * 100)}%`;
  };
  const r = (v) => BRL(v).replace("R$", "").trim();
  const margem = t.pago > 0 ? t.liquido / t.pago : null;
  const margemA = ta.pago > 0 ? ta.liquido / ta.pago : null;
  const linhaConta = (rot, k, cls, menos) => ({ c: [rot, r(t[k]), p100(menos ? t[k] : t[k]), ta.pago > 0 ? r(ta[k]) : "—", ta.pago > 0 ? mud(t[k], ta[k]) : "—"], cls });
  // o que mudou: só fatos
  const fatos = [];
  if (ta.pago > 0) fatos.push(`Faturou ${BRL(Math.abs(t.pago - ta.pago))} ${t.pago >= ta.pago ? "a mais" : "a menos"} que em ${rotA} (${mud(t.pago, ta.pago)}).`);
  const prods = porProdutoPai(pedidos, de, ate, nomeDe);
  const prodsA = new Map(porProdutoPai(pedidos, deA, ateA, nomeDe).map((g) => [g.nome, g]));
  if (ta.pago > 0 && prods.length) {
    const dif = prods.map((g) => ({ nome: g.nome, d: g.vendas - (prodsA.get(g.nome)?.vendas || 0) })).sort((x, y) => Math.abs(y.d) - Math.abs(x.d))[0];
    if (dif && Math.abs(dif.d) >= 1) fatos.push(`Quem mais mudou: ${dif.nome} (${dif.d >= 0 ? "+" : "−"}${BRL(Math.abs(dif.d))} de faturamento).`);
  }
  if (t.ads > 0) fatos.push(`Ads: ${BRL(t.ads)} (${p100(t.ads)} do faturado${ta.pago > 0 ? `; em ${rotA} ${p100(ta.ads, ta.pago)}` : ""}).`);
  if (t.bruto > 0) fatos.push(`Descontos (promo, cupom, rampa): ${BRL(t.descontos)} — ${p100(t.descontos, t.bruto)} do preço cheio${ta.bruto > 0 ? ` (${rotA}: ${p100(ta.descontos, ta.bruto)})` : ""}.`);
  if (t.devolvido > 0) fatos.push(`Devoluções: ${t.nDevolvidos} pedido${t.nDevolvidos === 1 ? "" : "s"}, ${BRL(t.devolvido)} — já fora do faturado.`);
  if (t.semCusto > 0) fatos.push(`${t.semCusto} item(ns) sem produto ligado (SKU não cadastrado): entram no faturado, sem custo.`);
  // contas fixas de cada mês do período
  const fixas = new Map();
  for (let m = de.slice(0, 7); m <= ate.slice(0, 7); m = mesSeguinte(m)) for (const x of despesasFixasDoMes(lancamentos, m).itens) fixas.set(x.descricao, (fixas.get(x.descricao) || 0) + num(x.valor));
  const top = prods.sort((x, y) => y.lucro - x.lucro).slice(0, 5);
  return {
    titulo,
    subtitulo: `${dm(de)} a ${dm(ate)}${aberto ? " (ainda aberto)" : ""} · ${t.nPedidos} pedidos importados · custo e taxas de hoje`,
    blocos: [
      {
        tipo: "grandes",
        itens: [
          { rotulo: "Faturou", valor: BRL(t.pago), sub: `${t.nPedidos} pedidos${ta.pago > 0 ? ` · ${mud(t.pago, ta.pago)} vs ${rotA}` : ""}` },
          { rotulo: "Sobrou pra você", valor: BRL(t.liquido), sub: `depois de tudo${ta.pago > 0 ? ` · ${mud(t.liquido, ta.liquido)}` : ""}` },
          { rotulo: "Margem final", valor: margem == null ? "—" : `${Math.round(margem * 100)}%`, sub: margemA == null ? "" : `${rotA}: ${Math.round(margemA * 100)}%` },
        ],
      },
      {
        tipo: "tabela",
        titulo: "1 · A conta do período",
        colunas: ["Conta", "Valor (R$)", "% do faturado", rotA.charAt(0).toUpperCase() + rotA.slice(1), "Mudou"],
        linhas: [
          linhaConta("Faturado", "pago", "tot"),
          linhaConta("− Plataformas (comissão + taxa fixa)", "taxas"),
          ...(t.afiliados > 0 || ta.afiliados > 0 ? [linhaConta("− Afiliados (comissão + taxa da Shopee)", "afiliados")] : []),
          linhaConta("− Impostos", "imposto"),
          linhaConta("− Custo dos produtos", "custo"),
          linhaConta("= Lucro bruto", "lucroBruto", "tot"),
          linhaConta("− Ads", "ads"),
          linhaConta("− Contas fixas", "fixas"),
          linhaConta("= Sobrou pra você", "liquido", "forte"),
        ],
      },
      {
        tipo: "barra",
        titulo: "2 · De cada R$ 100 que entraram",
        partes: t.pago > 0
          ? [
              { rot: "plataformas", v: (100 * t.taxas) / t.pago, cor: "#8a7f75" },
              ...(t.afiliados > 0 ? [{ rot: "afiliados", v: (100 * t.afiliados) / t.pago, cor: "#6f8f6a" }] : []),
              { rot: "impostos", v: (100 * t.imposto) / t.pago, cor: "#a69a8d" },
              { rot: "custo", v: (100 * t.custo) / t.pago, cor: "#5c6f7d" },
              { rot: "Ads", v: (100 * t.ads) / t.pago, cor: "#b98a2c" },
              { rot: "fixas", v: (100 * (t.fixas || 0)) / t.pago, cor: "#7a6a9a" },
              { rot: "sobrou", v: (100 * Math.max(0, t.liquido)) / t.pago, cor: "#c25a26" },
            ]
          : [],
      },
      { tipo: "lista", titulo: "3 · O que mudou", linhas: fatos.length ? fatos : ["Sem período anterior pra comparar."] },
      { tipo: "quebra" },
      { tipo: "tabela", titulo: "4 · Por canal", colunas: ["Canal", "Pedidos", "Faturado", "Lucro bruto", "Ads", "Depois do Ads", "Margem"], linhas: c.canais.map((k) => [k.nome, String(k.nPedidos), r(k.pago), r(k.lucroBruto), r(k.ads), r(k.depoisAds), p100(k.depoisAds, k.pago)]) },
      { tipo: "tabela", titulo: "5 · Os 5 que mais deram lucro", colunas: ["Produto", "Vendas (un.)", "Faturado", "Lucro", "Margem"], linhas: top.map((g) => [g.nome, String(g.unidades), r(g.vendas), r(g.lucro), pct(g.vendas > 0 ? g.lucro / g.vendas : null)]) },
      { tipo: "tabela", titulo: "6 · Contas fixas", colunas: ["Conta", "Valor (R$)"], linhas: fixas.size ? [...[...fixas].sort((x, y) => y[1] - x[1]).map(([k, v]) => [k, r(v)]), { c: ["Total", r(t.fixas || 0)], cls: "tot" }] : [] },
      { tipo: "texto", linhas: ["Valores em R$. Custo e taxas são os de hoje. O dinheiro que entrou de verdade está no Caixa. Contas fixas = as recorrentes de saída do Caixa (sem Ads, filamento e mercadoria, que já estão nas outras linhas)."] },
    ],
  };
}
const mesSeguinte = (m) => {
  const [a, mm] = m.split("-").map(Number);
  return mm === 12 ? `${a + 1}-01` : `${a}-${String(mm + 1).padStart(2, "0")}`;
};

// Situação do Ads HOJE (pelos períodos do app): ligado / pausado / encerrado.
function situacaoHoje(periodos, hoje) {
  const lig = (periodos || []).filter((p) => periodoLigado(p, hoje));
  if (!lig.length) return "encerrado";
  return lig.some((p) => !pausasDoPeriodo(p, hoje).pausado) ? "ligado" : "pausado";
}

// Dias em que o Ads do anúncio estava rodando (período ligado, fora das pausas),
// entre de e ate. Período sem fim = até `ate`.
export function diasComAds(periodos, de, ate) {
  const dias = new Set();
  for (const p of periodos || []) {
    const ini = String(p?.inicio || "").slice(0, 10);
    if (!ini) continue;
    const fim = p.fim ? String(p.fim).slice(0, 10) : ate;
    const pausas = [];
    let desde = null;
    for (const a of Array.isArray(p.ajustes) ? p.ajustes : []) {
      if (a?.tipo === "pausa" && !desde) desde = String(a.data).slice(0, 10);
      else if (a?.tipo === "volta" && desde) {
        pausas.push([desde, String(a.data).slice(0, 10)]);
        desde = null;
      }
    }
    if (desde) pausas.push([desde, "9999-12-31"]);
    for (let d = ini < de ? de : ini; d <= (fim > ate ? ate : fim); d = somarDias(d, 1)) {
      if (pausas.some(([a, b]) => d >= a && d < b)) continue;
      dias.add(d);
    }
  }
  return dias;
}

export const DIAS_BASE_ORGANICO = 90;
export const MIN_DIAS_SEM_ADS = 7;

// "O Ads trouxe a mais" (07/12/2026, aprovado pelo Gustavo): o ritmo do anúncio nos
// dias SEM Ads (até 90 dias antes, desde a 1ª venda dele, só dias cobertos pelos
// pedidos) × os dias com Ads no mês = o que viria de qualquer jeito. O que passou
// disso é o que o Ads trouxe a mais (nunca mais que as vendas via Ads).
// Pedidos do anúncio: [{ d, q }]. → { semAdsDia, diasSemAds, esperado, aMais } | null.
export function vendasAMais({ pedidosDoAnuncio, diasAds, de, ate, ultimoDia, vendasViaAds }) {
  const fim = ultimoDia && ultimoDia < ate ? ultimoDia : ate;
  const primeira = (pedidosDoAnuncio || []).reduce((m, p) => (!m || p.d < m ? p.d : m), null);
  if (!primeira) return null;
  let ini = somarDias(fim, -DIAS_BASE_ORGANICO);
  if (primeira > ini) ini = primeira;
  const porDia = new Map();
  for (const p of pedidosDoAnuncio) porDia.set(p.d, (porDia.get(p.d) || 0) + num(p.q));
  let diasSem = 0, unSem = 0, diasCom = 0, unCom = 0;
  for (let d = ini; d <= fim; d = somarDias(d, 1)) {
    if (diasAds.has(d)) {
      if (d >= de) {
        diasCom++;
        unCom += porDia.get(d) || 0;
      }
    } else {
      diasSem++;
      unSem += porDia.get(d) || 0;
    }
  }
  if (diasSem < MIN_DIAS_SEM_ADS || !diasCom) return { semBase: true, diasSemAds: diasSem };
  const semAdsDia = unSem / diasSem;
  const esperado = semAdsDia * diasCom;
  const aMais = Math.min(num(vendasViaAds), Math.max(0, unCom - esperado));
  return { semAdsDia, diasSemAds: diasSem, diasComAds: diasCom, vendidas: unCom, esperado, aMais };
}

// Lucro das vendas via Ads com número REAL (26/10/2026, Gustavo: "as
// informações devem ser reais"): vendas via Ads = CSV da Shopee, mas nunca
// mais que as unidades PAGAS do anúncio nos pedidos importados (a Shopee conta
// pedido não pago/cancelado); lucro por venda = o dos pedidos do anúncio no
// período (com promo, cupom e desconto que o cliente teve) — sem pedido, o do
// preço de hoje (marcado com *).
// Cruzamento (07/12/2026): GMV Max da Loja só fica com as vendas PAGAS do canal que
// ainda não foram creditadas ao Ads próprio de algum anúncio (nunca a mesma venda 2×)
// e com o lucro médio dessas vendas; o total creditado ao Ads é conferido com o
// lucro bruto do "Estou ganhando?" (cascataDoPeriodo).
export function relatorioAds(ctx, mes) {
  const { linhasAds, hoje, pedidos = [], anuncioDoPedido, lancamentos = [] } = ctx;
  const de = `${mes}-01`, ate = fimDoMes(mes) < hoje ? fimDoMes(mes) : hoje;
  const validos = (pedidos || []).filter((p) => p.valido && String(p.data).slice(0, 10) >= de && String(p.data).slice(0, 10) <= ate);
  const ultimoPedido = new Map(); // canal → último dia com pedido importado
  for (const p of pedidos || []) {
    const d = String(p.data).slice(0, 10);
    if (!ultimoPedido.has(p.canal_id) || ultimoPedido.get(p.canal_id) < d) ultimoPedido.set(p.canal_id, d);
  }
  const linhas = [];
  let gasto = 0, lucroAds = 0, estimado = false, cortou = false, cortouLoja = false;
  let ateCsv = null, atePed = null;
  const creditado = new Map(); // canal → { un, lucro } já dado ao Ads próprio dos anúncios
  const doAnuncio = (l) => (p) => {
    const an = anuncioDoPedido ? anuncioDoPedido(p) : null;
    return an && an.tipo === l.tipo && an.id === l.id;
  };
  const todas = linhasDeAds(linhasAds);
  const ordem = [...todas.filter((l) => l.tipo !== "loja"), ...todas.filter((l) => l.tipo === "loja")];
  for (const l of ordem) {
    const a = adsNaJanela(l.periodos || [], l.semanas || [], de, ate);
    if (!(num(a?.gasto) > 0)) continue;
    const fimCsv = a.ate || ate;
    if (a.ate && (!ateCsv || a.ate > ateCsv)) ateCsv = a.ate;
    const ehLoja = l.tipo === "loja";
    const canalId = l.canal?.id;
    const cobre = (ultimoPedido.get(canalId) || "") >= fimCsv;
    if (ultimoPedido.get(canalId) && (!atePed || ultimoPedido.get(canalId) > atePed)) atePed = ultimoPedido.get(canalId);
    let vendas = num(a.vendas);
    let porVenda = null, fonte = "", inc = null, deAf = 0;
    if (ehLoja) {
      const doCanal = validos.filter((p) => (!canalId || p.canal_id === canalId) && String(p.data).slice(0, 10) <= fimCsv);
      const cr = creditado.get(canalId) || { un: 0, lucro: 0 };
      const un = Math.max(0, doCanal.reduce((t, p) => t + num(p.q), 0) - cr.un);
      const lu = doCanal.reduce((t, p) => t + num(p.lucro), 0) - cr.lucro;
      if (cobre && vendas > un) {
        vendas = un;
        cortouLoja = true;
      }
      porVenda = un > 0 ? lu / un : null;
      fonte = "vendas não creditadas a outro Ads";
    } else {
      const meus = validos.filter((p) => p.canal_id === canalId && String(p.data).slice(0, 10) <= fimCsv && doAnuncio(l)(p));
      const un = meus.reduce((t, p) => t + num(p.q), 0);
      // pedidos pagos deste anúncio que também vieram de afiliado (relatório de conversão)
      deAf = meus.filter((p) => num(p.afiliado) > 0).reduce((t, p) => t + num(p.q), 0);
      if (cobre && vendas > un) {
        vendas = un;
        cortou = true;
      }
      if (un > 0) {
        porVenda = meus.reduce((t, p) => t + num(p.lucro), 0) / un;
        fonte = "pedidos";
      } else if (l.lucro != null) {
        porVenda = num(l.lucro);
        fonte = "preço de hoje*";
        estimado = true;
      }
      const cr = creditado.get(canalId) || { un: 0, lucro: 0 };
      creditado.set(canalId, { un: cr.un + vendas, lucro: cr.lucro + (porVenda != null ? vendas * porVenda : 0) });
      // o que o Ads trouxe A MAIS (ritmo sem Ads × dias com Ads)
      const hist = (pedidos || []).filter((p) => p.valido && p.canal_id === canalId && doAnuncio(l)(p)).map((p) => ({ d: String(p.data).slice(0, 10), q: num(p.q) }));
      const base0 = somarDias(fimCsv, -DIAS_BASE_ORGANICO);
      inc = vendasAMais({ pedidosDoAnuncio: hist, diasAds: diasComAds(l.periodos, base0 < de ? base0 : de, fimCsv), de, ate: fimCsv, ultimoDia: ultimoPedido.get(canalId), vendasViaAds: vendas });
    }
    const lucro = porVenda != null ? vendas * porVenda : null;
    const retorno = lucro != null && a.gasto > 0 ? lucro / a.gasto : null;
    const lucroMais = inc && !inc.semBase && porVenda != null ? inc.aMais * porVenda : null;
    gasto += num(a.gasto);
    lucroAds += num(lucro);
    const hojeSt = situacaoHoje(l.periodos, hoje);
    const fazer = retorno == null ? "—" : retorno >= 1 ? (hojeSt === "ligado" ? "manter" : "—") : hojeSt === "ligado" ? "pausar ou revisar o anúncio" : "parado ✓";
    linhas.push({ nome: l.item?.nome || l.nome || "—", canal: l.canal?.nome || "—", hoje: hojeSt, gasto: num(a.gasto), vendas, csvVendas: num(a.vendas), porVenda, fonte, lucro, sobrou: lucro != null ? lucro - num(a.gasto) : null, retorno, fazer, inc, lucroMais, sobrouMais: lucroMais != null ? lucroMais - num(a.gasto) : null, ehLoja, deAf: Math.min(deAf, vendas) });
  }
  linhas.sort((a, b) => b.gasto - a.gasto);
  const medidas = linhas.filter((x) => x.retorno != null);
  const pagaram = medidas.filter((x) => x.retorno >= 1);
  const sobrou = lucroAds - gasto;
  const fmtV = (x) => x.toLocaleString("pt-BR", { maximumFractionDigits: 1 });
  // conferência com o "Estou ganhando?" (mesma conta do app inteiro)
  const cas = cascataDoPeriodo({ pedidos, linhasAds, lancamentos, de, ate }).total;
  const passou = lucroAds > num(cas.lucroBruto) + 0.5;
  const comBase = linhas.filter((x) => x.lucroMais != null);
  const notas = [
    `Vendas via Ads: CSV do Shopee Ads${ateCsv ? ` até ${dm(ateCsv)}` : ""}. Lucro por venda: o REAL dos pedidos pagos de cada anúncio${atePed ? ` (importados até ${dm(atePed)})` : ""} — já com promo, cupom e desconto.`,
    ...(cortou ? ["Quando o CSV conta mais vendas que os pedidos pagos (a Shopee conta pedido não pago ou cancelado), vale o número dos pedidos — o do CSV fica entre parênteses."] : []),
    ...(linhas.some((x) => x.deAf > 0) ? ["“também de afiliado”: pedidos pagos do anúncio que aparecem no relatório de conversão de afiliados — o cliente clicou no Ads e no link do afiliado; a Shopee conta nos dois e o lucro dessas vendas já está sem a comissão do afiliado."] : []),
    ...(estimado ? ["* anúncio sem pedido pago no período: lucro por venda estimado pelo preço de hoje."] : []),
    `GMV Max da Loja: só as vendas pagas do canal que NÃO foram creditadas ao Ads próprio de outro anúncio (a mesma venda nunca conta 2×), com o lucro médio delas${cortouLoja ? " — o número da Shopee fica entre parênteses" : ""}.`,
    "“O Ads trouxe a mais”: o ritmo de vendas do anúncio nos dias SEM Ads (até 90 dias antes) × os dias com Ads no mês = o que viria de qualquer jeito; o que passou disso é o que o Ads trouxe. Produto de época (Natal) vende pouco fora da temporada — nesse caso o “a mais” sai otimista.",
  ];
  return {
    titulo: `Ads de ${nomeDoMes(mes)}`,
    subtitulo: `${dm(de)} a ${dm(ate)} · retorno = lucro das vendas via Ads ÷ gasto · sobrou = lucro − gasto`,
    blocos: [
      {
        tipo: "kpis",
        itens: [
          { rotulo: "Gasto de Ads", valor: BRL(gasto), sub: `${linhas.length} campanha${linhas.length === 1 ? "" : "s"}` },
          { rotulo: "Lucro das vendas via Ads", valor: BRL(lucroAds), sub: "pedidos reais, antes do Ads" },
          { rotulo: "Sobrou depois do Ads", valor: BRL(sobrou), sub: sobrou >= 0 ? "o Ads se pagou no total" : "o Ads custou mais do que trouxe" },
          { rotulo: "Retorno geral", valor: gasto > 0 ? `${(lucroAds / gasto).toFixed(2).replace(".", ",")}×` : "—", sub: "cada R$ 1 voltou isso de lucro" },
          { rotulo: "Se pagaram", valor: `${pagaram.length} de ${medidas.length}`, sub: "retorno ≥ 1×" },
          ...(comBase.length ? [{ rotulo: "Sobrou de verdade", valor: BRL(comBase.reduce((t, x) => t + x.sobrouMais, 0)), sub: "só o que o Ads trouxe a mais (sem GMV Max)" }] : []),
        ],
      },
      {
        tipo: "tabela",
        titulo: "Por anúncio",
        colunas: ["Anúncio", "Hoje", "Gasto", "Vendas via Ads", "Lucro/venda", "Lucro dessas vendas", "Sobrou", "Retorno", "O Ads trouxe a mais", "Sobrou de verdade", "O que fazer"],
        linhas: linhas.map((x) => [
          `${x.nome} (${x.canal})`,
          x.hoje,
          BRL(x.gasto),
          `${fmtV(x.vendas)}${x.csvVendas > x.vendas + 0.05 ? ` (CSV ${fmtV(x.csvVendas)})` : ""}${x.deAf > 0 ? ` · ${fmtV(x.deAf)} também de afiliado` : ""}`,
          x.porVenda != null ? `${BRL(x.porVenda)}${x.fonte === "preço de hoje*" ? "*" : ""}` : "—",
          x.lucro != null ? BRL(x.lucro) : "—",
          x.sobrou != null ? BRL(x.sobrou) : "—",
          x.retorno != null ? `${x.retorno.toFixed(2).replace(".", ",")}×` : "—",
          x.ehLoja ? "não dá pra separar" : !x.inc ? "—" : x.inc.semBase ? "sem base (poucos dias sem Ads)" : `${fmtV(x.inc.aMais)} de ${fmtV(x.vendas)} (sem Ads ~${fmtV(x.inc.esperado)})`,
          x.sobrouMais != null ? BRL(x.sobrouMais) : "—",
          x.fazer,
        ]),
      },
      {
        tipo: "texto",
        titulo: "Conferência com o “Estou ganhando?”",
        linhas: [
          `Lucro bruto de TODAS as vendas do mês: ${BRL(cas.lucroBruto)} · Ads do mês: ${BRL(cas.ads)} · sobrou depois do Ads (loja inteira): ${BRL(cas.depoisAds)}.`,
          `Este relatório credita ao Ads ${BRL(lucroAds)} de lucro (${cas.lucroBruto > 0 ? pct(lucroAds / cas.lucroBruto) : "—"} do lucro bruto)${Math.abs(num(cas.ads) - gasto) >= 1 ? ` e soma ${BRL(gasto)} de gasto (a diferença vem das datas dos CSVs)` : ""}.`,
          passou
            ? "⚠ Não bate: o relatório credita ao Ads mais lucro do que a loja teve no mês inteiro — algum número de vendas via Ads está maior que o real. Vale o “Estou ganhando?”."
            : "✓ Bate: o lucro creditado ao Ads cabe dentro do lucro bruto do mês.",
          ...(comBase.length
            ? [`Pelo que o Ads trouxe A MAIS (sem as vendas que viriam de qualquer jeito), os anúncios com base sobraram ${BRL(comBase.reduce((t, x) => t + x.sobrouMais, 0))} depois do gasto deles.`]
            : []),
        ],
      },
      { tipo: "texto", titulo: "De onde vêm os números", linhas: notas },
    ],
  };
}

export function relatorioParados(ctx) {
  const lista = produtosParados(ctx);
  return {
    titulo: "Produtos parados",
    subtitulo: `sem venda há 30 dias ou mais (até ${dm(ctx.hoje)}) · só informação — não é aviso`,
    blocos: [
      { tipo: "texto", linhas: [lista.length ? `${lista.length} produto${lista.length === 1 ? "" : "s"} com preço salvo sem venda há 30 dias ou mais. ${lista.some((x) => x.adsGasto > 0) ? "Atenção aos que ainda gastam Ads." : "Nenhum deles está gastando Ads."}` : "Nenhum produto parado ✓"] },
      ...(lista.length ? [{ tipo: "tabela", titulo: "Lista", colunas: ["Produto", "Última venda", "Dias sem vender", "Ads nos últimos 30 dias"], linhas: lista.map((x) => [x.nome, x.ultima ? dm(x.ultima) : "nunca vendeu", x.dias != null ? String(x.dias) : "—", x.adsGasto > 0 ? `${BRL(x.adsGasto)} ⚠` : "—"]) }] : []),
    ],
  };
}

export function relatorioSemana(ctx, segunda) {
  const { pedidos, linhasAds, registros = [], ideias = [], nomes = {}, funcoes = {}, nomeDe } = ctx;
  const domingo = somarDias(segunda, 6);
  const segA = somarDias(segunda, -7), domA = somarDias(segunda, -1);
  const p = somaPedidos(pedidos, segunda, domingo), pA = somaPedidos(pedidos, segA, domA);
  const ads = adsNoPeriodo(linhasAds, segunda, domingo), adsA = adsNoPeriodo(linhasAds, segA, domA);
  const v = (a, b) => (variacao(a, b) == null ? "" : `${variacao(a, b) >= 0 ? "+" : ""}${pct(variacao(a, b))} vs semana anterior`);
  const top = porProdutoPai(pedidos, segunda, domingo, nomeDe).sort((a, b) => b.lucro - a.lucro).slice(0, 5);
  // decisões tomadas na semana (consultor) e o que já deu resultado
  const decisoes = [];
  const STATUS = { quero: "levar pro Claude", aprovada: "aprovou", "agora-nao": "deixou pra depois", nunca: "não quer mais", levada: "levou pro Claude" };
  for (const r of registros) {
    if (r.tipo !== "consultoria") continue;
    for (const h of r.dados?.historico || []) if (h.data >= segunda && h.data <= domingo) decisoes.push([dm(h.data), r.dados?.titulo || r.chave, STATUS[h.status] || h.status, r.dados?.credito || ""]);
  }
  const resultados = [];
  for (const r of registros) {
    if (r.tipo !== "consultoria") continue;
    for (const res of r.dados?.resultados || []) if (res.em >= segunda && res.em <= domingo) resultados.push([r.dados?.titulo || r.chave, res.status === "resolveu" ? `✓ resolveu em ${res.dias} dias` : `continuou depois de ${res.dias} dias`]);
  }
  const parados = relatorioParados(ctx);
  // afiliados da semana (relatório de conversão da Shopee): pedidos e o que custaram
  const afSemana = (de, ate) => {
    const ps = (pedidos || []).filter((x) => x.valido && num(x.afiliado) > 0 && String(x.data).slice(0, 10) >= de && String(x.data).slice(0, 10) <= ate);
    return { custo: ps.reduce((t, x) => t + num(x.afiliado), 0), pedidos: new Set(ps.map((x) => x.pedido)).size, lucro: ps.reduce((t, x) => t + num(x.lucro), 0) };
  };
  const af = afSemana(segunda, domingo), afA = afSemana(segA, domA);
  return {
    titulo: `Reunião da semana — ${dm(segunda)} a ${dm(domingo)}`,
    subtitulo: "o que entrou, ideias da equipe, o que foi decidido e o que deu certo",
    blocos: [
      {
        tipo: "kpis",
        itens: [
          { rotulo: "Vendas", valor: BRL(p.vendas), sub: `${p.pedidos ?? "—"} pedidos · ${v(p.vendas, pA.vendas)}` },
          { rotulo: "Lucro antes do Ads", valor: BRL(p.lucro), sub: v(p.lucro, pA.lucro) },
          { rotulo: "Ads", valor: BRL(ads), sub: v(ads, adsA) },
          { rotulo: "Depois do Ads", valor: BRL(p.lucro - ads), sub: v(p.lucro - ads, pA.lucro - adsA) },
          ...(af.pedidos || afA.pedidos ? [{ rotulo: "Afiliados", valor: BRL(af.custo), sub: `${af.pedidos} pedido${af.pedidos === 1 ? "" : "s"} · lucro depois da comissão ${BRL(af.lucro)}${afA.pedidos ? ` (antes: ${afA.pedidos} pedidos)` : ""}` }] : []),
        ],
      },
      { tipo: "tabela", titulo: "Quem mais deu lucro na semana", colunas: ["Produto", "Un.", "Vendas", "Lucro"], linhas: top.map((g) => [g.nome, String(g.unidades), BRL(g.vendas), BRL(g.lucro)]) },
      { tipo: "tabela", titulo: "💡 Ideias da equipe (pra decidir)", colunas: ["Ideia", "De quem", "Por quê", "Como saber se deu certo"], linhas: ideias.map((d) => [d.titulo, `${nomes[d.de] || d.de}${funcoes[d.de] ? ` (${funcoes[d.de]})` : ""}`, d.porque, d.comoSaber]) },
      { tipo: "tabela", titulo: "Decisões da semana", colunas: ["Dia", "Assunto", "Decisão", "Crédito"], linhas: decisoes },
      { tipo: "tabela", titulo: "Deu certo?", colunas: ["Assunto", "Resultado"], linhas: resultados },
      ...parados.blocos.map((b) => ({ ...b, titulo: b.tipo === "tabela" ? "Produtos parados (só informação)" : b.titulo })),
    ],
  };
}

/** Fechamento do ano (13/12/2026): recebe o resultado de fechamentoDoAno (lib/fechamentoAno.js). */
export function relatorioDoAno({ fechamento: f, medalhas = {} }) {
  const t = f.total;
  const r = (v) => BRL(v).replace("R$", "").trim();
  const p = (v, b) => (b > 0 ? `${Math.round((v / b) * 100)}%` : "—");
  const marcos = [];
  if (f.melhor) marcos.push(`Melhor mês: ${f.melhor.rotulo} (${BRL(f.melhor.faturado)} faturados).`);
  if (Object.keys(medalhas).length) marcos.push(`Medalhas: ${Object.entries(medalhas).map(([n, q]) => `${q} ${n}`).join(" · ")}.`);
  if (f.epoca != null) marcos.push(`Produto de época: ${Math.round(f.epoca * 100)}% do lucro bruto do ano.`);
  if (t.devolvido > 0) marcos.push(`Devoluções: ${BRL(t.devolvido)} (fora do faturado).`);
  if (f.base) marcos.push(`Ritmo dos últimos 3 meses fechados: ${BRL(f.base)}/mês — num ano assim, ~${BRL(f.meta)}.`);
  return {
    titulo: `Fechamento de ${f.ano}`,
    subtitulo: `${dm(f.de)} a ${dm(f.ate)}${f.aberto ? " (o ano ainda não fechou)" : ""} · ${t.nPedidos} pedidos · custo do dia de cada venda`,
    blocos: [
      {
        tipo: "grandes",
        itens: [
          { rotulo: "Faturou", valor: BRL(t.pago), sub: `${t.nPedidos} pedidos` },
          { rotulo: "Sobrou pra você", valor: BRL(t.liquido || 0), sub: "depois de tudo" },
          { rotulo: "Margem final", valor: p(t.liquido || 0, t.pago), sub: "" },
        ],
      },
      {
        tipo: "tabela",
        titulo: "1 · A conta do ano",
        colunas: ["Conta", "Valor (R$)", "% do faturado"],
        linhas: [
          { c: ["Faturado", r(t.pago), "100%"], cls: "tot" },
          ["− Plataformas", r(t.taxas), p(t.taxas, t.pago)],
          ...(t.afiliados > 0 ? [["− Afiliados", r(t.afiliados), p(t.afiliados, t.pago)]] : []),
          ["− Impostos", r(t.imposto), p(t.imposto, t.pago)],
          ["− Custo dos produtos", r(t.custo), p(t.custo, t.pago)],
          { c: ["= Lucro bruto", r(t.lucroBruto), p(t.lucroBruto, t.pago)], cls: "tot" },
          ["− Ads", r(t.ads), p(t.ads, t.pago)],
          ["− Contas fixas", r(t.fixas || 0), p(t.fixas || 0, t.pago)],
          { c: ["= Sobrou pra você", r(t.liquido || 0), p(t.liquido || 0, t.pago)], cls: "forte" },
        ],
      },
      { tipo: "tabela", titulo: "2 · Mês a mês", colunas: ["Mês", "Faturado", "Lucro bruto", "Ads", "Sobrou pra você"], linhas: f.meses.map((m) => [`${m.rotulo}${m.parcial ? " (aberto)" : ""}`, r(m.faturado), r(m.lucroBruto), r(m.ads), r(m.sobrou)]) },
      { tipo: "lista", titulo: "3 · Marcos do ano", linhas: marcos.length ? marcos : ["—"] },
      { tipo: "tabela", titulo: "4 · Os 5 que mais deram lucro", colunas: ["Produto", "Vendas (un.)", "Faturado", "Lucro bruto"], linhas: f.top.map((g) => [g.nome, String(g.unidades), r(g.faturado), r(g.lucro)]) },
      { tipo: "texto", linhas: ["Mesma conta do \"Do faturamento ao lucro\" (Dinheiro → Estou ganhando?). O dinheiro que entrou de verdade está no Caixa."] },
    ],
  };
}

export function montarRelatorio(k, ctx, periodo) {
  if (k === "fechamento") return relatorioFechamento(ctx, periodo);
  if (k === "ads") return relatorioAds(ctx, periodo);
  if (k === "semana") return relatorioSemana(ctx, periodo);
  return relatorioParados(ctx);
}

// ---------- saída: PDF (impressão do navegador) e CSV ----------
const esc = (t) => String(t ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
export function htmlDoRelatorio(rel, nomeLoja) {
  const blocos = rel.blocos
    .map((b) => {
      if (b.tipo === "kpis") return `<div class="kpis">${b.itens.map((i) => `<div class="kpi"><span>${esc(i.rotulo)}</span><b>${esc(i.valor)}</b><small>${esc(i.sub || "")}</small></div>`).join("")}</div>`;
      if (b.tipo === "grandes") return `<div class="grandes">${b.itens.map((i) => `<div class="g"><span>${esc(i.rotulo)}</span><b>${esc(i.valor)}</b><small>${esc(i.sub || "")}</small></div>`).join("")}</div>`;
      if (b.tipo === "texto") return `${b.titulo ? `<h2>${esc(b.titulo)}</h2>` : ""}${b.linhas.map((l) => `<p class="nota">${esc(l)}</p>`).join("")}`;
      if (b.tipo === "lista") return `<h2>${esc(b.titulo)}</h2><ul>${b.linhas.map((l) => `<li>${esc(l)}</li>`).join("")}</ul>`;
      if (b.tipo === "quebra") return `<div class="quebra"></div>`;
      if (b.tipo === "barra") {
        const ps = (b.partes || []).filter((x) => x.v >= 0.5);
        return `<h2>${esc(b.titulo)}</h2>${ps.length ? `<div class="barra">${ps.map((x) => `<span style="flex:${x.v.toFixed(2)};background:${x.cor}">${x.v >= 7 ? `${Math.round(x.v)} ${esc(x.rot)}` : Math.round(x.v)}</span>`).join("")}</div><p class="leg">${ps.map((x) => `<i style="background:${x.cor}"></i>${esc(x.rot)} ${Math.round(x.v)}`).join(" · ")}</p>` : `<p class="vazio">nada no período</p>`}`;
      }
      const cel = (l) => (Array.isArray(l) ? { c: l } : l);
      return `<h2>${esc(b.titulo)}</h2>${b.linhas.length ? `<table><thead><tr>${b.colunas.map((c, i) => `<th${i ? ' class="n"' : ""}>${esc(c)}</th>`).join("")}</tr></thead><tbody>${b.linhas.map((l) => `<tr${cel(l).cls ? ` class="${cel(l).cls}"` : ""}>${cel(l).c.map((c, i) => `<td${i ? ' class="n"' : ""}>${esc(c)}</td>`).join("")}</tr>`).join("")}</tbody></table>` : `<p class="vazio">nada no período</p>`}`;
    })
    .join("");
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>${esc(rel.titulo)} — ${esc(nomeLoja)}</title><style>
body{font-family:Manrope,Segoe UI,Arial,sans-serif;color:#1b1a1d;margin:24px;font-size:12px}
header{border-bottom:3px solid #d2622b;padding-bottom:8px;margin-bottom:14px}
header small{color:#d2622b;font-weight:800;letter-spacing:.06em;text-transform:uppercase}
h1{font-size:20px;margin:2px 0}header p{margin:0;color:#666}
h2{font-size:13px;margin:16px 0 6px;border-bottom:1px solid #ddd;padding-bottom:3px}
.kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(120px,1fr));gap:8px}
.kpi{border:1px solid #ddd;border-radius:8px;padding:6px 8px}.kpi span{display:block;font-size:10px;color:#777;text-transform:uppercase;letter-spacing:.05em}
.kpi b{font-size:16px;display:block}.kpi small{color:#666}
table{width:100%;border-collapse:collapse}th,td{border-bottom:1px solid #eee;padding:4px 6px;text-align:left;vertical-align:top}th{background:#f6f3ee;font-size:11px}
td.n,th.n{text-align:right;font-variant-numeric:tabular-nums}tr.tot td{font-weight:800;background:#f6f3ee}tr.forte td{font-weight:800;font-size:13px;background:#fbe7dc;color:#9c4317}
.grandes{display:grid;grid-template-columns:repeat(3,1fr);gap:10px;margin:4px 0 6px}.g{border:1px solid #ddd;border-radius:10px;padding:10px 12px}
.g span{display:block;font-size:10px;color:#777;text-transform:uppercase;letter-spacing:.06em;font-weight:800}.g b{display:block;font-size:22px;font-variant-numeric:tabular-nums}.g small{color:#666}
.barra{display:flex;height:26px;border-radius:6px;overflow:hidden;font-size:10px;font-weight:700;color:#fff;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.barra span{display:flex;align-items:center;justify-content:center;overflow:hidden;white-space:nowrap}
.leg{color:#555;font-size:11px;margin:5px 0 0}.leg i{display:inline-block;width:9px;height:9px;border-radius:2px;margin-right:4px;-webkit-print-color-adjust:exact;print-color-adjust:exact}
ul{margin:0;padding-left:18px}li{margin:2px 0}.nota{color:#777;font-size:11px}
.quebra{break-after:page;page-break-after:always;height:0}
.vazio{color:#999}footer{margin-top:18px;color:#999;font-size:10px}
@page{margin:14mm}</style></head><body>
<header><small>Margem Real · ${esc(nomeLoja)}</small><h1>${esc(rel.titulo)}</h1><p>${esc(rel.subtitulo)}</p></header>${blocos}
<footer>Gerado pelo consultor da Sede em ${new Date().toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })}. Estimativa com custo e taxas de hoje — o dinheiro real está no Caixa.</footer></body></html>`;
}
/** Abre a janela de impressão do navegador (escolha "Salvar como PDF"). */
export function imprimirRelatorio(rel, nomeLoja) {
  const f = document.createElement("iframe");
  f.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0";
  document.body.appendChild(f);
  const doc = f.contentWindow.document;
  doc.open();
  doc.write(htmlDoRelatorio(rel, nomeLoja));
  doc.close();
  setTimeout(() => {
    f.contentWindow.focus();
    f.contentWindow.print();
    setTimeout(() => f.remove(), 60000);
  }, 300);
}
/** CSV com todas as tabelas (";" e vírgula decimal, como o resto do app). */
export function csvDoRelatorio(rel) {
  const cel = (c) => `"${String(c ?? "").replace(/"/g, '""')}"`;
  const l = [cel(rel.titulo), cel(rel.subtitulo), ""];
  for (const b of rel.blocos) {
    if (b.tipo === "kpis" || b.tipo === "grandes") {
      for (const i of b.itens) l.push([i.rotulo, i.valor, i.sub || ""].map(cel).join(";"));
      l.push("");
    } else if (b.tipo === "tabela") {
      l.push(cel(b.titulo), b.colunas.map(cel).join(";"), ...b.linhas.map((x) => (Array.isArray(x) ? x : x.c).map(cel).join(";")), "");
    } else if (b.tipo === "lista") {
      l.push(cel(b.titulo), ...b.linhas.map(cel), "");
    } else if (b.tipo === "barra") {
      l.push(cel(b.titulo), ...(b.partes || []).map((x) => [x.rot, `${Math.round(x.v)}`].map(cel).join(";")), "");
    }
  }
  return l.join("\r\n");
}
export function baixarCsvRelatorio(rel, nomeArquivo) {
  const blob = new Blob(["﻿" + csvDoRelatorio(rel)], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = nomeArquivo;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
