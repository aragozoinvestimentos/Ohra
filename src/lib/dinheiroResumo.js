// Dinheiro → Resumo (06/11/2026, aprovado pela prévia "Dinheiro — Resumo"):
// "desse total, de quem é cada parte" — calculado SOZINHO, sem "separar".
// PURO. Quem chama passa os lançamentos do caixa, os pedidos enriquecidos
// (pedidos.js → enriquecer) e o catálogo ao vivo.
//
// Repor material = custo de material (filamento + falhas + consumíveis + parte
// artesanal) e embalagem das peças vendidas DESDE O INÍCIO − as compras de
// material e embalagem lançadas no caixa (parcelas contam inteiras: o material
// já está em casa, a dívida aparece em "contas dos próximos 30 dias").
// Recompra de revenda = custo de compra dos produtos de revenda vendidos −
// as saídas "Mercadoria pra revenda".
// Energia, máquina, manutenção e acabamento NÃO entram: energia é a conta de
// luz (contas fixas) e a máquina é o fundo da próxima impressora (decisão do
// Gustavo: "material de reposição ou recompra de revenda").
import { ocorrenciasRecorrentes, lancamentosReais, mesDe, somarMeses } from "./fluxoCaixa.js";
import { custoProdutoPorPeca } from "./calc.js";

const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const r2 = (v) => Math.round(num(v) * 100) / 100;
const ehTransf = (l) => l.categoria === "transferencia";

const CAT_MATERIAL = new Set(["filamento", "embalagem"]);
const CAT_REVENDA = new Set(["mercadoria"]);
const CAT_IMPOSTO = new Set(["taxas"]);

