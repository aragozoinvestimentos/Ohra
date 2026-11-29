// Cupom de recuperação de carrinho (29/11/2026, pedido do Gustavo: transmissão da
// Shopee "7% pros 10 primeiros, até 01/12" — quantos usaram e se valeu a pena).
// Conta ÚNICA, PURA. Guardado em preferencias_loja `analise:cupons-recuperacao`
// = { lista: [{ id, canalId, pct (fração), de, ate, qtd, shopeeUsos, em }] }.
//
// O arquivo da Olist NÃO diz qual cupom foi usado — só o desconto do pedido. Então:
// pedido válido do canal, dentro da validade, com desconto do pedido ≈ pct da base
// (± TOLERANCIA) = "usou o cupom". Estimativa; o número da Shopee (Marketing →
// Cupons) vale por cima quando digitado.
import { descontoItem, valorBruto } from "./pedidos.js";
import { lucroDaLinha } from "./resumoLoja.js";

export const CHAVE_CUPONS_REC = "analise:cupons-recuperacao";
export const TOLERANCIA = 0.006; // ±0,6 ponto (arredondamento dos centavos)
export const DIAS_ANTES = 7; // comparação: os 7 dias antes do cupom

const num = (v) => Number(v) || 0;
const r2 = (v) => Math.round(v * 100) / 100;
export const somarDias = (iso, n) => {
  const d = new Date(`${iso}T12:00:00`);
  d.setDate(d.getDate() + n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const diasEntre = (a, b) => Math.round((new Date(`${b}T12:00:00`) - new Date(`${a}T12:00:00`)) / 864e5);

/** Pedidos (agrupados) do canal entre de e ate: total pago, base do cupom, desconto do pedido, lucro. */
export function pedidosDoCanal(linhas, canalId, de, ate) {
  const m = new Map();
  for (const l of linhas || []) {
    if (!l?.valido || l.origem === "fisico" || l.canal_id !== canalId) continue;
    const d = String(l.data).slice(0, 10);
    if (d < de || d > ate) continue;
    const x = m.get(l.pedido) || { pedido: l.pedido, ordem: l.ordem_compra || null, data: d, total: 0, base: 0, desconto: 0, lucro: 0 };
    x.total += num(l.pago);
    x.base += Math.max(0, valorBruto(l) - descontoItem(l));
    x.desconto += num(l.desconto_pedido);
    x.lucro += lucroDaLinha(l);
    m.set(l.pedido, x);
  }
  return [...m.values()].map((x) => ({ ...x, total: r2(x.total), base: r2(x.base), desconto: r2(x.desconto), lucro: r2(x.lucro), pct: x.base > 0 ? x.desconto / x.base : 0 }));
}

/** O cupom se confunde com um cupom ativo da loja (mesmo % ± 1 ponto)? → a faixa ou null. */
export function cupomAmbiguo(pct, faixasAtivas = []) {
  return (faixasAtivas || []).find((f) => f?.tipo !== "valor" && Math.abs(num(f.valor) / (num(f.valor) > 1 ? 100 : 1) - pct) < 0.01) || null;
}

/**
 * Resultado do cupom. linhas = pedidos enriquecidos; ultimoDia = último dia com pedidos
 * importados do canal (cobertura). → { usos, pedidos[], faturado, desconto, lucro,
 * durante {dias, pedidos, porDia, faturado}, antes {...}, estado, cobreAte, ambiguo, usosShopee }
 */
export function resultadoCupom({ linhas, cupom, hoje, ultimoDia = null, faixasAtivas = [] }) {
  const pct = num(cupom?.pct);
  if (!cupom?.canalId || !(pct > 0) || !cupom.de) return null;
  const fim = cupom.ate || cupom.de;
  const cobre = ultimoDia && ultimoDia >= cupom.de ? (ultimoDia < fim ? ultimoDia : fim) : null;
  const todos = cobre ? pedidosDoCanal(linhas, cupom.canalId, cupom.de, cobre) : [];
  const usaram = todos.filter((p) => p.base > 0 && Math.abs(p.pct - pct) <= TOLERANCIA).sort((a, b) => a.data.localeCompare(b.data));
  const soma = (ps, k) => r2(ps.reduce((t, p) => t + p[k], 0));
  const diasDur = cobre ? diasEntre(cupom.de, cobre) + 1 : 0;
  const antesAte = somarDias(cupom.de, -1);
  const antes = pedidosDoCanal(linhas, cupom.canalId, somarDias(cupom.de, -DIAS_ANTES), antesAte);
  const estado = hoje <= fim ? "andamento" : cobre && cobre >= fim ? "encerrado" : "aguardando-pedidos";
  const qtd = num(cupom.qtd) || null;
  return {
    usos: usaram.length,
    usosShopee: cupom.shopeeUsos != null && cupom.shopeeUsos !== "" ? num(cupom.shopeeUsos) : null,
    qtd,
    esgotou: qtd ? usaram.length >= qtd : false,
    pedidos: usaram,
    faturado: soma(usaram, "total"),
    desconto: soma(usaram, "desconto"),
    lucro: soma(usaram, "lucro"),
    durante: { dias: diasDur, pedidos: todos.length, faturado: soma(todos, "total"), porDia: diasDur ? todos.length / diasDur : null },
    antes: { dias: DIAS_ANTES, pedidos: antes.length, faturado: soma(antes, "total"), porDia: antes.length / DIAS_ANTES },
    estado,
    cobreAte: cobre,
    ambiguo: cupomAmbiguo(pct, faixasAtivas),
  };
}

/** Novo cupom com o mínimo de campos: % e até quando (começa hoje). */
export function novoCupom({ canalId, pct, ate, qtd, hoje }) {
  return { id: `c${Date.now().toString(36)}`, canalId, pct: num(pct) > 1 ? num(pct) / 100 : num(pct), de: hoje, ate: ate || hoje, qtd: num(qtd) || null, shopeeUsos: null, em: hoje };
}
