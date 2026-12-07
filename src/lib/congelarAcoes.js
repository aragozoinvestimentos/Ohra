// Gravação do congelado das vendas (schema v77, pedidos_itens.congelado) — SÓ aqui.
// Conta (o que congelar) em lib/pedidos.js (congeladoDaLinha/congeladoValido).
import { supabase } from "./supabaseClient.js";
import { congeladoDaLinha } from "./pedidos.js";
import { hojeSP } from "./datas.js";
import { recarregarPedidos } from "../hooks/usePedidos.js";

let semFuncao = false;
const tentadas = new Set();

/** Grava o congelado das linhas (enriquecidas AO VIVO). → { ok, n, semSql } */
export async function congelarLinhas(linhas, { forcar = false } = {}) {
  if (!supabase || semFuncao) return { ok: false, n: 0, semSql: semFuncao };
  const em = hojeSP();
  const dados = [];
  for (const l of linhas || []) {
    // custo zerado = cadastro ainda incompleto: não trava o zero (continua ao vivo)
    if (!l?.id || !(Number(l.custo) > 0)) continue;
    const c = congeladoDaLinha(l, em);
    if (!c) continue;
    const marca = `${l.id}|${c.itemId}|${c.q}`;
    if (!forcar && tentadas.has(marca)) continue;
    tentadas.add(marca);
    dados.push({ id: l.id, c });
  }
  let n = 0;
  for (let i = 0; i < dados.length; i += 400) {
    const r = await supabase.rpc("congelar_pedidos", { dados: dados.slice(i, i + 400) });
    if (r.error) {
      // função/coluna ainda não existe (v77 não rodado): segue tudo ao vivo
      if (/congelar_pedidos|congelado|function|schema cache/i.test(r.error.message || "")) semFuncao = true;
      return { ok: false, n, semSql: semFuncao, erro: r.error.message };
    }
    n += Number(r.data) || 0;
  }
  if (n) recarregarPedidos();
  return { ok: true, n };
}

// "Recalcular este período com o custo de hoje" (Resultado → Do faturamento ao lucro).
// O useVendasReais registra a função que sabe enriquecer ao vivo.
let recalcular = null;
export const registrarRecalculo = (fn) => {
  recalcular = fn;
};
export async function recalcularPeriodo(de, ate) {
  if (!recalcular) return { ok: false, n: 0 };
  return recalcular(de, ate);
}
export const congeladoDisponivel = () => !semFuncao;