function somarDias(iso, n) {
  const d = new Date(`${iso}T12:00:00`);
  d.setDate(d.getDate() + n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** Fração do custo de produção que é material comprado (filamento, falhas, consumíveis, artesanal). Sem detalhamento = 1. */
export function fracaoMaterial(produto, materiais) {
  if (!produto || produto.origem === "revenda") return 1;
  const r = produto.producao_detalhe ? custoProdutoPorPeca(produto, materiais) : null;
  if (!r || !(num(r.total) > 0)) return 1;
  const mat = num(r.material) + num(r.falhas) + num(r.consumiveis) + num(r.artesanal);
  return Math.min(1, Math.max(0, mat / num(r.total)));
}

/**
 * Quanto do custo de UMA unidade vendida de um item é "repor material" e "recompra de revenda".
 * item = item do catálogo (p:/v:/k:, já com a embalagem do canal); produtos = ao vivo (com origem/detalhe).
 */
export function reposicaoDoItem(item, { produtos = [], itens = [], fracao }) {
  const out = { material: 0, revenda: 0 };
  if (!item) return out;
  const prodDe = (id) => produtos.find((p) => p.id === id);
  const parte = (prodId, custoPeca, qtd) => {
    const p = prodDe(prodId);
    if (p?.origem === "revenda") out.revenda += custoPeca * qtd;
    else out.material += custoPeca * qtd * fracao(p);
  };
  const id = String(item.id || "");
  if (id.startsWith("k:")) {
    for (const c of item.componentes || []) {
      const pi = itens.find((x) => x.id === `p:${c.produtoId}`);
      parte(c.produtoId, num(pi?.custoProducao), num(c.quantidade));
    }
  } else {
    parte(item.produtoId || id.slice(2), num(item.custoProducao), 1);
  }
  out.material += num(item.embalagem);
  return out;
}

/** Compras já feitas (lançamentos): material/embalagem e mercadoria. Pago, ou parcela (o material já veio). */
export function comprasLancadas(lancamentos = [], hoje) {
  const out = { material: 0, revenda: 0, nMaterial: 0, nRevenda: 0 };
  for (const l of lancamentosReais(lancamentos)) {
    if (l.tipo !== "saida") continue;
    const veio = !!l.data_realizada || !!l.parcela_grupo || String(l.data_prevista) <= hoje;
    if (!veio) continue;
    if (CAT_MATERIAL.has(l.categoria)) {
      out.material += num(l.valor);
      out.nMaterial++;
    } else if (CAT_REVENDA.has(l.categoria)) {
      out.revenda += num(l.valor);
      out.nRevenda++;
    }
  }
  return out;
}

/** Repor material e recompra de revenda desde o início. pedidos = enriquecidos (só os válidos contam). */
export function reposicao({ pedidos = [], lancamentos = [], produtos = [], itens = [], materiais = [], hoje }) {
  const cache = new Map();
  const fracao = (p) => {
    if (!p) return 1;
    if (!cache.has(p.id)) cache.set(p.id, fracaoMaterial(p, materiais));
    return cache.get(p.id);
  };
  let vMat = 0;
  let vRev = 0;
  let desde = null;
  let semCusto = 0;
  for (const p of pedidos) {
    if (!p.valido || String(p.data).slice(0, 10) > hoje) continue;
    if (!p.item) {
      semCusto++;
      continue;
    }
    const r = reposicaoDoItem(p.item, { produtos, itens, fracao });
    vMat += r.material * num(p.q);
    vRev += r.revenda * num(p.q);
    const d = String(p.data).slice(0, 10);
    if (!desde || d < desde) desde = d;
  }
  const c = comprasLancadas(lancamentos, hoje);
  return {
    desde,
    semCusto,
    material: { vendido: r2(vMat), comprado: r2(c.material), falta: r2(vMat - c.material), n: c.nMaterial },
    revenda: { vendido: r2(vRev), comprado: r2(c.revenda), falta: r2(vRev - c.revenda), n: c.nRevenda },
  };
}

/** Saídas ainda não pagas até hoje + dias (atrasadas incluídas), com as recorrentes do período. */
export function contasAte(lancamentos = [], hoje, dias = 30) {
  const limite = somarDias(hoje, dias);
  const reais = lancamentosReais(lancamentos).filter((l) => l.tipo === "saida" && !l.data_realizada && !ehTransf(l) && String(l.data_prevista) <= limite);
  const primeiro = reais.reduce((m, l) => (!m || l.data_prevista < m ? l.data_prevista : m), null);
  const mesIni = primeiro && mesDe(primeiro) < mesDe(hoje) ? mesDe(primeiro) : somarMeses(mesDe(hoje), -1);
  const virt = ocorrenciasRecorrentes(lancamentos, mesIni, mesDe(limite)).filter((l) => l.tipo === "saida" && !ehTransf(l) && String(l.data_prevista) <= limite && String(l.data_prevista) >= `${mesDe(hoje)}-01`);
  const itens = [...reais, ...virt].sort((a, b) => String(a.data_prevista).localeCompare(String(b.data_prevista)));
  const contas = itens.filter((l) => !CAT_IMPOSTO.has(l.categoria));
  const impostos = itens.filter((l) => CAT_IMPOSTO.has(l.categoria));
  return { limite, itens, contas: r2(contas.reduce((t, l) => t + num(l.valor), 0)), impostos: r2(impostos.reduce((t, l) => t + num(l.valor), 0)), nContas: contas.length, nImpostos: impostos.length };
}

/** O que entra e sai nos próximos N dias (lançamentos previstos e recorrentes). */
export function proximosDias(lancamentos = [], hoje, dias = 7) {
  const limite = somarDias(hoje, dias);
  const reais = lancamentosReais(lancamentos).filter((l) => !l.data_realizada && !ehTransf(l) && String(l.data_prevista) >= hoje && String(l.data_prevista) <= limite);
  const virt = ocorrenciasRecorrentes(lancamentos, mesDe(hoje), mesDe(limite)).filter((l) => !ehTransf(l) && String(l.data_prevista) >= hoje && String(l.data_prevista) <= limite);
  return [...reais, ...virt].sort((a, b) => String(a.data_prevista).localeCompare(String(b.data_prevista)));
}

/** Dias que o dinheiro de uma venda demora pra voltar (entrega + a Shopee segurar). */
export const DIAS_GIRO = 14;
/** Janela pra medir o ritmo de vendas do giro. */
export const BASE_GIRO = 30;

/**
 * Capital de giro das próximas vendas (20/11/2026, pedido do Gustavo: "o livre seria
 * tipo um capital de giro?"): enquanto o dinheiro de uma venda não volta (DIAS_GIRO),
 * a loja continua comprando material/embalagem (e mercadoria) pras próximas e
 * pagando o Ads. Ritmo = pedidos válidos dos últimos BASE_GIRO dias (desde o 1º
 * pedido, se a loja é mais nova, mín. 7). Ads = gasto/dia × dias − saldo já
 * recarregado na plataforma (a recarga já saiu do caixa). ads = saldoAds() | null.
 */
export function giroFuturo({ pedidos = [], produtos = [], itens = [], materiais = [], hoje, dias = DIAS_GIRO, base = BASE_GIRO, ads = null }) {
  const cache = new Map();
  const fracao = (p) => {
    if (!p) return 1;
    if (!cache.has(p.id)) cache.set(p.id, fracaoMaterial(p, materiais));
    return cache.get(p.id);
  };
  const de = somarDias(hoje, -(base - 1));
  let vMat = 0;
  let vRev = 0;
  let primeiro = null;
  let n = 0;
  for (const p of pedidos) {
    const d = String(p.data).slice(0, 10);
    if (!p.valido || !p.item || d > hoje) continue;
    if (!primeiro || d < primeiro) primeiro = d;
    if (d < de) continue;
    const r = reposicaoDoItem(p.item, { produtos, itens, fracao });
    vMat += r.material * num(p.q);
    vRev += r.revenda * num(p.q);
    n += num(p.q);
  }
  const desdeInicio = primeiro ? Math.round((new Date(`${hoje}T12:00:00`) - new Date(`${primeiro}T12:00:00`)) / 864e5) + 1 : 0;
  const diasBase = Math.max(7, Math.min(base, desdeInicio || base));
  const gastoDia = num(ads?.gastoDia);
  const adsPrecisa = ads ? Math.max(0, gastoDia * dias - Math.max(0, num(ads.saldo))) : 0;
  return {
    dias,
    diasBase,
    unidades: n,
    material: r2((vMat / diasBase) * dias),
    revenda: r2((vRev / diasBase) * dias),
    ads: r2(adsPrecisa),
    adsDia: r2(gastoDia),
    adsSaldo: ads ? r2(ads.saldo) : null,
    semAds: !ads,
  };
}

/**
 * Divide o total da loja: repor material, recompra de revenda, contas dos 30 dias,
 * impostos e — com `giro` (giroFuturo) — o material e o Ads das próximas vendas.
 * comprometido = capital de giro necessário; livre = a folga acima dele.
 * livreSemGiro = total − repor − contas (o "livre" antigo, base da ponte livre × lucro).
 * Partes negativas (comprou mais do que vendeu) não tiram nada.
 */
export function partesDoTotal({ total, repor, contas, giro = null }) {
  const material = Math.max(0, num(repor?.material?.falta));
  const revenda = Math.max(0, num(repor?.revenda?.falta));
  const partes = [
    { chave: "material", valor: r2(material) },
    { chave: "revenda", valor: r2(revenda) },
    { chave: "contas", valor: r2(num(contas?.contas)) },
    { chave: "impostos", valor: r2(num(contas?.impostos)) },
  ];
  const semGiro = partes.reduce((t, p) => t + p.valor, 0);
  if (giro) {
    partes.push({ chave: "proximas", valor: r2(num(giro.material) + num(giro.revenda)) });
    partes.push({ chave: "ads", valor: r2(num(giro.ads)) });
  }
  const comprometido = partes.reduce((t, p) => t + p.valor, 0);
  const livre = r2(num(total) - comprometido);
  return { partes, comprometido: r2(comprometido), livre, falta: livre < 0 ? r2(-livre) : 0, livreSemGiro: r2(num(total) - semGiro) };
}

/**
 * Ponte "livre no caixa × lucro" (20/11/2026 — Gustavo viu −R$ 38 no mês e
 * R$ 391 "livre — é lucro"). O caixa tem dinheiro que não é lucro: o que ele
 * colocou (aporte + saldo inicial − retiradas) e as contas pagas do bolso
 * (descontam do lucro, mas não saíram do caixa da loja). O resto é diferença
 * de tempo (caixa × competência). payoff = lib/payoff.js → payoff().
 */
export function livreXLucro({ livre, payoff: po, lucroAcumulado }) {
  const colocado = r2(num(po?.doBolso) - num(po?.retiradas));
  const doBolso = r2(num(po?.pagouBolso));
  const lucro = r2(lucroAcumulado);
  return { lucro, colocado, doBolso, retiradas: r2(po?.retiradas), tempo: r2(num(livre) - lucro - colocado - doBolso) };
}

/**
 * "O que fazer com o dinheiro agora" (20/11/2026, prévia "Dinheiro em 3 abas"): o banco
 * cobre as contas da semana? Se não, quanto sacar e de qual plataforma (pelo liberado
 * do extrato; sem extrato, pelo saldo). carteiras = resumoCarteiras().carteiras.
 * → { estado ok|sacar|falta|sem-contas, contas, banco, falta, saque: { id, nome, valor } | null }
 */
export function sugestaoSaque({ carteiras = [], lancamentos = [], hoje, dias = 7 }) {
  const c = contasAte(lancamentos, hoje, dias);
  const contas = r2(num(c.contas) + num(c.impostos));
  const loja = carteiras.find((x) => !x.plataforma);
  const banco = r2(num(loja?.saldo));
  if (!(contas > 0)) return { estado: "sem-contas", contas, banco, falta: 0, saque: null };
  if (banco >= contas) return { estado: "ok", contas, banco, falta: 0, saque: null };
  const falta = r2(contas - banco);
  const plats = carteiras
    .filter((x) => x.plataforma)
    .map((x) => ({ id: x.id, nome: x.nome, livre: r2(x.extrato ? num(x.liberado) : num(x.saldo)) }))
    .filter((x) => x.livre > 0)
    .sort((a, b) => b.livre - a.livre);
  const p = plats[0];
  if (!p) return { estado: "falta", contas, banco, falta, saque: null };
  return { estado: p.livre >= falta ? "sacar" : "falta", contas, banco, falta, saque: { id: p.id, nome: p.nome, valor: r2(Math.min(falta, p.livre)) } };
}

/**
 * De que é feito o custo de UMA unidade vendida (07/12/2026, "do custo, quanto
 * ficou guardado no caixa"): material (filamento, consumíveis, parte artesanal e
 * embalagem — o que você recompra), revenda (custo de compra), energia, máquina
 * (fundo da próxima impressora), reserva (manutenção + acabamento; as falhas
 * ficam no material, como no "repor material") e
 * frete. As partes da produção são escaladas pra fechar com o custo de produção
 * do item (custo digitado à mão = tudo em material). Gravado no congelado da venda.
 */
export function partesDoItem(item, { produtos = [], itens = [], materiais = [] }) {
  if (!item) return null;
  const out = { material: 0, revenda: 0, energia: 0, maquina: 0, reserva: 0, frete: 0 };
  // pedaços de dentro (já somados acima — não entram na soma): falhas fica dentro do
  // material; manutenção e acabamento dentro da reserva (acertos.js, 08/12/2026)
  const dentro = { falhas: 0, manut: 0, acab: 0 };
  const prodDe = (id) => produtos.find((p) => p.id === id);
  const parte = (prodId, custoPeca, qtd) => {
    const c = num(custoPeca) * num(qtd);
    if (!(c > 0)) return;
    const p = prodDe(prodId);
    if (p?.origem === "revenda") return void (out.revenda += c);
    const r = p?.producao_detalhe ? custoProdutoPorPeca(p, materiais) : null;
    const tot = r ? num(r.total) : 0;
    if (!(tot > 0)) return void (out.material += c);
    const f = c / tot;
    // falhas = filamento perdido → recompra, junto do material (igual ao "repor material")
    out.material += (num(r.material) + num(r.falhas) + num(r.consumiveis) + num(r.artesanal) + num(r.modelagem)) * f;
    out.energia += num(r.energia) * f;
    out.maquina += num(r.roiPeca) * f;
    out.reserva += (num(r.manutencao) + num(r.acabamento)) * f;
    dentro.falhas += num(r.falhas) * f;
    dentro.manut += num(r.manutencao) * f;
    dentro.acab += num(r.acabamento) * f;
  };
  const id = String(item.id || "");
  if (id.startsWith("k:")) {
    for (const c of item.componentes || []) {
      const pi = itens.find((x) => x.id === `p:${c.produtoId}`);
      parte(c.produtoId, num(pi?.custoProducao), num(c.quantidade));
    }
  } else parte(item.produtoId || id.slice(2), num(item.custoProducao), 1);
  out.material += num(item.embalagem);
  // o que sobrar (frete, ajuste da variação) fecha com o custo total do item
  const soma = Object.values(out).reduce((t, v) => t + v, 0);
  out.frete += Math.max(0, num(item.custoTotal) - soma);
  for (const k of Object.keys(dentro)) out[k] = dentro[k];
  for (const k of Object.keys(out)) out[k] = Math.round(out[k] * 10000) / 10000;
  out.pv = 3; // versão: falhas no material (07/12/2026) + falhas/manut/acab separados (08/12/2026)
  return out;
}

/** Soma as partes (por unidade × quantidade) de pedidos enriquecidos. */
export function somarPartes(linhas) {
  const out = { material: 0, revenda: 0, energia: 0, maquina: 0, reserva: 0, frete: 0, falhas: 0, manut: 0, acab: 0, semParte: 0 };
  for (const l of linhas || []) {
    if (!l.partes) {
      if (num(l.custo) > 0) out.semParte += num(l.custo);
      continue;
    }
    for (const k of ["material", "revenda", "energia", "maquina", "reserva", "frete", "falhas", "manut", "acab"]) out[k] += num(l.partes[k]) * (l.q || 1);
  }
  for (const k of Object.keys(out)) out[k] = r2(out[k]);
  return out;
}
