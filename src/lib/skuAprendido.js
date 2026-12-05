// SKU aprendido (05/12/2026, combinado com o Gustavo): quando o SKU que vem da plataforma
// não é o SKU exato de um item (ligado só pelo começo, ex. CH-OC-BP → CH-OC, ou nem isso),
// a Expedição pergunta "é este produto?". A resposta fica guardada por loja
// (preferencias_loja `sku:vinculos` = { SKU: { itemId, vezes, em } }) e vale no app
// inteiro: etiquetas, pedidos importados, vendas, estoque e lucro. Na próxima vez o app já
// usa a resposta e pergunta de novo pra confirmar; com CONFIRMAR_VEZES respostas iguais,
// para de perguntar. Corrigir (outro produto) recomeça a contagem.
import { ligarSku } from "./pedidos.js";

export const CHAVE_VINCULOS = "sku:vinculos";
export const CONFIRMAR_VEZES = 3;

const norm = (s) => String(s ?? "").trim().toUpperCase();

/** Vínculo guardado pra esse SKU (ou null). */
export function vinculoDe(mem, sku) {
  const v = mem?.[norm(sku)];
  return v && v.itemId ? v : null;
}

/** true = já confirmado vezes suficientes — não pergunta mais. */
export const vinculoFirme = (v) => !!v && (Number(v.vezes) || 0) >= CONFIRMAR_VEZES;

/**
 * Resposta do Gustavo. Cada PEDIDO conta no máximo uma vez (05/12/2026: clicar 3 vezes
 * seguidas sem querer não pode firmar o vínculo) — sem pedido (painel de Atualizar dados)
 * conta uma vez por dia. Mesmo produto soma uma confirmação; produto diferente recomeça em 1
 * e guarda o vínculo de antes pra "desfazer".
 */
export function responderVinculo(mem, sku, itemId, hoje, pedido = null) {
  const k = norm(sku);
  if (!k || !itemId) return mem || {};
  const ref = pedido ? norm(pedido) : `dia:${hoje}`;
  const v = (mem || {})[k];
  if (v && v.itemId === itemId) {
    const refs = Array.isArray(v.refs) ? v.refs : [];
    if (refs.includes(ref)) return mem;
    return { ...mem, [k]: { ...v, vezes: (Number(v.vezes) || 0) + 1, em: hoje, refs: [...refs, ref].slice(-12) } };
  }
  const anterior = v ? { itemId: v.itemId, vezes: v.vezes, em: v.em, refs: v.refs || [] } : null;
  return { ...(mem || {}), [k]: { itemId, vezes: 1, em: hoje, refs: [ref], anterior } };
}

/** true = este pedido (ou o dia, sem pedido) já respondeu pra esse SKU. */
export function respondidoEm(v, pedido, hoje) {
  const ref = pedido ? norm(pedido) : `dia:${hoje}`;
  return !!v && Array.isArray(v.refs) && v.refs.includes(ref);
}

/** Desfaz a resposta deste pedido (ou do dia): tira a confirmação; se foi uma troca de produto, volta o de antes. */
export function desfazerVinculo(mem, sku, pedido, hoje) {
  const k = norm(sku);
  const v = (mem || {})[k];
  const ref = pedido ? norm(pedido) : `dia:${hoje}`;
  if (!v || !Array.isArray(v.refs) || !v.refs.includes(ref)) return mem || {};
  const refs = v.refs.filter((r) => r !== ref);
  const out = { ...mem };
  if (refs.length) out[k] = { ...v, refs, vezes: Math.max(0, (Number(v.vezes) || 0) - 1) };
  else if (v.anterior?.itemId) out[k] = v.anterior;
  else delete out[k];
  return out;
}

/** Tira o vínculo (volta pra regra do começo do SKU). */
export function esquecerVinculo(mem, sku) {
  const out = { ...(mem || {}) };
  delete out[norm(sku)];
  return out;
}

/** Liga o SKU a um item: vínculo aprendido (se o item ainda existe) › regra de sempre. */
export function ligarComVinculos(sku, itens, mem) {
  const v = vinculoDe(mem, sku);
  if (v) {
    const it = (itens || []).find((i) => i.id === v.itemId);
    if (it) return it;
  }
  return ligarSku(sku, itens);
}
