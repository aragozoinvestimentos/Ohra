// Etiquetas com SKU + lista de separação (05/12/2026, aprovado pela prévia
// "etiquetas-sku" — conta ÚNICA, PURA).
//
// Entrada: o PDF de etiquetas que a Olist gera (A4 com até 4 etiquetas 10×15, uma
// em cada quarto da folha; ou uma por página) — o texto do PDF traz "Pedido: <nº do
// marketplace>". Os ITENS de cada pedido vêm do exportado de pedidos da Shopee
// (Minhas vendas → Exportar, "Order.toship…xlsx") ou, sem ele, dos pedidos da Olist
// já importados no app (ordem_compra). Nada é gravado: o exportado da Shopee tem
// nome, endereço, telefone e CPF do cliente — só são lidas as colunas do pedido e
// do produto, e nada fica guardado.
import { ligarSku } from "./pedidos.js";

const num = (v) => {
  const x = Number(String(v ?? "").replace(",", "."));
  return Number.isFinite(x) ? x : 0;
};
const norm = (s) => String(s ?? "").trim().toUpperCase();

export const A4 = { largura: 595.28, altura: 841.89 };
export const ETIQUETA_10X15 = { largura: 283.46, altura: 425.2 }; // 100 × 150 mm
export const MAX_LINHAS_FAIXA = 5; // até 5 itens aparecem todos; passou disso: os 5 primeiros + "+ N itens — ver lista"

// ---------- 1) Onde está cada etiqueta no PDF ----------
// paginas = [{ itens: [{ t, x, y (topo), w, h }], largura, altura }] (paginasDoPdf).
// → [{ pagina (0..), caixa: { x, y, w, h } (y do topo), pedido, rastreio }]
export function etiquetasDoPdf(paginas) {
  const out = [];
  (paginas || []).forEach((pg, n) => {
    const L = pg.largura || A4.largura;
    const H = pg.altura || A4.altura;
    const itens = pg.itens || [];
    const a4 = L > 500 && H > 750; // folha A4 (2 × 2) ou uma etiqueta por página
    const caixaDe = (x, y) => {
      if (!a4) return { x: 0, y: 0, w: L, h: H, q: 0 };
      const c = x < L / 2 ? 0 : 1;
      const r = y < H / 2 ? 0 : 1;
      return { x: c * (L / 2), y: r * (H / 2), w: L / 2, h: H / 2, q: r * 2 + c };
    };
    const quartos = new Map();
    const ancora = (it) => /^DESTINAT/i.test(it.t.trim()) || /^Pedido:?$/i.test(it.t.trim());
    for (const it of itens) {
      if (!ancora(it)) continue;
      const cx = caixaDe(it.x + 1, it.y + 1);
      if (!quartos.has(cx.q)) quartos.set(cx.q, { ...cx, pedido: null, rastreio: null });
    }
    for (const [, cx] of quartos) {
      const dentro = itens.filter((it) => it.x >= cx.x - 1 && it.x < cx.x + cx.w && it.y >= cx.y - 1 && it.y < cx.y + cx.h);
      // "Pedido:" seguido do número (mesma linha, à direita) — ou "Pedido: 2612…" num item só
      for (const it of dentro) {
        const m = it.t.match(/Pedido:?\s*([0-9A-Z]{8,})/i);
        if (m) {
          cx.pedido = m[1].toUpperCase();
          break;
        }
        if (/^Pedido:?$/i.test(it.t.trim())) {
          const viz = dentro
            .filter((o) => o !== it && Math.abs(o.y - it.y) < 4 && o.x > it.x && /^[0-9A-Z]{8,}$/i.test(o.t.trim()))
            .sort((a, b) => a.x - b.x)[0];
          if (viz) {
            cx.pedido = viz.t.trim().toUpperCase();
            break;
          }
        }
      }
      const r = dentro.find((it) => /^[A-Z]{2}\d{9,}[A-Z]{1,2}$/.test(it.t.trim()));
      if (r) cx.rastreio = r.t.trim();
      out.push({ pagina: n, caixa: { x: cx.x, y: cx.y, w: cx.w, h: cx.h }, q: cx.q, pedido: cx.pedido, rastreio: cx.rastreio });
    }
  });
  out.sort((a, b) => a.pagina - b.pagina || a.q - b.q);
  for (const e of out) delete e.q;
  return out;
}

// ---------- 2) Itens de cada pedido ----------
const COLS_SHOPEE = {
  pedido: ["ID do pedido"],
  status: ["Status do pedido"],
  skuPrincipal: ["Nº de referência do SKU principal"],
  produto: ["Nome do Produto"],
  sku: ["Número de referência SKU"],
  variacao: ["Nome da variação"],
  qtd: ["Quantidade"],
};

