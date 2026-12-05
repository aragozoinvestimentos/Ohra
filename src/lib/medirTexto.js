// Largura do texto na letra da etiqueta (Helvetica/Arial, mesmas medidas da Helvetica do PDF),
// medida num canvas do navegador. Usada pra saber se o nome cabe na faixa (etiquetas.js).
let canvas = null;
export function medirTexto(texto, tamanho, negrito) {
  if (typeof document === "undefined")
    return String(texto || "").length * tamanho * 0.5;
  canvas = canvas || document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  ctx.font = `${negrito ? "bold " : ""}${tamanho * 10}px Helvetica, Arial, sans-serif`;
  return ctx.measureText(String(texto || "")).width / 10;
}

