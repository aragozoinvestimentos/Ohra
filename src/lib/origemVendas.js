// De onde vieram as vendas (08/12/2026, aprovado pelo Gustavo pela prévia "De onde vieram
// as vendas"). Conta ÚNICA (PURA) usada pelo bloco do Painel do anúncio → Resumo e pela
// tabela "Resultado por origem da venda" do Estou ganhando?.
//
// Origens: Ads do anúncio · GMV Max da Loja · Afiliados · Orgânico.
// Regras (combinadas):
//  • Os arquivos não ligam pedido a pedido ao Ads; o CSV dá a CONTAGEM de vendas via Ads
//    (já cortada pelas pagas — ROAS ajustado). Essas vendas saem primeiro dos pedidos SEM
//    afiliado (orgânico e Ads não se distinguem: gastou Ads, fica com o Ads).
//  • Afiliado só com certeza: pedido que está no relatório de conversão. Só vai pro Ads
//    quando a contagem do Ads não cabe nos pedidos sem afiliado (venda de duas origens).
//  • GMV Max da Loja: as vendas que o arquivo próprio dá pro produto, do que sobrou sem
//    afiliado (nunca a mesma venda do Ads próprio). Gasto da linha = o gasto total da
//    campanha da loja no período (o mesmo do "− Ads" da cascata).
//  • Orgânico: o resto. Vendas lançadas só no Caixa entram aqui (sem custo, como na cascata).
// Total: Σ lucro das origens (+ acerto das falhas) = lucro bruto − Ads da cascata.
import { adsNaJanela, gastoAdsNaJanela } from "./ads.js";
import { cascataDoPeriodo, lucroDaLinha } from "./resumoLoja.js";
import { normSku } from "./relatorioShopee.js";

const num = (v) => Number(v) || 0;
const r2 = (v) => Math.round(v * 100) / 100;
const r1 = (v) => Math.round(v * 10) / 10;
const dia = (d) => String(d || "").slice(0, 10);
const diasEntre = (a, b) => Math.round((new Date(`${b}T12:00:00`) - new Date(`${a}T12:00:00`)) / 864e5);

export const ORIGENS = [
  { k: "ads", nome: "Ads dos anúncios", curto: "Ads", custo: "gasto de Ads" },
  { k: "gmv", nome: "GMV Max da Loja", curto: "GMV Max", custo: "gasto da campanha da loja" },
  { k: "af", nome: "Afiliados", curto: "Afiliado", custo: "comissão + taxa da Shopee" },
  { k: "org", nome: "Orgânico", curto: "Orgânico", custo: "nada" },
];

const vazio = () => ({ un: 0, fat: 0, lucroAntes: 0, custoVender: 0, gasto: 0, lucro: 0 });
const chaveAnuncio = (canalId, an) => `${canalId || "fisico"}|${an.tipo}|${an.id}`;

// Vendas da GMV Max da Loja de um SKU num período (janelas do arquivo, proporcional aos dias).
export function gmvDoSku(gmvPorSku, sku, de, ate) {
  const t = { gasto: 0, vendas: 0 };
  for (const j of gmvPorSku?.get?.(normSku(sku)) || []) {
    const ini = j.de > de ? j.de : de;
    const fim = j.ate < ate ? j.ate : ate;
    if (fim < ini) continue;
    const nJ = Math.max(1, diasEntre(j.de, j.ate) + 1);
    const nO = diasEntre(ini, fim) + 1;
    t.gasto += (num(j.gasto) * nO) / nJ;
    t.vendas += (num(j.vendas) * nO) / nJ;
  }
  return t;
}

/**
 * Reparte as vendas de cada anúncio entre as origens.
 * linhas: pedidos válidos (enriquecidos); anuncioDoPedido(l) → {tipo,id} | null
 * linhasAds: o do useCrescimento ({ linhas, lojaLinha, gmvPorSku })
 * → { porAnuncio: Map(chave → { ads, gmv, af, org, total, dupla, gastoAds, gastoGmv }), origens: {ads,gmv,af,org} }
 */