/** Planilha (linhas: string[][]) do exportado de pedidos da Shopee → Map pedido → [{ sku, skuPrincipal, nome, variacao, qtd }] ou { erro }. */
export function itensDoExportShopee(linhas) {
  const rows = (linhas || []).filter((l) => l && l.some((c) => String(c ?? "").trim()));
  const iCab = rows.findIndex((l) => l.some((c) => String(c).trim() === "ID do pedido"));
  if (iCab < 0) return { erro: "Este arquivo não parece o exportado de pedidos da Shopee (falta a coluna “ID do pedido”)." };
  const cab = rows[iCab].map((c) => String(c ?? "").trim());
  const col = {};
  for (const [k, nomes] of Object.entries(COLS_SHOPEE)) col[k] = cab.findIndex((c) => nomes.includes(c));
  if (col.sku < 0 && col.skuPrincipal < 0) return { erro: "Falta a coluna do SKU (“Número de referência SKU”)." };
  const v = (l, k) => (col[k] >= 0 ? String(l[col[k]] ?? "").trim() : "");
  const mapa = new Map();
  for (const l of rows.slice(iCab + 1)) {
    const pedido = norm(v(l, "pedido"));
    if (!pedido) continue;
    if (/cancel/i.test(v(l, "status"))) continue;
    if (!mapa.has(pedido)) mapa.set(pedido, []);
    mapa.get(pedido).push({ sku: norm(v(l, "sku")) || norm(v(l, "skuPrincipal")), skuPrincipal: norm(v(l, "skuPrincipal")), nome: v(l, "produto"), variacao: v(l, "variacao"), qtd: num(v(l, "qtd")) || 1 });
  }
  return { mapa, pedidos: mapa.size };
}

/** Pedidos importados no app (linhas cruas de pedidos_itens) → Map nº do marketplace → itens. */
export function itensDosPedidosDoApp(pedidos) {
  const mapa = new Map();
  for (const p of pedidos || []) {
    const k = norm(p.ordem_compra);
    if (!k || p.origem === "fisico") continue;
    if (/cancel/i.test(String(p.situacao || ""))) continue;
    if (!mapa.has(k)) mapa.set(k, []);
    mapa.get(k).push({ sku: norm(p.sku), skuPrincipal: "", nome: p.descricao || "", variacao: "", qtd: num(p.quantidade) || 1 });
  }
  return mapa;
}

// Variação da Shopee: "Branco e Preto,1 Unidade" → "Branco e Preto" (a quantidade já vem nas peças).
const corDaVariacao = (v) =>
  String(v || "")
    .split(",")
    .map((x) => x.trim())
    .filter((x) => x && !/^\d+\s*(un|unidade|unidades|pe[çc]as?|kit)/i.test(x) && !/^kit\s*\d+/i.test(x))
    .join(" · ");

/** Itens brutos de um pedido → linhas da faixa: { qtd, sku, nome, pecas, ligado }. */
export function linhasDoPedido(brutos, itensCatalogo) {
  const porSku = new Map();
  for (const b of brutos || []) {
    const it = ligarSku(b.sku, itensCatalogo) || (b.skuPrincipal ? ligarSku(b.skuPrincipal, itensCatalogo) : null);
    const cor = corDaVariacao(b.variacao);
    const nome = it ? [it.nome, cor && !norm(it.nome).includes(norm(cor)) ? cor : ""].filter(Boolean).join(" · ") : [b.nome, cor].filter(Boolean).join(" · ") || "(produto não cadastrado)";
    const pecasUn = it ? Math.max(1, num(it.pecas) || 1) : 1;
    const k = `${b.sku}|${nome}`;
    const ant = porSku.get(k);
    if (ant) {
      ant.qtd += b.qtd;
      ant.pecas += b.qtd * pecasUn;
    } else porSku.set(k, { qtd: b.qtd, sku: b.sku || "sem SKU", nome, pecas: b.qtd * pecasUn, ligado: !!it });
  }
  return [...porSku.values()];
}

/**
 * Junta etiquetas e itens. fontes = [Map pedido → itens] na ordem de preferência.
 * → { etiquetas: [{ ...e, linhas, pecas, achado }], semPedido, naoAchados, total }
 */
