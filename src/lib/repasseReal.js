// Repasse REAL por pedido da Shopee (08/12/2026, aprovado pelo Gustavo): o que caiu no
// Meu Saldo pelo Extrato importado em Atualizar dados (tabela extrato_carteira, v67).
// PURA. A renda do pedido já vem sem a comissão + taxa do afiliado — por isso, com o
// repasse real, a despesa do relatório de afiliados não é descontada de novo.
// Taxa real da Shopee = pago − repasse − afiliado.

const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const r2 = (v) => Math.round(num(v) * 100) / 100;

/** Map nº do pedido → soma das transações dele (não saque) no extrato da Shopee. */
export function repassesDoExtrato(registros) {
  const m = new Map();
  for (const t of registros || []) {
    if (t?.plataforma && t.plataforma !== "shopee") continue;
    const k = t?.pedido ? String(t.pedido).trim() : "";
    if (!k) continue;
    if (/saque|retirad|transfer/i.test(`${t.tipo || ""} ${t.descricao || ""}`)) continue;
    m.set(k, r2((m.get(k) || 0) + num(t.valor)));
  }
  return m;
}

/**
 * Conferência estimado × real (linhas do enriquecer, período opcional): pedidos com
 * repasse real, soma do estimado (antes do afiliado), do real e do afiliado, e a taxa
 * real da Shopee em % do pago.
 */
export function conferenciaRepasse(linhas, { de = "0000-00-00", ate = "9999-12-31" } = {}) {
  const ped = new Map();
  for (const l of linhas || []) {
    if (!l?.repasseReal) continue;
    const d = String(l.data || "").slice(0, 10);
    if (d < de || d > ate) continue;
    const k = String(l.ordem_compra || l.pedido);
    const x = ped.get(k) || { pedido: k, data: d, pago: 0, estimado: 0, real: 0, afiliado: 0 };
    x.pago += num(l.pago);
    x.estimado += num(l.recebeEst);
    x.real += num(l.recebe);
    x.afiliado += num(l.afiliado);
    ped.set(k, x);
  }
  const lista = [...ped.values()].map((x) => ({ ...x, pago: r2(x.pago), estimado: r2(x.estimado), real: r2(x.real), afiliado: r2(x.afiliado), dif: r2(x.real + x.afiliado - x.estimado) }));
  const s = (f) => r2(lista.reduce((a, x) => a + x[f], 0));
  const pago = s("pago");
  const taxaReal = r2(pago - s("real") - s("afiliado"));
  return { pedidos: lista.length, pago, estimado: s("estimado"), real: s("real"), afiliado: s("afiliado"), dif: s("dif"), taxaReal, taxaPct: pago > 0 ? Math.round((taxaReal / pago) * 1000) / 10 : null, lista: lista.sort((a, b) => Math.abs(b.dif) - Math.abs(a.dif)) };
}
