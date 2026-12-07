import { useEffect, useMemo } from "react";
import { useCrescimento } from "./useCrescimento.js";
import { useLancamentosCaixa } from "./useLancamentosCaixa.js";
import { usePedidos } from "./usePedidos.js";
import { usePreferencia } from "./usePreferencia.js";
import { cascataDoPeriodo, despesasFixasDoMes, vendasSoNoCaixa } from "../lib/resumoLoja.js";
import { CHAVE_MEDALHAS, andamentoMedalhas, diasNoMes, historicoMedalhas, mesesAntes, metaDasMedalhas, pesosDoDia } from "../lib/medalhas.js";
import { hojeSP } from "../lib/datas.js";

// Metas com medalhas (07/12/2026): junta a MESMA conta do "Estou ganhando?" de cada mês
// (cascataDoPeriodo) com a conta das medalhas (lib/medalhas.js) e congela a meta do mês
// em preferencias_loja `metas:medalhas` = { 'AAAA-MM': retrato } na 1ª visita do mês.
export function useMedalhas() {
  const cres = useCrescimento();
  const ped = usePedidos();
  const { lancamentos } = useLancamentosCaixa();
  const [retratos, setRetratos, info] = usePreferencia(CHAVE_MEDALHAS, {});
  const hoje = hojeSP();
  const mes = hoje.slice(0, 7);
  const pedidos = cres.pedidosValidos;
  const linhasAds = cres.linhasAds;

  const meses = useMemo(() => {
    const lista = [mes, ...mesesAntes(mes, 12)];
    return lista.map((m) => {
      const fim = `${m}-${String(diasNoMes(m)).padStart(2, "0")}`;
      const t = cascataDoPeriodo({ pedidos: pedidos || [], linhasAds, lancamentos: lancamentos || [], de: `${m}-01`, ate: fim < hoje ? fim : hoje }).total;
      return { mes: m, pago: t.pago, depoisAds: t.depoisAds, liquido: t.liquido != null ? t.liquido : t.depoisAds, fixas: t.fixas || 0 };
    });
  }, [pedidos, linhasAds, lancamentos, mes, hoje]);

  const calculada = useMemo(() => metaDasMedalhas({ mes, meses }), [mes, meses]);
  const retrato = retratos?.[mes] || null;
  const pronto = info?.carregado && !ped.carregando && (pedidos || []).length > 0;
  useEffect(() => {
    if (!pronto || retrato || !calculada) return;
    setRetratos({ ...(retratos || {}), [mes]: { ...calculada, em: hoje } });
  }, [pronto, retrato, calculada, mes]); // eslint-disable-line react-hooks/exhaustive-deps

  const vendasDia = useMemo(() => {
    const m = new Map();
    for (const p of pedidos || []) {
      if (!p.valido) continue;
      const d = String(p.data).slice(0, 10);
      m.set(d, (m.get(d) || 0) + (Number(p.pago) || 0));
    }
    // vendas lançadas só no Caixa (mesma conta do Estou ganhando?)
    for (const x of vendasSoNoCaixa(lancamentos || [], "2000-01-01", hoje).itens) m.set(x.data, (m.get(x.data) || 0) + x.valor);
    return m;
  }, [pedidos, lancamentos, hoje]);
  const pesos = useMemo(() => pesosDoDia(vendasDia, hoje), [vendasDia, hoje]);
  const atual = meses[0];
  const ret = retrato || calculada;
  const andamento = useMemo(
    () => (ret ? andamentoMedalhas({ retrato: ret, hoje, vendasDia, pesos, liquido: atual?.liquido ?? null, fixas: despesasFixasDoMes(lancamentos || [], mes).total }) : null),
    [ret, hoje, vendasDia, pesos, atual, lancamentos, mes]
  );
  // Meses de antes da aba existir: a medalha é refeita com a mesma regra (meta pelos 3
  // meses antes de cada um) — marcados como "calculada depois".
  const historico = useMemo(() => {
    const todos = { ...(retratos || {}) };
    const calc = new Set();
    for (const m of meses.slice(1)) {
      if (todos[m]) continue;
      const r = metaDasMedalhas({ mes: m, meses });
      if (r) {
        todos[m] = r;
        calc.add(m);
      }
    }
    return historicoMedalhas({ retratos: todos, meses, mesAtual: mes })
      .filter((h) => h.pago > 0)
      .map((h) => ({ ...h, depois: calc.has(h.mes) }));
  }, [retratos, meses, mes]);
  return { andamento, retrato: ret, congelada: !!retrato, historico, meses, carregando: !pronto, semBase: pronto && !ret };
}
