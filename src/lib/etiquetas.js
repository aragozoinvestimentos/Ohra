// Etiquetas com SKU + lista de separação (05/12/2026, aprovado pela prévia
// "etiquetas-sku" — conta ÚNICA, PURA).
//
// Entrada: o PDF de etiquetas que a Olist gera (A4 com até 4 etiquetas 10×15, uma
// em cada quarto da folha; ou uma por página) — o texto do PDF traz "Pedido: <nº do
// marketplace>". Os ITENS de cada pedido vêm do exportado de pedidos da Shopee
// (Meus Pedidos → A Enviar → Exportar, "Order.toship…xlsx") ou, sem ele, dos pedidos da Olist
// já importados no app (ordem_compra). Nada é gravado: o exportado da Shopee tem
// nome, endereço, telefone e CPF do cliente — só são lidas as colunas do pedido e
// do produto, e nada fica guardado.
import { ligarSku } from "./pedidos.js";
import { respondidoEm, vinculoDe, vinculoFirme } from "./skuAprendido.js";
import { corPeloSku } from "./estoqueCor.js";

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
      const r = dentro.find((it) => /^[A-Z]{2}\d{9,}[A-Z]{0,2}$/.test(it.t.trim()));
      if (r) cx.rastreio = r.t.trim();
      // Trava do recorte: cada pedaço tem que ter UM "Pedido:" e UM "DESTINATÁRIO" — senão o
      // layout da folha mudou e o recorte pode pegar pedaço de outra etiqueta.
      const nPed = dentro.filter((it) => /^Pedido:?/i.test(it.t.trim())).length;
      const nDest = dentro.filter((it) => /^DESTINAT/i.test(it.t.trim())).length;
      const problema = nPed > 1 || nDest > 1 ? "mais de uma etiqueta no mesmo recorte" : nPed === 0 || nDest === 0 ? "etiqueta incompleta no recorte" : null;
      out.push({ pagina: n, caixa: { x: cx.x, y: cx.y, w: cx.w, h: cx.h }, q: cx.q, pedido: cx.pedido, rastreio: cx.rastreio, problema });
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
  rastreio: ["Número de rastreamento"],
  prazo: ["Data prevista de envio"],
};

