// Gera os PDFs das etiquetas (10×15, uma por página, etiqueta original vetorial
// reduzida + faixa com os SKUs) e da lista A4 de separação. pdf-lib carregado só no
// clique. As contas ficam em etiquetas.js (puro).
import { ETIQUETA_10X15, A4, linhasDaFaixa, listaSeparacao } from "./etiquetas.js";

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

/** montadas (montarEtiquetas().etiquetas) + bytes do PDF original → Uint8Array (PDF 10×15). */
export async function pdfEtiquetas(bytesOriginal, montadas) {
  const { PDFDocument, StandardFonts, rgb, pushGraphicsState, popGraphicsState, rectangle, clip, endPath } = await import("pdf-lib");
  const orig = await PDFDocument.load(bytesOriginal);
  // cada folha original entra UMA vez no PDF novo (as 4 etiquetas dela reaproveitam) e
  // cada etiqueta é recortada com um "clip" — senão o arquivo cresce 4× por folha
  const folhas = new Map();
  const folha = async (n) => {
    if (!folhas.has(n)) folhas.set(n, await doc.embedPage(orig.getPage(n)));
    return folhas.get(n);
  };
  const doc = await PDFDocument.create();
  const fN = await doc.embedFont(StandardFonts.Helvetica);
  const fB = await doc.embedFont(StandardFonts.HelveticaBold);
  const { largura: W, altura: H } = ETIQUETA_10X15;
  const M = 6; // margem
  const preto = rgb(0, 0, 0);
  const cinza = rgb(0.35, 0.35, 0.35);
  for (const e of montadas) {
    const pgO = orig.getPage(e.pagina);
    const hPag = pgO.getHeight();
    const c = e.caixa; // y do topo
    const emb = await folha(e.pagina);
    const f = linhasDaFaixa(e);
    // altura da faixa: cabeçalho 16 + 2 linhas por item (SKU 10 + nome 9) + resto/aviso
    const nLin = f.linhas.length;
    const faixa = 18 + nLin * 19 + (f.resto ? 11 : 0) + (f.aviso ? 11 : 0) + 4;
    const s = Math.min((W - 2 * M) / c.w, (H - 2 * M - faixa - 4) / c.h);
    const wE = c.w * s;
    const hE = c.h * s;
    const pg = doc.addPage([W, H]);
    const x0 = (W - wE) / 2;
    const y0 = H - M - hE;
    pg.pushOperators(pushGraphicsState(), rectangle(x0, y0, wE, hE), clip(), endPath());
    // a folha inteira, na escala da etiqueta, deslocada pra etiqueta cair no retângulo
    pg.drawPage(emb, { x: x0 - c.x * s, y: y0 - (hPag - c.y - c.h) * s, width: pgO.getWidth() * s, height: hPag * s });
    pg.pushOperators(popGraphicsState());
    // faixa
    let y = H - M - hE - 6;
    pg.drawLine({ start: { x: M, y }, end: { x: W - M, y }, thickness: 1.2, color: preto });
    y -= 12;
    pg.drawText(cortar(f.titulo, fB, 10, W - 2 * M - 60), { x: M + 2, y, size: 10, font: fB, color: preto });
    if (f.pecas) {
      const wp = fB.widthOfTextAtSize(f.pecas, 10);
      pg.drawText(f.pecas, { x: W - M - 2 - wp, y, size: 10, font: fB, color: preto });
    }
    y -= 4;
    for (const l of f.linhas) {
      y -= 10;
      const wPc = l.pc ? fB.widthOfTextAtSize(l.pc, 10) : 0;
      pg.drawText(cortar(l.sku, fB, 10, W - 2 * M - wPc - 10), { x: M + 2, y, size: 10, font: fB, color: preto });
      if (l.pc) pg.drawText(l.pc, { x: W - M - 2 - wPc, y, size: 10, font: fB, color: preto });
      y -= 9;
      pg.drawText(cortar(l.nome, fN, 7.5, W - 2 * M - 10), { x: M + 12, y, size: 7.5, font: fN, color: cinza });
    }
    if (f.resto) {
      y -= 11;
      pg.drawText(limpar(f.resto), { x: M + 2, y, size: 8, font: fB, color: preto });
    }
    if (f.aviso) {
      y -= 11;
      pg.drawText(cortar(f.aviso, fN, 7.5, W - 2 * M - 4), { x: M + 2, y, size: 7.5, font: fN, color: preto });
    }
  }
  return doc.save();
}

/** Lista A4 de separação (total por SKU + conferência por pedido). */
export async function pdfLista(montadas, { titulo = "Lista de separação", data = "" } = {}) {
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
    if (y - h < M) nova();
  };
  pg.drawText(limpar(titulo), { x: M, y: y - 16, size: 16, font: fB, color: preto });
  y -= 22;
  pg.drawText(limpar(`${data ? `${data} · ` : ""}${lista.pedidos} pedidos · ${lista.pecas} peças · ${lista.linhas.length} SKUs`), { x: M, y: y - 10, size: 10, font: fN, color: cinza });
  y -= 26;
  const colX = { ok: M, qtd: M + 22, sku: M + 70, nome: M + 220, pc: W - M - 40 };
  const cab = () => {
    for (const [k, t] of [["qtd", "Qtd"], ["sku", "SKU"], ["nome", "Produto"], ["pc", "Peças"]]) pg.drawText(t, { x: colX[k], y: y - 9, size: 9, font: fB, color: cinza });
    y -= 13;
    pg.drawLine({ start: { x: M, y }, end: { x: W - M, y }, thickness: 0.8, color: preto });
    y -= 4;
  };
  cab();
  for (const l of lista.linhas) {
    precisa(20);
    if (y === H - M) cab();
    y -= 13;
    pg.drawRectangle({ x: colX.ok, y: y - 1, width: 10, height: 10, borderColor: preto, borderWidth: 0.8 });
    pg.drawText(String(l.qtd), { x: colX.qtd, y, size: 11, font: fB, color: preto });
    pg.drawText(cortar(l.sku, fB, 11, colX.nome - colX.sku - 6), { x: colX.sku, y, size: 11, font: fB, color: preto });
    pg.drawText(cortar(l.nome, fN, 9, colX.pc - colX.nome - 8), { x: colX.nome, y: y + 1, size: 9, font: fN, color: preto });
    pg.drawText(String(l.pecas), { x: colX.pc, y, size: 11, font: fB, color: preto });
    y -= 6;
    pg.drawLine({ start: { x: M, y }, end: { x: W - M, y }, thickness: 0.3, color: cinza });
  }
  // conferência por pedido
  precisa(40);
  y -= 24;
  pg.drawText("Por pedido (conferir na hora de embalar)", { x: M, y, size: 11, font: fB, color: preto });
  y -= 6;
  for (const e of montadas) {
    const f = linhasDaFaixa(e, 99);
    precisa(16 + f.linhas.length * 11);
    y -= 14;
    pg.drawText(limpar(f.titulo), { x: M, y, size: 9.5, font: fB, color: preto });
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
