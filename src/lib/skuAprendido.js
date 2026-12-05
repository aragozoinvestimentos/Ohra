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

/** Resposta do Gustavo: mesmo produto soma uma confirmação; produto diferente recomeça em 1. */
export function responderVinculo(mem, sku, itemId, hoje) {
  const k = norm(sku);
  if (!k || !itemId) return mem || {};
  const v = (mem || {})[k];
  const vezes = v && v.itemId === itemId ? (Number(v.vezes) || 0) + 1 : 1;
  return { ...(mem || {}), [k]: { itemId, vezes, em: hoje } };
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
