// Gera os PDFs das etiquetas (10×15, uma por página, etiqueta original vetorial
// reduzida + faixa com os SKUs) e da lista A4 de separação. pdf-lib carregado só no
// clique. As contas ficam em etiquetas.js (puro).
import { ETIQUETA_10X15, A4, FAIXA, gruposPorPrazo, linhasDaFaixa, listaSeparacao } from "./etiquetas.js";

// Helvetica padrão só escreve o alfabeto Latin-1 (WinAnsi): troca o resto.
const TROCA = { "≤": "<=", "≥": ">=", "→": "->", "✓": "v", " ": " " };
const limpar = (s) =>
  String(s ?? "")
    .replace(/[≤≥→✓ ]/g, (c) => TROCA[c])
    .replace(/[^\x20-\x7e¡-ÿ—–‘’“”•…×·]/g, "");

function cortar(txt, fonte, tam, max) {
  let t = limpar(txt);
  if (fonte.widthOfTextAtSize(t, tam) <= max) return t;
  while (t.length > 1 && fonte.widthOfTextAtSize(`${t}…`, tam) > max) t = t.slice(0, -1);
  return `${t}…`;
}

/**
 * Cada etiqueta recortada no tamanho original, num PDF de 1 página — é o que fica guardado
 * NO APARELHO pra reimprimir (tem nome e endereço do cliente: nunca vai pro banco).
 * → [{ pedido, bytes }]
 */
export async function recortarEtiquetas(bytesOriginal, etiquetas) {
  const { PDFDocument, pushGraphicsState, popGraphicsState, rectangle, clip, endPath } = await import("pdf-lib");
  const orig = await PDFDocument.load(bytesOriginal);
  const out = [];
  for (const e of etiquetas) {
    if (!e.pedido) continue;
    const doc = await PDFDocument.create();
    const pgO = orig.getPage(e.pagina);
    const hPag = pgO.getHeight();
    const c = e.caixa;
    const emb = await doc.embedPage(pgO);
    const pg = doc.addPage([c.w, c.h]);
    pg.pushOperators(pushGraphicsState(), rectangle(0, 0, c.w, c.h), clip(), endPath());
    pg.drawPage(emb, { x: -c.x, y: -(hPag - c.y - c.h), width: pgO.getWidth(), height: hPag });
    pg.pushOperators(popGraphicsState());
    out.push({ pedido: e.pedido, bytes: await doc.save() });
  }
  return out;
}

/**
 * montadas (montarEtiquetas().etiquetas, com pagina e caixa) + bytes do PDF original → PDF 10×15.
 * Reimpressão: cada montada pode trazer o próprio `bytes` (etiqueta recortada guardada no
 * aparelho) — aí a página 0 inteira é a etiqueta.
 */
