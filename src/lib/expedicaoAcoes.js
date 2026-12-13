// Gravações da Expedição (schema v76) — só aqui. Nada de dado de cliente: pedido, rastreio, itens.
import { supabase } from "./supabaseClient.js";

export const SQL_EXPEDICAO = "Rode o supabase/schema_v76.sql no Supabase pra guardar as etiquetas por 7 dias";
const avisar = () => window.dispatchEvent(new Event("ohra:expedicao"));

/** Guarda (ou atualiza) as etiquetas impressas. → { ok, erro } */
export async function guardarEtiquetas(lojaId, montadas, { conferido = () => null, lote } = {}) {
  if (!supabase) return { ok: false, erro: "sem conexão" };
  const agora = new Date().toISOString();
  const linhas = montadas
    .filter((e) => e.pedido)
    .map((e) => ({
      loja_id: lojaId,
      pedido: e.pedido,
      rastreio: e.rastreio || null,
      itens: e.linhas.map((l) => ({ qtd: l.qtd, sku: l.sku, nome: l.nome, curto: l.curto || undefined, cc: 1, pecas: l.pecas, ligado: !!l.ligado })),
      pecas: e.pecas || 0,
      conferido: conferido(e),
      lote: lote || null,
      prazo: e.prazo || null,
      impresso_em: agora,
    }));
  if (!linhas.length) return { ok: true };
  let r = await supabase.from("expedicao_etiquetas").upsert(linhas, { onConflict: "loja_id,pedido" });
  // v76 rodado antes da coluna prazo: grava sem ela
  if (r.error && /prazo/i.test(r.error.message)) r = await supabase.from("expedicao_etiquetas").upsert(linhas.map((l) => { const c = { ...l }; delete c.prazo; return c; }), { onConflict: "loja_id,pedido" });
  if (r.error) return { ok: false, erro: /relation|does not exist|schema cache/i.test(r.error.message) ? SQL_EXPEDICAO : r.error.message };
  avisar();
  return { ok: true };
}

export async function marcarReimpressas(ids) {
  if (!supabase || !ids.length) return;
  await supabase.from("expedicao_etiquetas").update({ impresso_em: new Date().toISOString() }).in("id", ids);
  avisar();
}

export async function apagarEtiquetas(ids) {
  if (!supabase || !ids.length) return { ok: true };
  const r = await supabase.from("expedicao_etiquetas").delete().in("id", ids);
  avisar();
  return r.error ? { ok: false, erro: r.error.message } : { ok: true };
}
