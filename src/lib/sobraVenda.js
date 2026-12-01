// "Sobra por venda depois de todo o Ads" (30/11/2026, aprovado pela prévia "Sobra por
// venda"). Conta ÚNICA, PURA. A mesma régua pra todo anúncio, tenha Ads próprio ou
// venda pela GMV Max da Loja: lucro por venda (pedidos pagos, custo e taxas de hoje)
// − Ads por venda (Ads próprio + o que a GMV Max da Loja gastou neste produto ÷ vendas)
// nos últimos 30 dias. Quem decide o aviso: o "1 unidade" (o item principal do anúncio)
// quando vendeu ≥ MIN_VENDAS_ITEM; senão o anúncio inteiro (pelo mix real).
export const DIAS_SOBRA = 30;
export const MIN_VENDAS_SOBRA = 5; // abaixo disso, poucos dados — sem aviso
export const MIN_VENDAS_ITEM = 3;

const r2 = (v) => Math.round(v * 100) / 100;

/**
 * porItem = [{ id, nome, vendas, lucro (soma) }]; principalId = item do anúncio (p:/k:);
 * ads = { proprio, gmv } no período; minimo = lucro mínimo aceitável por venda do principal.
 * → null | { vendas, adsVenda, adsProprio, adsGmv, itens: [{ id, nome, vendas, lucroVenda, sobra }],
 *            total: { lucroVenda, sobra }, decide: "item"|"anuncio", sobra, minimo, estado ok|atencao|resolver }
 */
export function sobraPorVenda({ porItem = [], principalId = null, ads = {}, minimo = 0, adsDesconhecido = false }) {
  const vendas = porItem.reduce((t, x) => t + (Number(x.vendas) || 0), 0);
  if (!(vendas > 0)) return null;
  const adsProprio = Number(ads.proprio) || 0;
  const adsGmv = Number(ads.gmv) || 0;
  const adsVenda = (adsProprio + adsGmv) / vendas;
  const itens = porItem
    .filter((x) => Number(x.vendas) > 0)
    .map((x) => {
      const lucroVenda = Number(x.lucro) / Number(x.vendas);
      return { id: x.id, nome: x.nome, vendas: Number(x.vendas), lucroVenda: r2(lucroVenda), sobra: r2(lucroVenda - adsVenda) };
    })
    .sort((a, b) => (a.id === principalId ? -1 : b.id === principalId ? 1 : 0) || a.vendas - b.vendas);
  const lucroTotal = porItem.reduce((t, x) => t + (Number(x.lucro) || 0), 0);
  const total = { lucroVenda: r2(lucroTotal / vendas), sobra: r2(lucroTotal / vendas - adsVenda) };
  const prin = itens.find((x) => x.id === principalId);
  const decide = prin && prin.vendas >= MIN_VENDAS_ITEM ? "item" : "anuncio";
  const sobra = decide === "item" ? prin.sobra : total.sobra;
  let estado = "ok";
  // Só avisa quando o Ads é que leva a sobra (sem Ads, o aviso de preço já cuida) e com dado suficiente.
  if (!adsDesconhecido && vendas >= MIN_VENDAS_SOBRA && adsVenda > 0.005) {
    if (sobra <= 0) estado = "resolver";
    else if (sobra < (Number(minimo) || 0) - 0.004) estado = "atencao";
  }
  return { vendas, adsVenda: r2(adsVenda), adsProprio: r2(adsProprio), adsGmv: r2(adsGmv), itens, total, decide, principal: prin || null, sobra: r2(sobra), minimo: r2(Number(minimo) || 0), estado, adsDesconhecido };
}

export const brlSobra = (v) => (Number(v) || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
