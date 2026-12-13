import { cascataDoPeriodo } from "./resumoLoja.js";

// Fechamento do ano (13/12/2026, aprovado pela prévia "Prévia das novidades"): a MESMA
// conta do "Do faturamento ao lucro" (cascataDoPeriodo), mês a mês e no ano todo.
// PURA: recebe os pedidos (já com o custo congelado), o Ads e o Caixa.
const num = (v) => Number(v) || 0;
const MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const fimDoMes = (mes) => {
  const [a, m] = mes.split("-").map(Number);
  return `${mes}-${String(new Date(a, m, 0).getDate()).padStart(2, "0")}`;
};
export const rotuloMesCurto = (mes) => MESES[Number(mes.slice(5, 7)) - 1];

/**
 * { ano, de, ate, aberto, total (cascata do ano), meses [{ mes, rotulo, parcial, faturado, sobrou, lucroBruto, ads }],
 *   melhor (mês fechado de maior faturado), top [{ nome, unidades, faturado, lucro }], epoca (fração do lucro bruto
 *   que veio de produto "só na época"), base2027 (média dos 3 últimos meses fechados), meta (sugestão do ano seguinte) }
 * `epocaDe(linha)` = true se o item da venda é de época (produto ou peça do kit).
 */
export function fechamentoDoAno({ pedidos = [], linhasAds, lancamentos = [], ano, hoje, epocaDe = () => false }) {
  const de = `${ano}-01-01`;
  const fimAno = `${ano}-12-31`;
  const ate = fimAno < hoje ? fimAno : hoje;
  const valid = pedidos.filter((p) => p.valido && String(p.data).slice(0, 10) >= de && String(p.data).slice(0, 10) <= ate);
  const primeiro = valid.reduce((m, p) => (!m || String(p.data) < m ? String(p.data).slice(0, 10) : m), null);
  const total = cascataDoPeriodo({ pedidos, linhasAds, lancamentos, de, ate }).total;
  const meses = [];
  if (primeiro) {
    for (let m = primeiro.slice(0, 7); m <= ate.slice(0, 7); ) {
      const fim = fimDoMes(m);
      const c = cascataDoPeriodo({ pedidos, linhasAds, lancamentos, de: `${m}-01`, ate: fim < ate ? fim : ate }).total;
      const parcial = fim > hoje;
      const linha = { mes: m, rotulo: rotuloMesCurto(m), parcial, faturado: num(c.pago), sobrou: num(c.liquido), lucroBruto: num(c.lucroBruto), ads: num(c.ads) };
      // Mês em aberto: projeção pelo ritmo até hoje (a mesma ideia do projecaoMes) — o que
      // varia com as vendas (faturado, lucro bruto, Ads) escala pros dias do mês; as contas
      // fixas já são as do mês inteiro, então só saem uma vez.
      if (parcial && m === hoje.slice(0, 7)) {
        const dia = Number(hoje.slice(8, 10));
        const [ay, am] = m.split("-").map(Number);
        const diasMes = new Date(ay, am, 0).getDate();
        if (dia > 0) {
          const f = diasMes / dia;
          linha.projFaturado = Math.round(num(c.pago) * f * 100) / 100;
          linha.projSobrou = Math.round((num(c.depoisAds) * f - num(c.fixas)) * 100) / 100;
          linha.dia = dia;
          linha.diasMes = diasMes;
        }
      }
      meses.push(linha);
      const [a, mm] = m.split("-").map(Number);
      m = mm === 12 ? `${a + 1}-01` : `${a}-${String(mm + 1).padStart(2, "0")}`;
    }
  }
  const fechados = meses.filter((m) => !m.parcial);
  const melhor = fechados.reduce((b, m) => (!b || m.faturado > b.faturado ? m : b), null);
  // os que mais deram lucro (produto pai; kit é ele mesmo)
  const prod = new Map();
  let lucroEpoca = 0;
  let lucroTotal = 0;
  for (const p of valid) {
    const it = p.item;
    const k = it?.produtoId ? `p:${it.produtoId}` : it?.id || `sku:${p.sku}`;
    const nome = it ? (it.produtoId ? String(it.nome).split(" — ")[0] : it.nome) : p.sku || "item";
    const g = prod.get(k) || { nome, unidades: 0, faturado: 0, lucro: 0 };
    g.unidades += num(p.q);
    g.faturado += num(p.pago);
    g.lucro += num(p.lucro);
    prod.set(k, g);
    lucroTotal += num(p.lucro);
    if (epocaDe(p)) lucroEpoca += num(p.lucro);
  }
  const top = [...prod.values()].sort((a, b) => b.lucro - a.lucro).slice(0, 5);
  const ult3 = fechados.slice(-3);
  const base = ult3.length ? ult3.reduce((s, m) => s + m.faturado, 0) / ult3.length : null;
  return {
    ano,
    de,
    ate,
    aberto: ate < fimAno,
    total,
    meses,
    melhor,
    top,
    epoca: lucroTotal > 0 ? lucroEpoca / lucroTotal : null,
    base,
    meta: base ? Math.round((base * 12) / 1000) * 1000 : null,
  };
}
