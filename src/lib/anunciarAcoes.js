// Marcar "feito" na Anunciar (publicacoes_canal) — usado pelo Início no aviso
// "atualizar o anúncio" (20/12/2026): "✓ Já digitei tudo" grava o que está na
// tela (preço cheio fixo, promo, preço da promoção) pra cada item do anúncio.
import { supabase } from "./supabaseClient.js";
import { recarregarCatalogo } from "./catalogoStore.js";

export async function marcarAnunciosFeitos({ lojaId, canalId, linhas }) {
  if (!supabase || !linhas?.length) return { ok: false, msg: "nada pra marcar" };
  const agora = new Date().toISOString();
  const { error } = await supabase.from("publicacoes_canal").upsert(
    linhas.map((l) => ({
      loja_id: lojaId || null,
      item_tipo: l.tipo,
      item_id: l.id,
      canal_id: canalId,
      preco_original: l.original,
      promo: l.promo,
      cliente_paga: l.clientePaga,
      publicado_em: agora,
    })),
    { onConflict: "item_tipo,item_id,canal_id" }
  );
  if (error) return { ok: false, msg: error.message };
  recarregarCatalogo();
  return { ok: true };
}
