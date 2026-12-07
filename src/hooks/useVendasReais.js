import { useEffect, useMemo } from "react";
import { usePedidos } from "./usePedidos.js";
import { coberturaPedidos, enriquecer } from "../lib/pedidos.js";
import { useRankingData } from "./useRankingData.js";
import { useAnunciosGrupo } from "./useAnunciosGrupo.js";
import { skusDosGrupos } from "../lib/anunciosGrupo.js";
import { itensSoNoGrupo } from "../lib/grupoRampa.js";
import { usePreferencia } from "./usePreferencia.js";
import { CHAVE_VINCULOS, vinculoDe } from "../lib/skuAprendido.js";
import { despesasPorPedido, juntarConversoes } from "../lib/afiliadosShopee.js";
import { partesDoItem } from "../lib/dinheiroResumo.js";
import { congelarLinhas, registrarRecalculo } from "../lib/congelarAcoes.js";
import { useExtratoCarteira } from "./useExtratoCarteira.js";
import { repassesDoExtrato } from "../lib/repasseReal.js";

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
  const { itemNoCanal, precos, produtos, materiais, itens: itensVivos } = useRankingData();
  const opcaoDoSku = useOpcaoDoSku(itens, precos);
  const afiliados = useDespesasAfiliado(ped.importacoes);
  // Repasse REAL da Shopee pelo Extrato do Meu Saldo (08/12/2026)
  const { registros: extrato } = useExtratoCarteira();
  const repasses = useMemo(() => {
    const m = repassesDoExtrato(extrato);
    return m.size ? m : null;
  }, [extrato]);
  // Partes do custo (material, energia, máquina, reserva…) de cada item AO VIVO —
  // a venda congelada (v77) já traz as dela.
  const partesDe = useMemo(() => criarPartesDe({ produtos, itens: itensVivos, materiais }), [produtos, itensVivos, materiais]);
  const linhas = useMemo(
    () => enriquecer(ped.pedidos, { itens, canais, cfgDoProduto, itemNoCanal, opcaoDoSku, afiliados, repasses }).map((l) => (l.partes || !l.item ? l : { ...l, partes: partesDe(l.item) })),
    [ped.pedidos, itens, canais, cfgDoProduto, itemNoCanal, opcaoDoSku, afiliados, repasses, partesDe]
  );
  // Congela (v77) as vendas que ainda não têm o resultado guardado: a partir daqui o
  // custo/taxa delas não muda mais quando o cadastro muda.
  const catalogoPronto = (itens || []).length > 0 && (canais || []).length > 0;
  useEffect(() => {
    if (!catalogoPronto || ped.carregando) return;
    const falta = linhas.filter((l) => l.item && !l.congeladoOk);
    if (falta.length) congelarLinhas(falta);
  }, [linhas, catalogoPronto, ped.carregando]);
  useEffect(() => {
    registrarRecalculo(async (de, ate) => {
      const sel = (ped.pedidos || []).filter((p) => String(p.data).slice(0, 10) >= de && String(p.data).slice(0, 10) <= ate);
      const vivas = enriquecer(sel, { itens, canais, cfgDoProduto, itemNoCanal, opcaoDoSku, afiliados, semCongelar: true }).map((l) => (!l.item ? l : { ...l, partes: partesDe(l.item) }));
      return congelarLinhas(vivas.filter((l) => l.item), { forcar: true });
    });
  }, [ped.pedidos, itens, canais, cfgDoProduto, itemNoCanal, opcaoDoSku, afiliados, partesDe]);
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

// Partes do custo por item, com cache (o mesmo item × custo só é calculado uma vez).
function criarPartesDe(ctx) {
  const cache = new Map();
  return (item) => {
    if (!item) return null;
    const k = `${item.id}|${item.custoTotal}`;
    if (!cache.has(k)) cache.set(k, partesDoItem(item, ctx));
    return cache.get(k);
  };
}
