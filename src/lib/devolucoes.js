// Devoluções por produto (13/12/2026, aprovado pela prévia "Prévia das novidades"). PURA.
// Fonte: os pedidos importados com situação "devolv…" (já ficam FORA do faturado).
// O arquivo da Olist não traz o motivo; o custo é o produto que não volta pra vender
// (estimativa: o custo do item no dia — se ele voltar bom, é menos).
const num = (v) => Number(v) || 0;
export const DIAS_DEVOLUCAO = 90;
// Régua (editável em Configuração → Regras → config_escada.devolucoes)
export const REGRAS_DEVOLUCAO = { atencao: 0.02, resolver: 0.05, minVendas: 10 };
export const regrasDevolucao = (cfgLoja) => ({ ...REGRAS_DEVOLUCAO, ...(cfgLoja?.devolucoes || {}) });
export const ehDevolucao = (p) => !p?.valido && /devolv/i.test(String(p?.situacao || ""));

const somarDias = (iso, n) => {
  const d = new Date(`${iso}T12:00:00`);
  d.setDate(d.getDate() + n);
  return d.toISOString().slice(0, 10);
};
const chaveDe = (p) => {
  const it = p.item;
  if (!it) return { k: `sku:${p.sku}`, nome: p.sku || "item sem cadastro", itemId: null };
  if (it.produtoId) return { k: `p:${it.produtoId}`, nome: String(it.nome).split(" — ")[0], itemId: `p:${it.produtoId}` };
  return { k: it.id, nome: it.nome, itemId: it.id };
};

/**
 * Por produto (pai; kit = ele mesmo) × canal, nos últimos `dias`:
 * [{ k, itemId, nome, canal, vendas (unid. válidas + devolvidas), devolvidas, taxa, valor, custo, estado ok|atencao|resolver|pouco }]
 * + total { vendas, devolvidas, taxa, valor, custo }.
 */
export function devolucoesPorProduto({ pedidos = [], hoje, dias = DIAS_DEVOLUCAO, regras = REGRAS_DEVOLUCAO }) {
  const de = somarDias(hoje, -(dias - 1));
  const m = new Map();
  const total = { vendas: 0, devolvidas: 0, valor: 0, custo: 0, pedidos: new Set() };
  for (const p of pedidos) {
    const d = String(p.data || "").slice(0, 10);
    if (d < de || d > hoje) continue;
    const dev = ehDevolucao(p);
    if (!p.valido && !dev) continue;
    const c = chaveDe(p);
    const kc = `${c.k}|${p.canal?.id || "fisico"}`;
    const g = m.get(kc) || { k: c.k, itemId: c.itemId, nome: c.nome, canal: p.canal || null, vendas: 0, devolvidas: 0, valor: 0, custo: 0, pedidos: [] };
    const q = num(p.q) || 1;
    g.vendas += q;
    total.vendas += q;
    if (dev) {
      g.devolvidas += q;
      g.valor += num(p.pago);
      g.custo += num(p.custo);
      g.pedidos.push({ pedido: p.ordem_compra || p.pedido, data: d });
      total.devolvidas += q;
      total.valor += num(p.pago);
      total.custo += num(p.custo);
      total.pedidos.add(p.pedido);
    }
    m.set(kc, g);
  }
  const linhas = [...m.values()]
    .filter((g) => g.devolvidas > 0)
    .map((g) => {
      const taxa = g.vendas > 0 ? g.devolvidas / g.vendas : 0;
      const estado = g.vendas < regras.minVendas ? "pouco" : taxa > regras.resolver ? "resolver" : taxa > regras.atencao ? "atencao" : "ok";
      return { ...g, taxa, estado };
    })
    .sort((a, b) => b.taxa - a.taxa || b.custo - a.custo);
  return { linhas, de, total: { ...total, nPedidos: total.pedidos.size, taxa: total.vendas > 0 ? total.devolvidas / total.vendas : 0 } };
}

/** Avisos do Início: só produto com ≥ minVendas e acima da régua de resolver/atenção. */
export function avisosDevolucao(res, mes) {
  return (res?.linhas || [])
    .filter((l) => l.estado === "resolver" || l.estado === "atencao")
    .map((l) => ({
      id: `devolucao|${l.k}|${l.canal?.id || "fisico"}|${mes}`,
      grupo: l.estado === "resolver" ? "resolver" : "atencao",
      ordem: 4,
      tom: l.estado === "resolver" ? "bad" : "warn",
      titulo: `${l.nome}: ${Math.round(l.taxa * 100)}% devolvido${l.canal ? ` (${l.canal.nome})` : ""}`,
      texto: `${l.devolvidas} de ${l.vendas} un. em ${DIAS_DEVOLUCAO} dias — a plataforma pode limitar o anúncio. Revise medidas no título e na 1ª foto, foto com algo pra dar escala e "tamanho real" na descrição.`,
      ir: { aba: "devolucoes" },
      rotulo: "Ver devoluções",
    }));
}
