// Lucro por PEDIDO e cliente que volta (13/12/2026, aprovado pela prévia). PURA.
// Fonte: os pedidos importados (lucro = lucroDaLinha, a mesma do resultado).
import { lucroDaLinha } from "./resumoLoja.js";
const num = (v) => Number(v) || 0;

export const FAIXAS_PEDIDO = [
  { ate: 15, rot: "até R$ 15" },
  { ate: 30, rot: "R$ 15 – 30" },
  { ate: 50, rot: "R$ 30 – 50" },
  { ate: Infinity, rot: "acima de R$ 50" },
];

/**
 * Pedidos de `de` a `ate` (sem venda física), somando os itens de cada pedido.
 * O mínimo vale pro PEDIDO: o maior entre margem mínima × total e o lucro mínimo em R$
 * (a mesma regra do preço — lucroMinimoAceitavel), já que a taxa fixa é cobrada por pedido.
 * → { n, abaixo, faixas [{ rot, n, total, lucro, lucroMedio, abaixo, itensComuns [{nome, n}] }] }
 */
export function lucroPorPedido({ linhas = [], de, ate, cfg = {}, canalId = null }) {
  const m = new Map();
  for (const p of linhas) {
    if (!p.valido || p.origem === "fisico") continue;
    if (canalId && p.canal_id !== canalId) continue;
    const d = String(p.data).slice(0, 10);
    if (d < de || d > ate) continue;
    const x = m.get(p.pedido) || { total: 0, lucro: 0, itens: [] };
    x.total += num(p.pago);
    x.lucro += lucroDaLinha(p);
    x.itens.push(p.item ? (p.item.produtoId ? String(p.item.nome).split(" — ")[0] : p.item.nome) : p.sku || "item");
    m.set(p.pedido, x);
  }
  const minimo = (total) => Math.max(num(cfg.margemMin) * total, num(cfg.lucroMinimo));
  const faixas = FAIXAS_PEDIDO.map((f) => ({ ...f, n: 0, total: 0, lucro: 0, abaixo: 0, cont: new Map() }));
  let abaixo = 0;
  for (const x of m.values()) {
    const f = faixas.find((fx) => x.total <= fx.ate) || faixas[faixas.length - 1];
    f.n += 1;
    f.total += x.total;
    f.lucro += x.lucro;
    const ab = x.lucro < minimo(x.total);
    if (ab) {
      f.abaixo += 1;
      abaixo += 1;
      const chave = [...new Set(x.itens)].join(" + ");
      f.cont.set(chave, (f.cont.get(chave) || 0) + 1);
    }
  }
  return {
    n: m.size,
    abaixo,
    faixas: faixas.map(({ cont, ...f }) => ({ ...f, lucroMedio: f.n ? f.lucro / f.n : null, itensComuns: [...cont].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([nome, n]) => ({ nome, n })) })),
  };
}

/**
 * Cliente que volta pelo "ID contato" (id_contato) dos pedidos de `de` a `ate`.
 * A Olist às vezes cria um contato por pedido: com menos de MIN_REPETICAO clientes repetidos
 * o número pode estar baixo demais — `suspeito` avisa.
 * → { clientes, voltaram, taxa, lucroVolta (lucro médio no período de quem voltou), lucroUma (de quem comprou 1×),
 *     diasVolta (mediana entre a 1ª e a 2ª compra), porProduto [{ nome, clientes, voltaram, taxa, lucroDepois }] }
 */
export const MIN_REPETICAO = 3;
export function clientesQueVoltam({ linhas = [], de, ate }) {
  const porCli = new Map();
  for (const p of linhas) {
    if (!p.valido || p.origem === "fisico") continue;
    const cli = p.cliente;
    if (!cli) continue;
    const d = String(p.data).slice(0, 10);
    if (d < de || d > ate) continue;
    const c = porCli.get(cli) || { pedidos: new Map(), lucro: 0 };
    const ped = c.pedidos.get(p.pedido) || { data: d, itens: [], lucro: 0 };
    ped.itens.push(p.item ? (p.item.produtoId ? String(p.item.nome).split(" — ")[0] : p.item.nome) : p.sku || "item");
    ped.lucro += lucroDaLinha(p);
    c.pedidos.set(p.pedido, ped);
    c.lucro += lucroDaLinha(p);
    porCli.set(cli, c);
  }
  let voltaram = 0;
  let lucroVolta = 0;
  let lucroUma = 0;
  let nUma = 0;
  const gaps = [];
  const prod = new Map();
  for (const c of porCli.values()) {
    const peds = [...c.pedidos.values()].sort((a, b) => a.data.localeCompare(b.data));
    const volta = peds.length > 1;
    if (volta) {
      voltaram += 1;
      lucroVolta += c.lucro;
      gaps.push((new Date(`${peds[1].data}T12:00:00`) - new Date(`${peds[0].data}T12:00:00`)) / 864e5);
    } else {
      lucroUma += c.lucro;
      nUma += 1;
    }
    for (const nome of new Set(peds[0].itens)) {
      const g = prod.get(nome) || { nome, clientes: 0, voltaram: 0, lucroDepois: 0 };
      g.clientes += 1;
      if (volta) {
        g.voltaram += 1;
        g.lucroDepois += peds.slice(1).reduce((s, x) => s + x.lucro, 0);
      }
      prod.set(nome, g);
    }
  }
  gaps.sort((a, b) => a - b);
  const clientes = porCli.size;
  return {
    clientes,
    voltaram,
    taxa: clientes ? voltaram / clientes : null,
    lucroVolta: voltaram ? lucroVolta / voltaram : null,
    lucroUma: nUma ? lucroUma / nUma : null,
    diasVolta: gaps.length ? Math.round(gaps[Math.floor(gaps.length / 2)]) : null,
    suspeito: clientes >= 20 && voltaram < MIN_REPETICAO,
    porProduto: [...prod.values()].filter((g) => g.clientes >= 5).map((g) => ({ ...g, taxa: g.voltaram / g.clientes })).sort((a, b) => b.taxa - a.taxa || b.lucroDepois - a.lucroDepois).slice(0, 8),
  };
}