/**
 * Planilha (linhas: string[][]) do exportado de pedidos da Shopee →
 * { mapa: Map pedido → [{ sku, skuPrincipal, nome, variacao, qtd }], info: Map pedido → { rastreio, prazo, status }, pedidos } ou { erro }.
 * Nome, endereço, telefone e CPF do cliente nunca são lidos.
 */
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
  const info = new Map();
  for (const l of rows.slice(iCab + 1)) {
    const pedido = norm(v(l, "pedido"));
    if (!pedido) continue;
    if (/cancel/i.test(v(l, "status"))) continue;
    if (!info.has(pedido)) {
      const pz = v(l, "prazo").match(/(\d{4})-(\d{2})-(\d{2})|(\d{2})\/(\d{2})\/(\d{4})/);
      const prazo = pz ? (pz[1] ? `${pz[1]}-${pz[2]}-${pz[3]}` : `${pz[6]}-${pz[5]}-${pz[4]}`) : null;
      info.set(pedido, { rastreio: norm(v(l, "rastreio")) || null, prazo, status: v(l, "status") });
    }
    if (!mapa.has(pedido)) mapa.set(pedido, []);
    mapa.get(pedido).push({ sku: norm(v(l, "sku")) || norm(v(l, "skuPrincipal")), skuPrincipal: norm(v(l, "skuPrincipal")), nome: v(l, "produto"), variacao: v(l, "variacao"), qtd: num(v(l, "qtd")) || 1 });
  }
  return { mapa, info, pedidos: mapa.size };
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
// vinculos = memória do SKU aprendido (skuAprendido.js): vale antes da regra do começo do SKU.
// curtos = { itemId: texto } — o texto curto que você escreveu pra etiqueta (05/12/2026).
// pedido = nº do pedido: a confirmação conta uma vez por pedido e a linha mostra "✓ confirmado".
// coresDe(item) = cores da Ficha do anúncio do item [{nome, sufixo}] (13/12/2026): a cor também
// sai do SKU vendido — quando a variação da Shopee e o SKU dizem cores diferentes, a etiqueta
// pede conferência. O texto curto é guardado por PRODUTO + COR (nunca vale pra outra cor).
const corLimpa = (c) =>
  String(c || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
const mesmaCor = (a, b) => {
  const x = corLimpa(a);
  const y = corLimpa(b);
  return !!x && !!y && (x === y || x.includes(y) || y.includes(x));
};
/** Chave do texto curto: produto + cor (sem cor = só o produto). */
export const chaveCurto = (itemId, cor) => (cor ? `${itemId}|${corLimpa(cor)}` : String(itemId || ""));

export function linhasDoPedido(brutos, itensCatalogo, vinculos = null, { pedido = null, curtos = null, coresDe = null } = {}) {
  const porSku = new Map();
  for (const b of brutos || []) {
    const v = b.sku ? vinculoDe(vinculos, b.sku) : null;
    const itV = v ? (itensCatalogo || []).find((i) => i.id === v.itemId) || null : null;
    const it = itV || ligarSku(b.sku, itensCatalogo) || (b.skuPrincipal ? ligarSku(b.skuPrincipal, itensCatalogo) : null);
    // ligou só pelo começo do SKU (CH-OC-XYZ → CH-OC): a faixa mostra o SKU exato, a tela pede conferência
    const exato = !!it && norm(it.sku) === norm(b.sku);
    // perguntar "é este produto?" até a resposta ser confirmada CONFIRMAR_VEZES vezes
    const confirmado = !!itV && respondidoEm(v, pedido);
    const perguntar = !!b.sku && !exato && (!(itV && vinculoFirme(v)) || confirmado);
    const corVar = corDaVariacao(b.variacao);
    const coresIt = it && coresDe ? coresDe(it) || [] : [];
    const corSku = coresIt.length ? corPeloSku(b.sku, coresIt, it?.sku) : null;
    // as duas fontes discordam (ex.: variação "Vermelho" e SKU terminando em -VD) = conferir
    const corConflito = !!(corVar && corSku && !mesmaCor(corVar, corSku));
    const cor = corVar || corSku || "";
    const nome = it ? [it.nome, cor && !norm(it.nome).includes(norm(cor)) ? cor : ""].filter(Boolean).join(" · ") : [b.nome, cor].filter(Boolean).join(" · ") || "(produto não cadastrado)";
    const pecasUn = it ? Math.max(1, num(it.pecas) || 1) : 1;
    const k = `${b.sku}|${nome}`;
    const ant = porSku.get(k);
    if (ant) {
      ant.qtd += b.qtd;
      ant.pecas += b.qtd * pecasUn;
    } else
      porSku.set(k, {
        qtd: b.qtd,
        sku: b.sku || "sem SKU",
        nome,
        pecas: b.qtd * pecasUn,
        ligado: !!it,
        exato,
        aprendido: !!itV,
        vezes: itV ? Number(v.vezes) || 0 : 0,
        perguntar,
        confirmado,
        // texto curto só da MESMA cor; com cor, o antigo guardado só pelo produto não vale
        curto: it && curtos?.[chaveCurto(it.id, cor)] && !corConflito ? String(curtos[chaveCurto(it.id, cor)]) : "",
        chaveCurto: it ? chaveCurto(it.id, cor) : null,
        corConflito,
        corSku: corSku || "",
        itemId: it?.id || null,
        nomePlataforma: [b.nome, cor].filter(Boolean).join(" · "),
        descricao: b.nome || "",
        variacao: cor || "",
      });
  }
  return [...porSku.values()];
}

// SKU + quantidade de um pedido, pra comparar as duas fontes (Shopee × Olist).
const assinaturaItens = (brutos) => {
  const m = new Map();
  for (const b of brutos || []) m.set(b.sku, (m.get(b.sku) || 0) + b.qtd);
  return [...m.entries()].map(([k, q]) => `${k}=${q}`).sort().join(";");
};

/**
 * Junta etiquetas e itens. fontes = [Map pedido → itens] na ordem de preferência
 * (Shopee › pedidos importados). info = Map pedido → { rastreio, prazo } do exportado da Shopee.
 * Cada etiqueta ganha: linhas, pecas, achado, prazo, rastreioConfere (true/false/null),
 * divergente (Shopee e Olist com itens diferentes), repetida, verificar (motivos).
 * Saída em ordem de data limite (a que vence primeiro em cima; sem data no fim).
 * → { etiquetas, total, semPedido, naoAchados, semCadastro, pelaRegra, bloqueios, repetidos }
 */
export function montarEtiquetas(etiquetas, fontes, itensCatalogo, { info = null, vinculos = null, curtos = null, coresDe = null } = {}) {
  const vistos = new Map();
  for (const e of etiquetas || []) if (e.pedido) vistos.set(e.pedido, (vistos.get(e.pedido) || 0) + 1);
  const comItens = (fontes || []).filter(Boolean);
  const out = (etiquetas || []).map((e, ordem) => {
    const achados = e.pedido ? comItens.map((m) => m.get(e.pedido)).filter((x) => x?.length) : [];
    const brutos = achados[0] || null;
    const linhas = brutos ? linhasDoPedido(brutos, itensCatalogo, vinculos, { pedido: e.pedido, curtos, coresDe }) : [];
    const conflitoCor = linhas.filter((l) => l.corConflito);
    const inf = e.pedido ? info?.get(e.pedido) : null;
    const rastreioConfere = inf?.rastreio && e.rastreio ? inf.rastreio === norm(e.rastreio) : null;
    const divergente = achados.length >= 2 && assinaturaItens(achados[0]) !== assinaturaItens(achados[1]);
    const repetida = !!e.pedido && vistos.get(e.pedido) > 1;
    const verificar = [
      !e.pedido && "não li o nº do pedido",
      e.pedido && !brutos && "itens não encontrados",
      divergente && "Shopee e Olist com itens diferentes",
      ...conflitoCor.map((l) => `cor diferente: a variação diz ${l.variacao}, o SKU ${l.sku} diz ${l.corSku}`),
      e.problema,
    ].filter(Boolean);
    return { ...e, ordem, linhas, pecas: linhas.reduce((s, l) => s + l.pecas, 0), achado: !!brutos, prazo: inf?.prazo || null, rastreioConfere, divergente, corErrada: conflitoCor.length > 0, repetida, verificar };
  });
  out.sort((a, b) => (a.prazo || "9999") .localeCompare(b.prazo || "9999") || a.ordem - b.ordem);
  return {
    etiquetas: out,
    total: out.length,
    semPedido: out.filter((e) => !e.pedido).length,
    naoAchados: out.filter((e) => e.pedido && !e.achado).map((e) => e.pedido),
    semCadastro: [...new Set(out.flatMap((e) => e.linhas.filter((l) => !l.ligado).map((l) => l.sku)))],
    pelaRegra: [...new Set(out.flatMap((e) => e.linhas.filter((l) => l.ligado && !l.exato).map((l) => l.sku)))],
    // SKUs pra você confirmar o produto (um por SKU): sugestão do app, vezes já confirmadas
    aConferir: aConferirDe(out),
    divergentes: out.filter((e) => e.divergente).map((e) => e.pedido),
    // cor da variação ≠ cor do SKU (13/12/2026): a etiqueta sai com "Verificar itens"
    coresDivergentes: out.flatMap((e) => e.linhas.filter((l) => l.corConflito).map((l) => ({ pedido: e.pedido, sku: l.sku, variacao: l.variacao, corSku: l.corSku, nome: l.nome }))),
    // bloqueios: rastreio que não bate ou recorte errado — não gera sem você confirmar
    bloqueios: out.filter((e) => e.rastreioConfere === false || e.problema),
    repetidos: [...vistos].filter(([, n]) => n > 1).map(([p]) => p),
  };
}

// SKUs que pedem "é este produto?" (um por SKU, com os pedidos em que aparecem).
function aConferirDe(montadas) {
  const m = new Map();
  for (const e of montadas)
    for (const l of e.linhas) {
      if (!l.perguntar) continue;
      const k = norm(l.sku);
      if (!m.has(k)) m.set(k, { sku: l.sku, itemId: l.itemId, nome: l.ligado ? l.nome : null, nomePlataforma: l.nomePlataforma, descricao: l.descricao, variacao: l.variacao, aprendido: l.aprendido, vezes: l.vezes, pedidos: [], confirmadoEm: null });
      const x = m.get(k);
      if (e.pedido && !x.pedidos.includes(e.pedido)) x.pedidos.push(e.pedido);
      if (l.confirmado && !x.confirmadoEm) x.confirmadoEm = e.pedido;
    }
  return [...m.values()];
}

// ---------- Conferência com a Olist (a base) e a Shopee ----------
// Situação da Olist: Preparando envio (nota pendente) → Faturado (falta imprimir a etiqueta)
// → Pronto para envio (etiqueta impressa) → Enviado.
export function etapaOlist(situacao) {
  const s = String(situacao || "").toLowerCase();
  if (/cancel/.test(s)) return "cancelado";
  if (/enviado|entregue/.test(s) && !/n[ãa]o enviado/.test(s)) return "enviado";
  if (/pronto para envio/.test(s)) return "pronto";
  if (/faturad/.test(s)) return "faturado";
  if (/preparando/.test(s)) return "preparando";
  return "outro";
}

/** Situação de cada pedido nos pedidos importados → Map nº do marketplace → { etapa, situacao, plataforma }. */
export function situacoesDoApp(pedidos) {
  const m = new Map();
  for (const p of pedidos || []) {
    const k = norm(p.ordem_compra);
    if (!k || p.origem === "fisico") continue;
    if (!m.has(k)) m.set(k, { etapa: etapaOlist(p.situacao), situacao: p.situacao || "", plataforma: p.plataforma || null, data: p.data || null });
  }
  return m;
}

/** Pedido faturado/preparando há esse tanto de dias = "parado" (pode ter ficado pra trás). */
export const DIAS_PARADO = 2;

/**
 * O que a Olist diz que ainda falta sair (sem precisar do PDF): faturados (falta a etiqueta) e
 * preparando envio (falta a nota), do mais antigo pro mais novo, com a contagem por plataforma
 * e os parados há ≥ DIAS_PARADO dias.
 */
export function pendentesOlist(situacoes, hoje) {
  const faturados = [];
  const preparando = [];
  const porPlataforma = {};
  for (const [pedido, x] of situacoes || []) {
    if (x.etapa !== "faturado" && x.etapa !== "preparando") continue;
    const dias = x.data && hoje ? Math.round((Date.parse(`${hoje}T12:00:00`) - Date.parse(`${x.data}T12:00:00`)) / 864e5) : null;
    const it = { pedido, plataforma: x.plataforma || "outra", data: x.data, dias, etapa: x.etapa };
    (x.etapa === "faturado" ? faturados : preparando).push(it);
    const c = (porPlataforma[it.plataforma] ||= { faturados: 0, preparando: 0 });
    c[x.etapa === "faturado" ? "faturados" : "preparando"]++;
  }
  const ord = (a, b) => (a.data || "").localeCompare(b.data || "") || a.pedido.localeCompare(b.pedido);
  faturados.sort(ord);
  preparando.sort(ord);
  const parados = [...faturados, ...preparando].filter((x) => x.dias != null && x.dias >= DIAS_PARADO).sort(ord);
  return { faturados, preparando, parados, porPlataforma };
}

/**
 * Cruza as etiquetas do PDF com a Olist (base) e com a Shopee (a enviar).
 * plataformas = Set das plataformas das etiquetas (padrão: as dos pedidos achados; a Olist
 * tem todos os marketplaces e o PDF pode ser de um só).
 * → { faturados, faltamEtiqueta, notaPendente, reimpressao, foraDaOlist, shopeeForaOlist, porPedido: Map pedido → etapa }
 */
/** Shopee "Em processamento" = a Shopee ainda segura a etiqueta (libera ~24h depois do pedido). 08/12/2026. */
export const aguardandoLiberacaoShopee = (status) => /processamento/i.test(String(status || ""));

/** Pedidos do exportado da Shopee que estão esperando a Shopee liberar a etiqueta. */
export function aguardandoShopee(shopeeInfo) {
  return shopeeInfo ? [...shopeeInfo].filter(([, x]) => aguardandoLiberacaoShopee(x?.status)).map(([p]) => p) : [];
}

export function conferenciaOlist(montadas, situacoes, { shopeeInfo = null } = {}) {
  const noPdf = new Set((montadas || []).map((e) => e.pedido).filter(Boolean));
  const plats = new Set([...noPdf].map((p) => situacoes?.get(p)?.plataforma).filter(Boolean));
  const daPlataforma = (x) => !plats.size || !x.plataforma || plats.has(x.plataforma);
  const faturados = [];
  const notaPendente = [];
  for (const [p, x] of situacoes || []) {
    if (!daPlataforma(x)) continue;
    if (x.etapa === "faturado") faturados.push(p);
    if (x.etapa === "preparando") notaPendente.push(p);
  }
  const esperando = new Set(aguardandoShopee(shopeeInfo));
  const aguardando = [...esperando].filter((p) => !noPdf.has(p));
  const faltamEtiqueta = faturados.filter((p) => !noPdf.has(p) && !esperando.has(p));
  const reimpressao = [...noPdf].filter((p) => situacoes?.get(p)?.etapa === "pronto");
  const jaEnviado = [...noPdf].filter((p) => situacoes?.get(p)?.etapa === "enviado");
  const foraDaOlist = [...noPdf].filter((p) => !situacoes?.has(p));
  const shopeeForaOlist = shopeeInfo ? [...shopeeInfo.keys()].filter((p) => !situacoes?.has(p) && !esperando.has(p)) : [];
  return { faturados, faltamEtiqueta, aguardando, notaPendente, reimpressao, jaEnviado, foraDaOlist, shopeeForaOlist, plataformas: [...plats] };
}

/** Etiquetas agrupadas pela data limite (na ordem; sem data = um grupo no fim). → [{ prazo, etiquetas }] */
export function gruposPorPrazo(montadas) {
  const g = new Map();
  for (const e of montadas || []) {
    const k = e.prazo || "";
    if (!g.has(k)) g.set(k, []);
    g.get(k).push(e);
  }
  return [...g].sort((a, b) => (a[0] || "9999").localeCompare(b[0] || "9999")).map(([prazo, etiquetas]) => ({ prazo: prazo || null, etiquetas }));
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

// "(N pç)" só quando as peças são diferentes da quantidade (o item tem mais de 1 peça por unidade).
export const pcDaLinha = (l) => (Number(l.pecas) > 0 && Number(l.pecas) !== Number(l.qtd) ? `${l.pecas} pç` : "");

/** Texto das linhas da faixa (até MAX_LINHAS_FAIXA; o resto vira "+ N itens — ver lista"). */
export function linhasDaFaixa(e, max = MAX_LINHAS_FAIXA) {
  // itens divergentes entre Shopee e Olist: não imprime nenhum (só o "Verificar itens")
  const ls = e.divergente || e.corErrada ? [] : e.linhas || [];
  const mostra = ls.slice(0, max);
  const resto = ls.length - mostra.length;
  return {
    titulo: e.pedido ? `Pedido ${e.pedido}` : "Pedido",
    pecas: e.achado && !e.divergente && !e.corErrada ? `${e.pecas} ${e.pecas === 1 ? "peça" : "peças"}` : "",
    prazo: e.prazo ? `Desp. ${e.prazo.slice(8, 10)}/${e.prazo.slice(5, 7)}` : "",
    // na etiqueta vale o texto curto que você escreveu; a tela e a lista A4 ficam com o nome inteiro
    // 09/12/2026 (pedido do Gustavo, "2× / 2 peças / (2 pç)" confundia): a quantidade vai
    // à parte, em destaque; "(N pç)" só quando o item tem mais de uma peça por unidade (kit de 3 → 2× = 6 pç).
    linhas: mostra.map((l) => ({ qtd: `${l.qtd}×`, sku: l.sku, pc: pcDaLinha(l), nome: l.curto || l.nome })),
    resto: resto > 0 ? `+ ${resto} ${resto === 1 ? "item" : "itens"} — ver lista` : "",
    // a etiqueta vai pro cliente: nada de "não encontrado" — só um lembrete neutro pra você
    aviso: !e.pedido || !e.achado || e.divergente || e.corErrada || e.problema ? "Verificar itens" : "",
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
  // texto curto guardado antes de 13/12/2026 (sem `cc`) era por produto, sem a cor: na
  // reimpressão sai o nome inteiro (que leva a cor), pra nunca repetir uma cor errada
  const linhas = (Array.isArray(g.itens) ? g.itens : []).map((l) => (l.cc ? l : { ...l, curto: undefined }));
  return { pedido: g.pedido, rastreio: g.rastreio, prazo: g.prazo || null, linhas, pecas: num(g.pecas) || linhas.reduce((s, l) => s + num(l.pecas), 0), achado: linhas.length > 0 };
}

// ---------- Texto curto pra etiqueta (05/12/2026, pedido do Gustavo) ----------
// Medidas da faixa (as mesmas de gerarEtiquetas.js): linha ~267 pt na etiqueta de 4 por A4,
// SKU em negrito 6 pt (no máx. 60% da linha), nome 5,5 pt. `medir(texto, tamanho, negrito)`
// vem de fora (canvas no navegador, Helvetica/Arial) — aqui só a conta.
export const FAIXA = { linha: 267, t: 6, tn: 6, tq: 8, qPad: 1.5, maxLetras: 60 };

/** Espaço (pt) que sobra pro nome numa linha da faixa. */
export function espacoDoNome(l, medir) {
  const pc = pcDaLinha(l) ? ` (${pcDaLinha(l)})` : "";
  const wQtd = medir(`${l.qtd}×`, FAIXA.tq, true) + 2 * FAIXA.qPad + 3; // caixinha preta da quantidade
  const wSku = Math.min(medir(`${l.sku}${pc}`, FAIXA.t, true), FAIXA.linha * 0.6);
  return FAIXA.linha - wQtd - wSku - 4;
}

/**
 * Produtos cujo nome não cabe na linha da etiqueta (seria cortado com "…") ou que já têm
 * texto curto (pra editar). Um por produto. → [{ itemId, nome, sku, espaco, curto, cabe }]
 */
export function nomesQueNaoCabem(montadas, medir) {
  const m = new Map();
  for (const e of montadas || [])
    for (const l of e.linhas || []) {
      if (!l.itemId || !l.ligado) continue;
      const ch = l.chaveCurto || l.itemId;
      // em que pedidos ele aparece (09/12/2026: pra abrir o pedido e ver qual é)
      if (m.has(ch)) {
        const x = m.get(ch);
        if (x && e.pedido && !x.pedidos.includes(e.pedido)) x.pedidos.push(e.pedido);
        continue;
      }
      const espaco = espacoDoNome(l, medir);
      const cabe = medir(l.nome, FAIXA.tn, true) <= espaco;
      if (cabe && !l.curto) {
        m.set(ch, null);
        continue;
      }
      m.set(ch, { itemId: l.itemId, chave: ch, cor: l.variacao || "", nome: l.nome, sku: l.sku, espaco, curto: l.curto || "", cabe, pedidos: e.pedido ? [e.pedido] : [] });
    }
  return [...m.values()].filter(Boolean);
}

/** Quantas letras ainda cabem (negativo = passou), pela largura média das letras do texto. */
export function letrasQueCabem(texto, espaco, medir) {
  const t = String(texto || "");
  const media = t.length ? medir(t, FAIXA.tn, true) / t.length : medir("abcdefghij", FAIXA.tn, true) / 10;
  return Math.floor((espaco - medir(t, FAIXA.tn, true)) / Math.max(media, 0.1));
}