export function montarEtiquetas(etiquetas, fontes, itensCatalogo) {
  const out = (etiquetas || []).map((e) => {
    const brutos = e.pedido ? fontes.map((m) => m?.get(e.pedido)).find((x) => x?.length) : null;
    const linhas = brutos ? linhasDoPedido(brutos, itensCatalogo) : [];
    return { ...e, linhas, pecas: linhas.reduce((s, l) => s + l.pecas, 0), achado: !!brutos };
  });
  return {
    etiquetas: out,
    total: out.length,
    semPedido: out.filter((e) => !e.pedido).length,
    naoAchados: out.filter((e) => e.pedido && !e.achado).map((e) => e.pedido),
    semCadastro: [...new Set(out.flatMap((e) => e.linhas.filter((l) => !l.ligado).map((l) => l.sku)))],
  };
}

/** Lista A4 de separação: total por SKU (ordem alfabética de SKU). */
export function listaSeparacao(montadas) {
  const m = new Map();
  for (const e of montadas || []) {
    for (const l of e.linhas) {
      const k = `${l.sku}|${l.nome}`;
      const a = m.get(k) || { sku: l.sku, nome: l.nome, qtd: 0, pecas: 0, pedidos: 0 };
      a.qtd += l.qtd;
      a.pecas += l.pecas;
      a.pedidos += 1;
      m.set(k, a);
    }
  }
  const linhas = [...m.values()].sort((a, b) => a.sku.localeCompare(b.sku, "pt-BR"));
  return { linhas, pecas: linhas.reduce((s, l) => s + l.pecas, 0), pedidos: (montadas || []).filter((e) => e.linhas.length).length };
}

/** Texto das linhas da faixa (até MAX_LINHAS_FAIXA; o resto vira "+ N itens — ver lista"). */
export function linhasDaFaixa(e, max = MAX_LINHAS_FAIXA) {
  const ls = e.linhas || [];
  const mostra = ls.slice(0, max);
  const resto = ls.length - mostra.length;
  return {
    titulo: e.pedido ? `Pedido ${e.pedido}` : "Pedido",
    pecas: e.achado ? `${e.pecas} ${e.pecas === 1 ? "peça" : "peças"}` : "",
    linhas: mostra.map((l) => ({ sku: `${l.qtd}× ${l.sku}`, pc: l.pecas !== l.qtd || l.pecas > 1 ? `= ${l.pecas} pç` : "", nome: l.nome })),
    resto: resto > 0 ? `+ ${resto} ${resto === 1 ? "item" : "itens"} — ver lista` : "",
    // a etiqueta vai pro cliente: nada de "não encontrado" — só um lembrete neutro pra você
    aviso: !e.pedido || !e.achado ? "Verificar itens" : "",
  };
}

// ---------- Expedição: guardar 7 dias (schema v76) ----------
// O banco guarda só o que não é do cliente (pedido, rastreio, itens). A linha sai quando o
// pedido vira Enviado/Entregue nos pedidos importados ou depois de DIAS_GUARDA dias.
export const DIAS_GUARDA = 7;

const somarDias = (iso, n) => {
  const d = new Date(`${iso}T12:00:00`);
  d.setDate(d.getDate() + n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

/** Pedidos (nº do marketplace) que já saíram, pelos pedidos importados. */
export function pedidosQueSairam(pedidos, ehSaiu) {
  const s = new Set();
  for (const p of pedidos || []) if (p.ordem_compra && ehSaiu(p.situacao)) s.add(norm(p.ordem_compra));
  return s;
}

/** Linhas guardadas que devem sair: pedido enviado ou guardada há mais de DIAS_GUARDA dias. → [{ id, pedido, motivo }] */
export function etiquetasParaApagar(guardadas, sairam, hoje, dataDe = (t) => String(t || "").slice(0, 10)) {
  const limite = somarDias(hoje, -DIAS_GUARDA);
  const out = [];
  for (const g of guardadas || []) {
    if (sairam?.has(norm(g.pedido))) out.push({ id: g.id, pedido: g.pedido, motivo: "enviado" });
    else if (dataDe(g.criado_em) < limite) out.push({ id: g.id, pedido: g.pedido, motivo: "7 dias" });
  }
  return out;
}

/** De onde vieram os itens de cada etiqueta: "shopee" (bate com o exportado) | "app" | null. */
export function conferidoDe(e, mapaShopee, mapaApp) {
  if (!e.pedido) return null;
  if (mapaShopee?.get(e.pedido)?.length) return "shopee";
  if (mapaApp?.get(e.pedido)?.length) return "app";
  return null;
}

/** Linha guardada → etiqueta montada (pra reimprimir). */
export function etiquetaDaGuardada(g) {
  const linhas = Array.isArray(g.itens) ? g.itens : [];
  return { pedido: g.pedido, rastreio: g.rastreio, linhas, pecas: num(g.pecas) || linhas.reduce((s, l) => s + num(l.pecas), 0), achado: linhas.length > 0 };
}
