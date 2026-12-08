// Início → "Como a loja está" e "Seus produtos" (24/10/2026). Só lê os pedidos
// importados (enriquecer: pago, lucro com custo e taxas de HOJE) e o gasto de
// Ads pela MESMA conta do teto / Resumo do mês (gastoAdsNaJanela).
import { acertoDeFalhas } from "./acertos.js";
import { gastoAdsNaJanela } from "./ads.js";
import { somarPartes } from "./dinheiroResumo.js";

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
const mesAnterior = (mes) => {
  const [a, m] = mes.split("-").map(Number);
  const d = new Date(a, m - 2, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
};

/** Ads de todos os períodos (produtos, anúncios com vários itens, campanha da loja) entre de e ate. */
export function adsNoPeriodo(linhasAds, de, ate) {
  const ls = [...(linhasAds?.linhas || []), ...(linhasAds?.lojaLinha ? [linhasAds.lojaLinha] : [])];
  let t = 0;
  for (const l of ls) t += gastoAdsNaJanela(l.periodos || [], l.semanas || [], de, ate);
  return Math.round(t * 100) / 100;
}

/**
 * Lucro de UMA linha de pedido, a conta ÚNICA do app pro dinheiro (31/10/2026 — o card
 * "depois do Ads" e a tabela "Do faturamento ao lucro" davam números diferentes):
 * pago − plataformas (comissão + taxa fixa) − imposto − custo. Linha com valor R$ 0
 * (brinde/peça que foi junto) desconta o custo; item sem SKU cadastrado fica sem custo
 * (aviso "sem custo"). Mesma conta do lucroNoPreco quando há item e preço.
 */
export function lucroDaLinha(p) {
  const pago = num(p.pago);
  return pago - Math.max(0, pago - num(p.recebe ?? pago)) - num(p.imposto) - num(p.custo);
}

/** Pedidos válidos de de a ate → { pedidos, unidades, vendas (pago), lucro (antes do Ads), semCusto }. */
export function somaPedidos(linhas, de, ate) {
  const ped = new Set();
  const t = { unidades: 0, vendas: 0, lucro: 0, semCusto: 0 };
  for (const p of linhas || []) {
    if (!p.valido) continue;
    const d = String(p.data).slice(0, 10);
    if (d < de || d > ate) continue;
    ped.add(p.pedido);
    t.unidades += num(p.q);
    t.vendas += num(p.pago);
    if (!p.item) t.semCusto++;
    t.lucro += lucroDaLinha(p);
  }
  return { ...t, pedidos: ped.size };
}

/**
 * Mês até hoje × o mesmo pedaço do mês anterior (dia 1 até o mesmo dia).
 * → { de, ate, atual, antes, ads, adsAntes, ritmo (vendas projetadas no mês) }
 */
export function comoEstaALoja({ pedidos, linhasAds, hoje, lancamentos = null }) {
  const mes = hoje.slice(0, 7);
  const de = `${mes}-01`;
  const dia = Number(hoje.slice(8, 10));
  const ma = mesAnterior(mes);
  const fimAnt = fimDoMes(ma);
  const ateAnt = `${ma}-${String(dia).padStart(2, "0")}` > fimAnt ? fimAnt : `${ma}-${String(dia).padStart(2, "0")}`;
  const atual = somaPedidos(pedidos, de, hoje);
  const antes = somaPedidos(pedidos, `${ma}-01`, ateAnt);
  const ads = adsNoPeriodo(linhasAds, de, hoje);
  const adsAntes = adsNoPeriodo(linhasAds, `${ma}-01`, ateAnt);
  const diasMes = Number(fimDoMes(mes).slice(8, 10));
  // Contas fixas do mês inteiro (a mesma conta do Resumo do mês → "Sobrou pra você").
  const fixas = lancamentos ? despesasFixasDoMes(lancamentos, mes).total : null;
  const fixasAntes = lancamentos ? despesasFixasDoMes(lancamentos, ma).total : null;
  const liq = (lucro, a, f) => (f == null ? null : Math.round((lucro - a - f) * 100) / 100);
  return {
    de,
    ate: hoje,
    deAntes: `${ma}-01`,
    ateAntes: ateAnt,
    atual: { ...atual, ads, depoisAds: atual.lucro - ads, fixas, liquido: liq(atual.lucro, ads, fixas) },
    antes: { ...antes, ads: adsAntes, depoisAds: antes.lucro - adsAntes, fixas: fixasAntes, liquido: liq(antes.lucro, adsAntes, fixasAntes) },
    ritmo: dia ? (atual.vendas / dia) * diasMes : 0,
  };
}

/** Variação em % (null sem base). */
export const variacao = (agora, antes) => (antes > 0 ? (agora - antes) / antes : null);

/**
 * Produtos dos últimos 7 dias × os 7 antes, pelo PRODUTO (variações somam no pai;
 * kit e anúncio com vários itens pelo item vendido). → [{ chave, itemId, nome, canais, vendas, lucro, vendasAntes }]
 */
export function produtosDaSemana(pedidos, hoje, n = 6) {
  const ini = somarDias(hoje, -6);
  const iniAnt = somarDias(hoje, -13);
  const fimAnt = somarDias(hoje, -7);
  const m = new Map();
  for (const p of pedidos || []) {
    if (!p.valido || !p.item) continue;
    const d = String(p.data).slice(0, 10);
    if (d < iniAnt || d > hoje) continue;
    const itemId = p.item.produtoId ? `p:${p.item.produtoId}` : p.id_item;
    const nome = p.item.produtoId ? String(p.item.nome).split(" — ")[0] : p.item.nome;
    const x = m.get(itemId) || { chave: itemId, itemId, nome, canais: new Map(), vendas: 0, lucro: 0, vendasAntes: 0, semCusto: false };
    if (d >= ini) {
      x.vendas += num(p.q);
      x.lucro += num(p.lucro);
      if (p.lucro == null) x.semCusto = true;
      if (p.canal) x.canais.set(p.canal.id, p.canal);
    } else if (d <= fimAnt) x.vendasAntes += num(p.q);
    m.set(itemId, x);
  }
  return [...m.values()]
    .map((x) => ({ ...x, canais: [...x.canais.values()] }))
    .filter((x) => x.vendas > 0 || x.vendasAntes > 0)
    .sort((a, b) => b.vendas - a.vendas || b.lucro - a.lucro || b.vendasAntes - a.vendasAntes)
    .slice(0, n);
}

// ---- Análise → Diagnóstico (24/10/2026) ----

// manutenção e acabamento também (08/12/2026): já estão no custo de cada venda como
// reserva — o que foi gasto de verdade aparece no acerto (lib/acertos.js).
const CATS_FORA_FIXAS = ["anuncios", "filamento", "mercadoria", "embalagem", "retirada", "aporte", "saldo_inicial", "manutencao", "acabamento"];
// Parcela de impressora/equipamento também fica fora: a máquina já entra no custo de
// cada peça (custo/hora pela vida útil) — contar a parcela descontaria duas vezes.
const CATS_FORA_PARCELAS = [...CATS_FORA_FIXAS, "equipamento", "transferencia"];
/**
 * Despesas FIXAS do mês = contas recorrentes (Dinheiro → Contas fixas) de saída
 * ativas no mês + as PARCELAS que vencem no mês (20/11/2026, Gustavo: "parcelas são
 * despesas"). Ads (vem dos CSVs), material/embalagem/mercadoria (já no custo),
 * impressora e retirada ficam fora — senão contaria duas vezes.
 * → { total, itens: [{ descricao, valor, parcela? }] }
 */
export function despesasFixasDoMes(lancamentos, mes) {
  const ini = `${mes}-01`;
  const fim = fimDoMes(mes);
  const itens = [];
  for (const l of lancamentos || []) {
    if (l.recorrencia !== "mensal" || l.tipo !== "saida" || CATS_FORA_FIXAS.includes(l.categoria)) continue;
    if (String(l.data_prevista).slice(0, 10) > fim) continue;
    if (l.recorrencia_ate && String(l.recorrencia_ate).slice(0, 10) < ini) continue;
    // Mês já confirmado no Caixa = vale o valor CONFIRMADO (editar o modelo depois não
    // muda o passado — regra do Gustavo, 07/12/2026); sem confirmar = o do modelo.
    const conf = l.id && (lancamentos || []).find((o) => o.recorrencia_origem_id === l.id && String(o.data_prevista).slice(0, 10) >= ini && String(o.data_prevista).slice(0, 10) <= fim);
    itens.push({ descricao: l.descricao || l.categoria || "conta fixa", categoria: l.categoria || null, valor: num(conf ? conf.valor : l.valor), confirmada: !!conf });
  }
  for (const l of lancamentos || []) {
    if (!l.parcela_grupo || l.recorrencia === "mensal" || l.tipo !== "saida" || CATS_FORA_PARCELAS.includes(l.categoria)) continue;
    const d = String(l.data_prevista).slice(0, 10);
    if (d < ini || d > fim) continue;
    itens.push({ descricao: l.descricao || "parcela", categoria: l.categoria || null, valor: num(l.valor), parcela: true });
  }
  return { total: itens.reduce((t, x) => t + x.valor, 0), itens };
}

/**
 * Vendas lançadas SÓ no Caixa (07/12/2026, pedido do Gustavo: venda particular sem
 * nota também é dinheiro entrando): entradas "venda"/"encomenda" recebidas no período,
 * à mão (sem origem_import), menos as prováveis duplicadas — mesma semana (e canal) que
 * já tem a entrada dos pedidos importados (a mesma regra do Payoff). Sem custo cadastrado:
 * entram no faturado e no lucro bruto com o valor cheio (o detalhe avisa).
 */
export function vendasSoNoCaixa(lancamentos, de, ate) {
  const semanaDe = (iso) => {
    const d = new Date(`${iso}T12:00:00`);
    d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  };
  const imp = (lancamentos || []).filter((l) => l.tipo === "entrada" && String(l.origem_import || "").startsWith("pedidos|"));
  const semCanal = new Set(imp.map((l) => `${String(l.origem_import).split("|")[2]}|${l.canal_id || ""}`));
  const semanas = new Set(imp.map((l) => String(l.origem_import).split("|")[2]));
  const itens = [];
  for (const l of lancamentos || []) {
    if (l.tipo !== "entrada" || l.origem_import || l.recorrencia === "mensal" || !["venda", "encomenda"].includes(l.categoria)) continue;
    const d = String(l.data_realizada || "").slice(0, 10);
    if (!d || d < de || d > ate) continue;
    const sem = semanaDe(d);
    if (l.canal_id ? semCanal.has(`${sem}|${l.canal_id}`) : semanas.has(sem)) continue;
    itens.push({ data: d, descricao: l.descricao || (l.categoria === "encomenda" ? "encomenda" : "venda"), valor: num(l.valor), categoria: l.categoria, canal_id: l.canal_id || null });
  }
  return { total: Math.round(itens.reduce((t, x) => t + x.valor, 0) * 100) / 100, itens: itens.sort((a, b) => b.data.localeCompare(a.data)) };
}

/** Parcelas de impressora/equipamento que vencem no período (fora das contas fixas). */
export function parcelasEquipamento(lancamentos, de, ate) {
  const itens = [];
  for (const l of lancamentos || []) {
    if (!l.parcela_grupo || l.tipo !== "saida" || l.categoria !== "equipamento") continue;
    const d = String(l.data_prevista).slice(0, 10);
    if (d < de || d > ate) continue;
    itens.push({ descricao: l.descricao || "parcela", valor: num(l.valor), data: d, pago: !!l.data_realizada });
  }
  return { total: Math.round(itens.reduce((t, x) => t + x.valor, 0) * 100) / 100, itens };
}

/** Lucro líquido do mês: margem de contribuição (lucro dos pedidos) − Ads − despesas fixas. */
export function lucroLiquidoDoMes({ pedidos, linhasAds, lancamentos, mes, hoje }) {
  const de = `${mes}-01`;
  const fim = fimDoMes(mes);
  const ate = fim < hoje ? fim : hoje;
  // Mesma conta da tabela "Do faturamento ao lucro" (cascataDoPeriodo).
  const p = somaPedidos(pedidos, de, ate);
  const c = cascataDoPeriodo({ pedidos, linhasAds, lancamentos, de, ate }).total;
  const fixas = despesasFixasDoMes(lancamentos, mes);
  return { mes, de, ate, ...p, vendas: c.pago, ads: c.ads, fixas, contribuicao: c.lucroBruto, depoisAds: c.depoisAds, liquido: fixas.itens.length ? c.liquido : null, fechado: fim < hoje };
}
export { mesAnterior };

/** Pedidos válidos agrupados (total pago e lucro por pedido). canalId null = todos. */
export function pedidosAgrupados(linhas, de, ate, canalId = null) {
  const m = new Map();
  for (const p of linhas || []) {
    if (!p.valido || p.origem === "fisico") continue;
    if (canalId && p.canal_id !== canalId) continue;
    const d = String(p.data).slice(0, 10);
    if (d < de || d > ate) continue;
    const x = m.get(p.pedido) || { pedido: p.pedido, total: 0, lucro: 0, itens: 0 };
    x.total += num(p.pago);
    x.lucro += num(p.lucro);
    x.itens += num(p.q);
    m.set(p.pedido, x);
  }
  return [...m.values()];
}

/**
 * Compra mínima de cupom pelos PEDIDOS REAIS. Pra cada mínimo: quantos pedidos
 * JÁ passam (o cupom vira só desconto pra eles), quantos estão logo abaixo
 * (até R$ 10 — os que o cupom pode puxar), o custo do cupom no período e
 * quantos pedidos a mais (ou clientes que sobem o carrinho) pagariam esse custo.
 * desconto = fração (0,05) ou valor fixo em R$ (tipo "valor"). Projeção, não garantia.
 */
export function analiseCompraMinima(peds, minimos, { tipo = "pct", desconto = 0.05, teto = null } = {}) {
  const n = peds.length;
  if (!n) return { n: 0, ticket: null, linhas: [] };
  const total = peds.reduce((t, p) => t + p.total, 0);
  const lucro = peds.reduce((t, p) => t + p.lucro, 0);
  const ticket = total / n;
  const lucroMedio = lucro / n;
  const margem = total ? lucro / total : 0;
  const desc = (v) => (tipo === "valor" ? Math.min(desconto, v) : Math.min(v * desconto, teto || Infinity));
  const linhas = minimos.map((min) => {
    const acima = peds.filter((p) => p.total >= min);
    const abaixo = peds.filter((p) => p.total < min && p.total >= min - 10);
    const custo = acima.reduce((t, p) => t + desc(p.total), 0);
    const falta = abaixo.length ? abaixo.reduce((t, p) => t + (min - p.total), 0) / abaixo.length : null;
    // Um pedido logo abaixo que sobe até o mínimo rende: (mínimo − total) × margem − desconto no mínimo.
    const ganhoSubir = falta != null ? falta * margem - desc(min) : null;
    return {
      minimo: min,
      acima: acima.length,
      pctAcima: acima.length / n,
      abaixo: abaixo.length,
      faltaMedia: falta,
      adicionar: Math.max(0, min - ticket),
      custo,
      empateNovos: lucroMedio > 0 ? custo / lucroMedio : null,
      ganhoSubir,
    };
  });
  return { n, ticket, lucroMedio, margem, total, lucro, linhas };
}

/** Ticket médio maior com os MESMOS pedidos (projeção): faturamento e margem de contribuição pela margem atual. */
export function simularTicket(peds, tickets) {
  const n = peds.length;
  if (!n) return [];
  const total = peds.reduce((t, p) => t + p.total, 0);
  const lucro = peds.reduce((t, p) => t + p.lucro, 0);
  const margem = total ? lucro / total : 0;
  return tickets.map((tk) => ({ ticket: tk, faturamento: tk * n, contribuicao: tk * n * margem, dif: tk * n * margem - lucro }));
}

// ---------- Do faturamento ao lucro (28/10/2026, pedido do Gustavo: "uma tabelinha fácil de ver") ----------
// Faturamento cheio − descontos = faturado − taxas das plataformas − impostos − custo dos produtos
// = lucro bruto − Ads = lucro depois do Ads − contas fixas = lucro líquido. Pelos pedidos
// importados (custo e taxas de HOJE); por canal e total. Ads por canal pelo canal do período
// (o que não tem canal fica só no total); contas fixas só no total.
const mesesEntre = (de, ate) => {
  const out = [];
  let [a, m] = de.slice(0, 7).split("-").map(Number);
  const fim = ate.slice(0, 7);
  for (let k = 0; k < 240; k++) {
    const mm = `${a}-${String(m).padStart(2, "0")}`;
    if (mm > fim) break;
    out.push(mm);
    m++;
    if (m > 12) { m = 1; a++; }
  }
  return out;
};
// Enxuta (28/10/2026, aprovada pela prévia): 8 linhas, faturamento cheio/descontos e
// devoluções viram uma linha pequena embaixo do Faturado (bruto, descontos, devolvido).
export const LINHAS_CASCATA = [
  { k: "pago", rot: "Faturado", total: true },
  { k: "taxas", rot: "− Plataformas (comissão + taxa fixa)", menos: true },
  // afiliados (08/12/2026): comissão + taxa de serviço do relatório de conversão da Shopee
  { k: "afiliados", rot: "− Afiliados (comissão + taxa da Shopee)", menos: true, seTiver: true },
  { k: "imposto", rot: "− Impostos", menos: true },
  { k: "custo", rot: "− Custo dos produtos", menos: true },
  // acerto das falhas (08/12/2026): reserva de falhas nas vendas − o que falhou de verdade
  { k: "acertoFalhas", rot: "± Falhas de impressão (reserva − perdido)", acerto: true },
  { k: "lucroBruto", rot: "= Lucro bruto", total: true },
  { k: "ads", rot: "− Ads", menos: true },
  { k: "fixas", rot: "− Contas fixas", menos: true },
  { k: "liquido", rot: "= Sobrou pra você (lucro líquido)", total: true, forte: true },
];
// `falhas` = registros do Registro de impressões (vem junto do linhasAds do useCrescimento,
// pra toda tela que já chama esta conta receber o acerto sem mudar nada).
export function cascataDoPeriodo({ pedidos = [], linhasAds, lancamentos = [], de, ate, falhas = linhasAds?.registrosImpressao || null }) {
  const vazio = () => ({ bruto: 0, descontos: 0, pago: 0, taxas: 0, afiliados: 0, imposto: 0, custo: 0, lucroBruto: 0, ads: 0, depoisAds: 0, fixas: null, liquido: null, pedidos: new Set(), un: 0, semCusto: 0, devolvido: 0, devolvidos: new Set() });
  const total = vazio();
  // Detalhe de cada linha da tabela (07/12/2026: "clico na linha e não abre nada")
  const det = { devolvidos: [], porItem: new Map(), ads: [], fixas: [], vendas: [] };
  const porCanal = new Map();
  for (const p of pedidos) {
    const d = String(p.data).slice(0, 10);
    if (d < de || d > ate) continue;
    const kc = p.canal?.id || "fisico";
    const c = porCanal.get(kc) || { ...vazio(), canal: p.canal || null, nome: p.canal?.nome || "Venda física" };
    // Devolução (como na DRE da Onicanal): pedido que voltou — já fica FORA do faturado
    // (não é válido); aparece à parte pra você ver quanto voltou no período.
    if (!p.valido) {
      if (/devolv/i.test(String(p.situacao || ""))) {
        for (const x of [total, c]) {
          x.devolvido += num(p.pago);
          x.devolvidos.add(p.pedido);
        }
        det.devolvidos.push({ pedido: p.ordem_compra || p.pedido, data: d, nome: p.item?.nome || p.descricao || p.sku || "item", q: num(p.q), pago: num(p.pago), canal: p.canal?.nome || "Venda física" });
        porCanal.set(kc, c);
      }
      continue;
    }
    for (const x of [total, c]) {
      const pago = num(p.pago);
      const bruto = Math.max(pago, num(p.bruto) || pago);
      x.bruto += bruto;
      x.descontos += bruto - pago;
      x.pago += pago;
      const af = Math.min(num(p.afiliado), Math.max(0, pago - num(p.recebe ?? pago)));
      x.afiliados += af;
      x.taxas += Math.max(0, pago - num(p.recebe ?? pago) - af);
      x.imposto += num(p.imposto);
      x.custo += num(p.custo);
      x.pedidos.add(p.pedido);
      x.un += num(p.q);
      if (!p.item) x.semCusto++;
    }
    det.vendas.push(p);
    {
      const k = p.item?.id || `sku:${p.sku || p.descricao}`;
      const it = det.porItem.get(k) || { nome: p.item?.nome || p.descricao || p.sku || "item sem cadastro", q: 0, pago: 0, taxas: 0, afiliados: 0, imposto: 0, custo: 0 };
      it.q += num(p.q);
      it.pago += num(p.pago);
      const afI = Math.min(num(p.afiliado), Math.max(0, num(p.pago) - num(p.recebe ?? p.pago)));
      it.afiliados += afI;
      it.taxas += Math.max(0, num(p.pago) - num(p.recebe ?? p.pago) - afI);
      it.imposto += num(p.imposto);
      it.custo += num(p.custo);
      det.porItem.set(k, it);
    }
    porCanal.set(kc, c);
  }
  // Ads: por período, a mesma conta do teto (gastoAdsNaJanela); por canal quando a linha tem canal
  const ls = [...(linhasAds?.linhas || []), ...(linhasAds?.lojaLinha ? [linhasAds.lojaLinha] : [])];
  for (const l of ls) {
    const g = gastoAdsNaJanela(l.periodos || [], l.semanas || [], de, ate);
    if (!g) continue;
    total.ads += g;
    det.ads.push({ nome: l.item?.nome || l.nome || (l.tipo === "loja" ? "GMV Max da Loja" : "anúncio"), canal: l.canal?.nome || "", gasto: g });
    const c = l.canal?.id ? porCanal.get(l.canal.id) : null;
    if (c) c.ads += g;
  }
  // Vendas lançadas só no Caixa (venda particular, encomenda): entram no total, sem custo.
  const soCaixa = vendasSoNoCaixa(lancamentos, de, ate);
  if (soCaixa.total > 0) {
    total.bruto += soCaixa.total;
    total.pago += soCaixa.total;
    total.soCaixa = soCaixa.total;
    const c = { ...vazio(), canal: null, nome: "Lançadas no Caixa (sem custo)", bruto: soCaixa.total, pago: soCaixa.total, un: soCaixa.itens.length };
    soCaixa.itens.forEach((_, i) => c.pedidos.add(`caixa-${i}`));
    porCanal.set("so-caixa", c);
  }
  // Acerto das falhas (só no total): reservado nas vendas − perdido nas impressões que falharam
  const acF = falhas ? acertoDeFalhas({ vendas: det.vendas, registros: falhas, de, ate }) : null;
  total.acertoFalhas = acF ? acF.acerto : null;
  const fechar = (x, comFixas) => {
    x.lucroBruto = x.pago - x.taxas - x.afiliados - x.imposto - x.custo + (comFixas && x.acertoFalhas != null ? x.acertoFalhas : 0);
    x.depoisAds = x.lucroBruto - x.ads;
    if (comFixas) {
      const fx = mesesEntre(de, ate).map((m) => despesasFixasDoMes(lancamentos, m));
      det.fixas = fx.flatMap((f, i) => f.itens.map((it) => ({ ...it, mes: mesesEntre(de, ate)[i] })));
      x.fixas = fx.reduce((s, f) => s + f.total, 0);
      x.semFixas = !fx.some((f) => f.itens.length);
      x.liquido = x.depoisAds - x.fixas;
    }
    for (const k of ["bruto", "descontos", "pago", "taxas", "afiliados", "imposto", "custo", "acertoFalhas", "lucroBruto", "ads", "depoisAds", "fixas", "liquido", "devolvido"]) if (x[k] != null) x[k] = Math.round(x[k] * 100) / 100;
    x.nPedidos = x.pedidos.size;
    x.nDevolvidos = x.devolvidos.size;
    return x;
  };
  const r2 = (v) => Math.round(v * 100) / 100;
  const detalhe = {
    devolvidos: det.devolvidos.sort((a, b) => b.data.localeCompare(a.data)),
    porItem: [...det.porItem.values()].map((x) => ({ ...x, pago: r2(x.pago), taxas: r2(x.taxas), afiliados: r2(x.afiliados), imposto: r2(x.imposto), custo: r2(x.custo), lucro: r2(x.pago - x.taxas - x.afiliados - x.imposto - x.custo) })),
    ads: det.ads.map((x) => ({ ...x, gasto: r2(x.gasto) })).sort((a, b) => b.gasto - a.gasto),
    fixas: det.fixas,
    // De que é feito o custo (material, energia, máquina, reserva…) — pelo congelado
    // de cada venda (v77) ou, sem ele, pelo cadastro de hoje.
    partes: somarPartes(det.vendas),
    // Parcelas de impressora/equipamento do período: ficam FORA das contas fixas (a
    // máquina já está no custo de cada peça) — mostradas à parte pra não parecer que sumiram.
    equipamento: parcelasEquipamento(lancamentos, de, ate),
    soCaixa,
    falhas: acF,
    nVendas: det.vendas.length,
    nAoVivo: det.vendas.filter((p) => p.item && !p.congeladoOk).length,
  };
  return { detalhe, total: fechar(total, true), canais: [...porCanal.values()].filter((c) => c.pedidos.size > 0).map((c) => fechar(c, false)).sort((a, b) => b.pago - a.pago) };
}

/**
 * Variação % só quando a base é de verdade (31/10/2026: "↓ 1811%" contra um setembro de
 * R$ 14). Base pequena (faturado do período antes < R$ 200 ou |valor antes| < R$ 20) = null.
 */
export function variacaoSegura(agora, antes, faturadoAntes, { minFaturado = 200, minValor = 20 } = {}) {
  if (!(num(faturadoAntes) >= minFaturado) || antes == null || Math.abs(num(antes)) < minValor) return null;
  return (num(agora) - num(antes)) / Math.abs(num(antes));
}

const brl = (v) => `R$ ${Math.abs(num(v)).toFixed(2).replace(".", ",").replace(/\B(?=(\d{3})+(?!\d))/g, ".")}`;
/**
 * Uma frase pra bater o olho no resultado (31/10/2026). t = total do cascataDoPeriodo.
 * → { tom: "bom"|"ruim"|null, titulo, texto } | null
 */
export function fraseDoResultado(t, rotulo) {
  if (!t || !(num(t.pago) > 0)) return null;
  const final = t.liquido != null ? num(t.liquido) : num(t.depoisAds);
  const fixasTxt = t.liquido != null && num(t.fixas) > 0 ? ` e as contas fixas ${brl(t.fixas)}` : "";
  const ads = num(t.ads);
  const lb = num(t.lucroBruto);
  if (final < 0) {
    let porque;
    if (lb <= 0) porque = `As vendas não cobriram nem o custo e as taxas (lucro bruto ${lb < 0 ? "−" : ""}${brl(lb)}).`;
    else if (ads > lb) porque = `Os produtos deram ${brl(lb)} de lucro bruto, mas o Ads custou ${brl(ads)} — mais que o lucro dos produtos${fixasTxt ? `. Contas fixas: ${brl(t.fixas)}` : ""}.`;
    else porque = `Os produtos deram ${brl(lb)} de lucro bruto${ads > 0 ? `, o Ads custou ${brl(ads)}` : ""}${fixasTxt}.`;
    return { tom: "ruim", titulo: `${rotulo}: faltaram ${brl(final)}`, texto: porque };
  }
  const partes = [`lucro bruto ${brl(lb)}`];
  if (ads > 0) partes.push(`Ads ${brl(ads)}`);
  if (t.liquido != null && num(t.fixas) > 0) partes.push(`contas fixas ${brl(t.fixas)}`);
  return { tom: final > 0 ? "bom" : null, titulo: `${rotulo}: sobraram ${brl(final)} pra você`, texto: `Dos ${brl(t.pago)} faturados: ${partes.join(" − ")}.` };
}
