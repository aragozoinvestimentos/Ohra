import { useMemo } from "react";
import { useCrescimento } from "./useCrescimento.js";
import { useCatalogo } from "./useCatalogo.js";
import { usePreferencia } from "./usePreferencia.js";
import { capacidadeDaFarm } from "../lib/capacidadeFarm.js";
import { infoSazonal, quandoVendeDe } from "../lib/calendario.js";

// Hora de mais uma impressora? (lib/capacidadeFarm.js decide; aqui só junta os dados.)
// Preço da impressora nova em preferencias_loja `farm:preco-nova-impressora`
// (vazio = o valor pago na impressora padrão).
export function useCapacidadeFarm() {
  const { dados, pedidosValidos, calendario, hoje } = useCrescimento();
  const { impressoras, farmConfig } = useCatalogo();
  const [precoNova, setPrecoNova] = usePreferencia("farm:preco-nova-impressora", null);
  const ativas = (impressoras || []).filter((i) => i.ativa !== false);
  const padrao = ativas.find((i) => i.padrao) || ativas[0] || null;
  const preco = Number(precoNova) > 0 ? Number(precoNova) : Number(padrao?.valor_pago) || null;
  const cap = useMemo(() => {
    const porId = new Map((dados.produtos || []).map((p) => [p.id, p]));
    const ehEpoca = (pid) => {
      const s = infoSazonal(quandoVendeDe(porId.get(pid)), calendario, hoje);
      return !!s && s.tipo === "epoca" && (s.fase === "subindo" || s.fase === "pico");
    };
    return capacidadeDaFarm({ pedidos: pedidosValidos, produtos: dados.produtos, impressoras, farmConfig, hoje, preco, ehEpoca });
  }, [pedidosValidos, dados.produtos, impressoras, farmConfig, hoje, preco, calendario]);
  return { cap, precoNova, setPrecoNova, precoPadrao: Number(padrao?.valor_pago) || null };
}
