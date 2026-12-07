import { useEffect, useState } from "react";
import { supabase } from "../lib/supabaseClient.js";
import { useLoja } from "../lib/LojaContext.jsx";

// Registros do Registro de impressões da loja (só leitura + realtime) — pro acerto das
// falhas no "Estou ganhando?" e a taxa de falha por produto (lib/acertos.js).
export function useRegistrosImpressao() {
  const { lojaId } = useLoja();
  const [regs, setRegs] = useState([]);
  useEffect(() => {
    if (!supabase || !lojaId) return;
    let ativo = true;
    let timer = null;
    async function carregar() {
      try {
        const r = await supabase.from("registros_impressao").select("id,produto_id,produto_nome,status,falha_pct,custo_lote_estimado,quantidade_lote,criado_em").eq("loja_id", lojaId);
        if (ativo && !r.error) setRegs(r.data || []);
      } catch {
        // sem rede: mantém o que tinha
      }
    }
    const agendar = () => {
      clearTimeout(timer);
      timer = setTimeout(carregar, 300);
    };
    carregar();
    const ch = supabase
      .channel(`reg-imp-${Math.random().toString(36).slice(2)}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "registros_impressao" }, agendar)
      .subscribe();
    return () => {
      ativo = false;
      clearTimeout(timer);
      supabase.removeChannel(ch);
    };
  }, [lojaId]);
  return regs;
}