export async function pdfEtiquetas(bytesOriginal, montadas) {
  const { PDFDocument, StandardFonts, rgb, pushGraphicsState, popGraphicsState, rectangle, clip, endPath } = await import("pdf-lib");
  const orig = bytesOriginal ? await PDFDocument.load(bytesOriginal) : null;
  // cada folha original entra UMA vez no PDF novo (as 4 etiquetas dela reaproveitam) e
  // cada etiqueta é recortada com um "clip" — senão o arquivo cresce 4× por folha
  const folhas = new Map();
  const folha = async (n) => {
    if (!folhas.has(n)) folhas.set(n, await doc.embedPage(orig.getPage(n)));
    return folhas.get(n);
  };
  const avulsas = new Map();
  const fonteDe = async (e) => {
    if (!e.bytes) return { pgO: orig.getPage(e.pagina), emb: await folha(e.pagina), c: e.caixa };
    if (!avulsas.has(e.bytes)) {
      const d = await PDFDocument.load(e.bytes);
      const p = d.getPage(0);
      avulsas.set(e.bytes, { pgO: p, emb: await doc.embedPage(p), c: { x: 0, y: 0, w: p.getWidth(), h: p.getHeight() } });
    }
    return avulsas.get(e.bytes);
  };
  const doc = await PDFDocument.create();
  const fN = await doc.embedFont(StandardFonts.Helvetica);
  const fB = await doc.embedFont(StandardFonts.HelveticaBold);
  const { largura: W, altura: H } = ETIQUETA_10X15;
  const M = 6; // margem
  const preto = rgb(0, 0, 0);
  const cinza = rgb(0.35, 0.35, 0.35);
  for (const e of montadas) {
    const { pgO, emb, c } = await fonteDe(e); // c: y do topo
    const hPag = pgO.getHeight();
    const f = linhasDaFaixa(e);
    // Faixa DISCRETA (05/12/2026, pedido do Gustavo: é só pra ele — menor que a letra do
    // endereço da etiqueta, ~7 pt): uma linha por item, "[2×] SKU nome" — a quantidade em
    // caixinha preta maior (09/12/2026); "(N pç)" só quando o item tem várias peças por unidade.
    const T = 6; // SKU e cabeçalho
    const TN = 5.5; // nome
    const LH = 7.2; // altura da linha
    const TQ = FAIXA.tq; // quantidade em destaque (caixinha preta, 09/12/2026)
    const LHQ = TQ + 2; // linha de item um pouco mais alta pra caber a caixinha
    const nLin = f.linhas.length + (f.resto ? 1 : 0) + (f.aviso ? 1 : 0);
    const faixa = 5 + LH + f.linhas.length * LHQ + (nLin - f.linhas.length) * LH + 2;
    const s = Math.min((W - 2 * M) / c.w, (H - 2 * M - faixa) / c.h);
    const wE = c.w * s;
    const hE = c.h * s;
    const pg = doc.addPage([W, H]);
    const x0 = (W - wE) / 2;
    const y0 = H - M - hE;
    pg.pushOperators(pushGraphicsState(), rectangle(x0, y0, wE, hE), clip(), endPath());
    // a folha inteira, na escala da etiqueta, deslocada pra etiqueta cair no retângulo
    pg.drawPage(emb, { x: x0 - c.x * s, y: y0 - (hPag - c.y - c.h) * s, width: pgO.getWidth() * s, height: hPag * s });
    pg.pushOperators(popGraphicsState());
    const xL = x0 + 2;
    const xR = x0 + wE - 2;
    let y = y0 - 3;
    pg.drawLine({ start: { x: x0, y }, end: { x: x0 + wE, y }, thickness: 0.4, color: cinza });
    y -= LH;
    const cab = [f.titulo, f.pecas].filter(Boolean).join(" · ");
    // data limite de despacho no canto direito ("Desp. 07/12"), mesmo tamanho pequeno
    const wPz = f.prazo ? fB.widthOfTextAtSize(f.prazo, T) : 0;
    if (f.prazo) pg.drawText(f.prazo, { x: xR - wPz, y, size: T, font: fB, color: preto });
    pg.drawText(cortar(cab, fB, T, xR - xL - wPz - 6), { x: xL, y, size: T, font: fB, color: preto });
    for (const l of f.linhas) {
      y -= LHQ;
      // quantidade numa caixinha preta, letra branca e maior: é o que importa na separação
      const q = limpar(l.qtd);
      const wQ = fB.widthOfTextAtSize(q, TQ) + 2 * FAIXA.qPad;
      pg.drawRectangle({ x: xL, y: y - 1.5, width: wQ, height: TQ + 1, color: preto });
      pg.drawText(q, { x: xL + FAIXA.qPad, y: y - 0.2, size: TQ, font: fB, color: rgb(1, 1, 1) });
      const xS = xL + wQ + 3;
      const sku = `${l.sku}${l.pc ? ` (${l.pc})` : ""}`;
      const tSku = cortar(sku, fB, T, (xR - xL) * 0.6);
      pg.drawText(tSku, { x: xS, y, size: T, font: fB, color: preto });
      const wS = fB.widthOfTextAtSize(tSku, T) + 4;
      pg.drawText(cortar(l.nome, fN, TN, xR - xS - wS), { x: xS + wS, y, size: TN, font: fN, color: cinza });
    }
    if (f.resto) {
      y -= LH;
      pg.drawText(limpar(f.resto), { x: xL, y, size: TN, font: fN, color: preto });
    }
    if (f.aviso) {
      y -= LH;
      pg.drawText(limpar(f.aviso), { x: xL, y, size: T, font: fB, color: preto });
    }
  }
  return doc.save();
}

