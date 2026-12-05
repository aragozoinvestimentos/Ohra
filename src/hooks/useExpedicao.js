import { useEffect, useState } from "react";
import { supabase } from "../lib/supabaseClient.js";
import { useLoja } from "../lib/LojaContext.jsx";

let seq = 0;

// Etiquetas guardadas da Expedição (schema v76), com realtime — o mesmo estado em todos os
// aparelhos. Sem a tabela, `disponivel` = false e a lista fica vazia.
export function useExpedicao() {
  const { lojaId } = useLoja();
  const [estado, setEstado] = useState({ linhas: [], disponivel: true });

  useEffect(() => {
    if (!supabase) return;
    let ativo = true;
    let timer = null;
    async function carregar() {
      try {
        let q = supabase.from("expedicao_etiquetas").select("*");
        if (lojaId) q = q.eq("loja_id", lojaId);
        const r = await q;
        if (!ativo) return;
        setEstado(r.error ? { linhas: [], disponivel: false } : { linhas: r.data || [], disponivel: true });
      } catch {
        // rede: mantém o que tinha
      }
    }
    const agendar = () => {
      clearTimeout(timer);
      timer = setTimeout(carregar, 150);
    };
    carregar();
    const ch = supabase
      .channel(`expedicao-realtime-${++seq}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "expedicao_etiquetas" }, agendar)
      .subscribe();
    const aoVoltar = () => document.visibilityState === "visible" && agendar();
    document.addEventListener("visibilitychange", aoVoltar);
    window.addEventListener("focus", agendar);
    window.addEventListener("ohra:expedicao", agendar);
    return () => {
      ativo = false;
      clearTimeout(timer);
      supabase.removeChannel(ch);
      document.removeEventListener("visibilitychange", aoVoltar);
      window.removeEventListener("focus", agendar);
      window.removeEventListener("ohra:expedicao", agendar);
    };
  }, [lojaId]);

  return estado;
}