export function reparteOrigens({ linhas = [], anuncioDoPedido, linhasAds, de, ate }) {
  const grupos = new Map();
  const peg = (k, canalId) => {
    if (!grupos.has(k)) grupos.set(k, { k, canalId, semAf: [], comAf: [], ads: null, gmvVendas: 0, gmvGasto: 0, sku: null });
    return grupos.get(k);
  };
  for (const p of linhas) {
    if (!p.valido) continue;
    const d = dia(p.data);
    if (d < de || d > ate) continue;
    const an = (anuncioDoPedido && anuncioDoPedido(p)) || { tipo: "item", id: p.id_item || p.sku || "?" };
    const g = peg(chaveAnuncio(p.canal_id, an), p.canal_id);
    (num(p.afiliado) > 0 ? g.comAf : g.semAf).push(p);
    if (!g.sku && an.tipo !== "grupo" && p.item?.sku && (p.id_item === `p:${an.id}` || p.id_item === `k:${an.id}`)) g.sku = p.item.sku;
    if (!g.canal && p.canal) g.canal = p.canal;
  }
  // Ads próprio de cada anúncio
  for (const l of linhasAds?.linhas || []) {
    if (!l.canal?.id || !l.tipo || !l.id) continue;
    const g = peg(chaveAnuncio(l.canal.id, { tipo: l.tipo, id: l.id }), l.canal.id);
    const a = adsNaJanela(l.periodos || [], l.semanas || [], de, ate);
    const gasto = gastoAdsNaJanela(l.periodos || [], l.semanas || [], de, ate);
    g.ads = { vendas: num(a?.vendas), gasto: num(gasto) };
    if (!g.sku && l.tipo !== "grupo" && l.item?.sku) g.sku = l.item.sku;
    g.canal = g.canal || l.canal;
  }
  // GMV Max da Loja por produto (só Shopee, produto/kit com SKU)
  for (const g of grupos.values()) {
    if (!g.sku || (g.canal && g.canal.tipo !== "shopee")) continue;
    const t = gmvDoSku(linhasAds?.gmvPorSku, g.sku, de, ate);
    g.gmvVendas = t.vendas;
    g.gmvGasto = t.gasto;
  }
  const origens = { ads: vazio(), gmv: vazio(), af: vazio(), org: vazio() };
  const porAnuncio = new Map();
  for (const g of grupos.values()) {
    const soma = (ls) => ls.reduce((t, p) => ({ un: t.un + num(p.q), fat: t.fat + num(p.pago), lucro: t.lucro + lucroDaLinha(p), af: t.af + num(p.afiliado) }), { un: 0, fat: 0, lucro: 0, af: 0 });
    const N = soma(g.semAf), F = soma(g.comAf);
    const porUn = (s) => (s.un > 0 ? { fat: s.fat / s.un, lucro: s.lucro / s.un, af: s.af / s.un } : { fat: 0, lucro: 0, af: 0 });
    const uN = porUn(N), uF = porUn(F);
    const A = Math.min(num(g.ads?.vendas), N.un + F.un);
    const aN = Math.min(A, N.un), aF = A - aN;
    const G = Math.min(g.gmvVendas, N.un - aN);
    const o = N.un - aN - G;
    const fF = F.un - aF;
    const r = { ads: vazio(), gmv: vazio(), af: vazio(), org: vazio(), total: { un: N.un + F.un, fat: N.fat + F.fat }, dupla: aF, canalId: g.canalId };
    const por = (b, n, u) => {
      b.un += n;
      b.fat += n * u.fat;
      b.lucroAntes += n * (u.lucro + u.af);
      b.lucro += n * u.lucro;
      b.custoVender += n * u.af;
    };
    por(r.ads, aN, uN);
    por(r.ads, aF, uF);
    por(r.gmv, G, uN);
    por(r.af, fF, uF);
    por(r.org, o, uN);
    r.ads.gasto = num(g.ads?.gasto);
    r.ads.custoVender += r.ads.gasto;
    r.ads.lucro -= r.ads.gasto;
    r.gmv.gasto = g.gmvGasto;
    r.temAds = !!g.ads;
    for (const k of ["ads", "gmv", "af", "org"]) {
      const b = origens[k];
      b.un += r[k].un;
      b.fat += r[k].fat;
      b.lucroAntes += r[k].lucroAntes;
      b.custoVender += r[k].custoVender;
      b.lucro += r[k].lucro;
      b.gasto += r[k].gasto;
    }
    porAnuncio.set(g.k, r);
  }
  // GMV Max da Loja: o gasto da linha é o gasto total da campanha (o mesmo da cascata)
  const ll = linhasAds?.lojaLinha;
  const gLoja = ll ? num(gastoAdsNaJanela(ll.periodos || [], ll.semanas || [], de, ate)) : 0;
  origens.gmv.gasto = gLoja;
  origens.gmv.custoVender = gLoja;
  origens.gmv.lucro = origens.gmv.lucroAntes - gLoja;
  return { porAnuncio, origens };
}

/** Tabela "Resultado por origem da venda" do Estou ganhando? (fecha com a cascata). */
export function resultadoPorOrigem({ pedidos = [], anuncioDoPedido, linhasAds, lancamentos = [], de, ate }) {
  const cas = cascataDoPeriodo({ pedidos, linhasAds, lancamentos, de, ate });
  const t = cas.total;
  const rep = reparteOrigens({ linhas: pedidos, anuncioDoPedido, linhasAds, de, ate });
  const { origens } = rep;
  // vendas lançadas só no Caixa: orgânico, sem custo
  const so = num(t.soCaixa);
  if (so > 0) {
    origens.org.fat += so;
    origens.org.lucroAntes += so;
    origens.org.lucro += so;
  }
  // gasto de Ads que a cascata conta e não ficou em nenhum anúncio (linha sem canal, etc.)
  const gastoContado = origens.ads.gasto + origens.gmv.gasto;
  const resto = num(t.ads) - gastoContado;
  if (Math.abs(resto) >= 0.01) {
    origens.ads.gasto += resto;
    origens.ads.custoVender += resto;
    origens.ads.lucro -= resto;
  }
  const linhas = ORIGENS.map((o) => {
    const b = origens[o.k];
    return { ...o, un: r1(b.un), fat: r2(b.fat), produto: r2(b.fat - b.lucroAntes), custoVender: r2(b.custoVender), lucro: r2(b.lucro), margem: b.fat > 0 ? b.lucro / b.fat : null };
  }).filter((x) => x.un > 0.05 || Math.abs(x.custoVender) >= 0.01 || x.fat > 0);
  const soma = (k) => r2(linhas.reduce((s, x) => s + x[k], 0));
  return {
    linhas,
    total: { fat: soma("fat"), produto: soma("produto"), custoVender: soma("custoVender"), lucro: soma("lucro") },
    acertoFalhas: t.acertoFalhas,
    fixas: t.fixas,
    liquido: t.liquido,
    depoisAds: t.depoisAds,
    dupla: r1([...rep.porAnuncio.values()].reduce((s, r) => s + r.dupla, 0)),
  };
}