/** Lista A4 de separação (total por SKU + conferência por pedido). */
export async function pdfLista(montadas, { titulo = "Lista de separação", data = "", hoje = "" } = {}) {
  const { PDFDocument, StandardFonts, rgb } = await import("pdf-lib");
  const doc = await PDFDocument.create();
  const fN = await doc.embedFont(StandardFonts.Helvetica);
  const fB = await doc.embedFont(StandardFonts.HelveticaBold);
  const { largura: W, altura: H } = A4;
  const M = 40;
  const preto = rgb(0, 0, 0);
  const cinza = rgb(0.4, 0.4, 0.4);
  const lista = listaSeparacao(montadas);
  let pg = doc.addPage([W, H]);
  let y = H - M;
  const nova = () => {
    pg = doc.addPage([W, H]);
    y = H - M;
  };
  const precisa = (h) => {
    if (y - h < M) {
      nova();
      return true;
    }
    return false;
  };
  const dm = (iso) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
  const nomeGrupo = (pz) => (!pz ? "Sem data limite" : `Despachar até ${dm(pz)}${pz < hoje ? " (atrasado)" : pz === hoje ? " (hoje)" : ""}`);
  pg.drawText(limpar(titulo), { x: M, y: y - 16, size: 16, font: fB, color: preto });
  y -= 22;
  pg.drawText(limpar(`${data ? `${data} · ` : ""}${lista.pedidos} pedidos · ${lista.pecas} peças · ${lista.linhas.length} SKUs`), { x: M, y: y - 10, size: 10, font: fN, color: cinza });
  y -= 22;
  const colX = { ok: M, qtd: M + 22, sku: M + 70, nome: M + 220, pc: W - M - 40 };
  const cab = () => {
    for (const [k, t] of [["qtd", "Qtd"], ["sku", "SKU"], ["nome", "Produto"], ["pc", "Peças"]]) pg.drawText(t, { x: colX[k], y: y - 9, size: 9, font: fB, color: cinza });
    y -= 13;
    pg.drawLine({ start: { x: M, y }, end: { x: W - M, y }, thickness: 0.8, color: preto });
    y -= 4;
  };
  // separar pela data limite (a que vence primeiro em cima); um grupo só = sem subtítulo
  const grupos = gruposPorPrazo(montadas);
  const comSubtitulo = grupos.length > 1 || (grupos[0] && grupos[0].prazo);
  for (const g of grupos) {
    const lg = listaSeparacao(g.etiquetas);
    if (!lg.linhas.length) continue;
    if (comSubtitulo) {
      precisa(60);
      y -= 18;
      pg.drawText(limpar(`${nomeGrupo(g.prazo)} · ${lg.pedidos} ${lg.pedidos === 1 ? "pedido" : "pedidos"} · ${lg.pecas} ${lg.pecas === 1 ? "peça" : "peças"}`), { x: M, y, size: 12, font: fB, color: preto });
      y -= 6;
    }
    cab();
    for (const l of lg.linhas) {
      if (precisa(20)) cab();
      y -= 13;
      pg.drawRectangle({ x: colX.ok, y: y - 1, width: 10, height: 10, borderColor: preto, borderWidth: 0.8 });
      pg.drawText(String(l.qtd), { x: colX.qtd, y, size: 11, font: fB, color: preto });
      pg.drawText(cortar(l.sku, fB, 11, colX.nome - colX.sku - 6), { x: colX.sku, y, size: 11, font: fB, color: preto });
      pg.drawText(cortar(l.nome, fN, 9, colX.pc - colX.nome - 8), { x: colX.nome, y: y + 1, size: 9, font: fN, color: preto });
      pg.drawText(String(l.pecas), { x: colX.pc, y, size: 11, font: fB, color: preto });
      y -= 6;
      pg.drawLine({ start: { x: M, y }, end: { x: W - M, y }, thickness: 0.3, color: cinza });
    }
  }
  // conferência por pedido (na mesma ordem das etiquetas)
  precisa(40);
  y -= 24;
  pg.drawText("Por pedido (conferir na hora de embalar)", { x: M, y, size: 11, font: fB, color: preto });
  y -= 6;
  for (const e of montadas) {
    const f = linhasDaFaixa(e, 99);
    precisa(16 + f.linhas.length * 11);
    y -= 14;
    pg.drawText(limpar([f.titulo, f.prazo].filter(Boolean).join("  ·  ")), { x: M, y, size: 9.5, font: fB, color: preto });
    if (f.pecas) pg.drawText(f.pecas, { x: W - M - fB.widthOfTextAtSize(f.pecas, 9.5), y, size: 9.5, font: fB, color: preto });
    if (f.aviso) {
      y -= 11;
      pg.drawText(cortar(f.aviso, fN, 8.5, W - 2 * M - 12), { x: M + 12, y, size: 8.5, font: fN, color: cinza });
    }
    for (const l of f.linhas) {
      y -= 11;
      pg.drawText(cortar(`${l.sku} ${l.pc}  ·  ${l.nome}`, fN, 8.5, W - 2 * M - 12), { x: M + 12, y, size: 8.5, font: fN, color: preto });
    }
  }
  return doc.save();
}

export function baixarPdf(bytes, nome) {
  const url = URL.createObjectURL(new Blob([bytes], { type: "application/pdf" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = nome;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
