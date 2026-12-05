import { useMemo } from "react";
import { usePedidos } from "./usePedidos.js";
import { coberturaPedidos, enriquecer } from "../lib/pedidos.js";
import { useRankingData } from "./useRankingData.js";
import { useAnunciosGrupo } from "./useAnunciosGrupo.js";
import { skusDosGrupos } from "../lib/anunciosGrupo.js";
import { itensSoNoGrupo } from "../lib/grupoRampa.js";
import { usePreferencia } from "./usePreferencia.js";
import { CHAVE_VINCULOS, vinculoDe } from "../lib/skuAprendido.js";
import { despesasPorPedido, juntarConversoes } from "../lib/afiliadosShopee.js";

/** Despesa de afiliado por nº do pedido na Shopee (relatório de conversão importado). */
export function useDespesasAfiliado(importacoes) {
  return useMemo(() => {
    const m = despesasPorPedido(juntarConversoes(importacoes));
    return m.size ? m : null;
  }, [importacoes]);
}

// Vendas REAIS (aba Análise, v55) prontas pras outras contas: pedidos com
// valor pago e lucro (custo e taxas de HOJE) + em que dias cada plataforma já
// tem pedidos importados (`cobertura.cobre(canal, de, ate)`).
export function useVendasReais({ itens, canais, cfgDoProduto }) {
  const ped = usePedidos();
  // venda física / canal orgânico: custo com a embalagem dele (v56)
  const { itemNoCanal, precos } = useRankingData();
  const opcaoDoSku = useOpcaoDoSku(itens, precos);
  const afiliados = useDespesasAfiliado(ped.importacoes);
  const linhas = useMemo(() => enriquecer(ped.pedidos, { itens, canais, cfgDoProduto, itemNoCanal, opcaoDoSku, afiliados }), [ped.pedidos, itens, canais, cfgDoProduto, itemNoCanal, opcaoDoSku, afiliados]);
  const cobertura = useMemo(() => coberturaPedidos(ped.importacoes), [ped.importacoes]);
  return { ...ped, linhas, cobertura };
}

// Opções dos anúncios com vários itens: SKU da opção → item da opção. Conta
// como venda DO ANÚNCIO quando o SKU tem sufixo ou o item só existe nele.
// Mesma regra em Vendas do mês, Análise e Live.
export function useOpcaoDoSku(itens, precos) {
  const { grupos } = useAnunciosGrupo();
  // SKU aprendido (Expedição → "é este produto?"): vale depois das opções de anúncio
  const [vinculos] = usePreferencia(CHAVE_VINCULOS, {});
  return useMemo(() => {
    const m = skusDosGrupos(grupos, itens);
    const temVinc = vinculos && Object.keys(vinculos).length > 0;
    if (!m.size && !temVinc) return null;
    const so = m.size ? itensSoNoGrupo({ grupos, itens, precos }) : new Set();
    return (sku) => {
      const o = m.get(String(sku || "").trim().toUpperCase());
      if (o) return { ...o, doGrupo: o.comSufixo || so.has(o.itemId) };
      const v = temVinc ? vinculoDe(vinculos, sku) : null;
      return v ? { itemId: v.itemId, doGrupo: false, aprendido: true } : null;
    };
  }, [grupos, itens, precos, vinculos]);
}
