import { useMemo, useState } from "react";
import { useRankingData } from "../hooks/useRankingData.js";
import { usePedidos } from "../hooks/usePedidos.js";
import { etiquetasDoPdf, itensDoExportShopee, itensDosPedidosDoApp, montarEtiquetas, listaSeparacao } from "../lib/etiquetas.js";
import { hojeSP } from "../lib/datas.js";
import Kpis from "./Kpis.jsx";
import Ajuda from "./Ajuda.jsx";

// Estoque e compras → Etiquetas e separação (05/12/2026, aprovado pela prévia).
// Entra o PDF de etiquetas da Olist (A4 com 4 ou uma por página) → sai uma etiqueta
// 10×15 por página com a faixa "Pedido N · X peças / 2× SKU = 2 pç / nome" e a lista
// A4 de separação (total por SKU). Itens: exportado de pedidos da Shopee (só lido na
// hora, nada é gravado — ele tem dados do cliente) ou os pedidos já importados no app.
const dm = (iso) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;

export default function EtiquetasSeparacao({ onToast }) {
  const { itens } = useRankingData();
  const { pedidos } = usePedidos();
  const [pdf, setPdf] = useState(null); // { nome, bytes, etiquetas }
  const [shopee, setShopee] = useState(null); // { nome, mapa }
  const [lendo, setLendo] = useState("");
  const [saida, setSaida] = useState("ambos");
  const [gerando, setGerando] = useState(false);

  const doApp = useMemo(() => itensDosPedidosDoApp(pedidos), [pedidos]);
  const montado = useMemo(() => (pdf ? montarEtiquetas(pdf.etiquetas, [shopee?.mapa, doApp], itens) : null), [pdf, shopee, doApp, itens]);
  const lista = useMemo(() => (montado ? listaSeparacao(montado.etiquetas) : null), [montado]);

  async function escolherPdf(arq) {
    if (!arq) return;
    setLendo("pdf");
    try {
      const { paginasDoPdf } = await import("../lib/lerDanfePdf.js");
      const bytes = new Uint8Array(await arq.arrayBuffer());
      const paginas = await paginasDoPdf(bytes.slice(), 200);
      const etiquetas = etiquetasDoPdf(paginas);
      if (!etiquetas.length) {
        onToast?.("Não achei etiqueta neste PDF (procuro o texto “Pedido:”). Se for imagem escaneada, gere de novo na Olist.");
        setPdf(null);
      } else setPdf({ nome: arq.name, bytes, etiquetas });
    } catch (e) {
      onToast?.(`Não consegui abrir este PDF (${e.message}).`);
    }
    setLendo("");
  }

  async function escolherShopee(arq) {
    if (!arq) return;
    setLendo("shopee");
    try {
      const { lerXlsx, lerCsv } = await import("../lib/relatorioShopee.js");
      const buf = await arq.arrayBuffer();
      const abas = /\.csv$/i.test(arq.name) ? [{ linhas: lerCsv(new TextDecoder().decode(buf)) }] : await lerXlsx(buf);
      const r = itensDoExportShopee(abas[0]?.linhas || []);
      if (r.erro) {
        onToast?.(r.erro);
        setShopee(null);
      } else setShopee({ nome: arq.name, mapa: r.mapa, pedidos: r.pedidos });
    } catch (e) {
      onToast?.(`Não consegui ler o arquivo (${e.message}).`);
    }
    setLendo("");
  }

  async function gerar() {
    if (!montado) return;
    setGerando(true);
    try {
      const { pdfEtiquetas, pdfLista, baixarPdf } = await import("../lib/gerarEtiquetas.js");
      const d = hojeSP();
      if (saida !== "lista") baixarPdf(await pdfEtiquetas(pdf.bytes, montado.etiquetas), `etiquetas-10x15-${d}.pdf`);
      if (saida !== "etiquetas") baixarPdf(await pdfLista(montado.etiquetas, { data: dm(d) }), `lista-separacao-${d}.pdf`);
    } catch (e) {
      onToast?.(`Não consegui gerar o PDF (${e.message}).`);
    }
    setGerando(false);
  }

  const achados = montado ? montado.etiquetas.filter((e) => e.achado).length : 0;

  return (
    <>
      <div className="panel">
        <h3>
          Etiquetas com SKU e lista de separação
          <Ajuda texto="Cada etiqueta da Olist vira uma página 10×15 (a etiqueta original, um pouco menor, sem perder o QR e o código de barras) com uma faixa embaixo: o pedido, quantas peças e cada SKU com o nome. A lista A4 soma cada SKU pra separar tudo de uma vez. Nada é gravado no app." />
        </h3>
        <div className="grid-auto">
          <div className="field">
            <label>1 · PDF das etiquetas (gerado na Olist)</label>
            <input type="file" accept="application/pdf,.pdf" onChange={(e) => escolherPdf(e.target.files?.[0])} />
            <small className="hint">{lendo === "pdf" ? "Lendo…" : pdf ? `✓ ${pdf.nome}: ${pdf.etiquetas.length} etiquetas` : "A4 com 4 etiquetas por folha ou uma por página — do jeito que a Olist gera."}</small>
          </div>
          <div className="field">
            <label>2 · Pedidos a enviar da Shopee (opcional)</label>
            <input type="file" accept=".xlsx,.csv" onChange={(e) => escolherShopee(e.target.files?.[0])} />
            <small className="hint">
              {lendo === "shopee"
                ? "Lendo…"
                : shopee
                  ? `✓ ${shopee.nome}: ${shopee.pedidos} pedidos (só lido agora, não fica guardado)`
                  : `Shopee → Minhas vendas → A enviar → Exportar. Sem ele, uso os pedidos já importados no app (${doApp.size} pedidos).`}
            </small>
          </div>
        </div>
      </div>

      {montado && (
        <>
          <Kpis
            itens={[
              { label: "Etiquetas", valor: montado.total },
              { label: "Com os itens", valor: `${achados} de ${montado.total}` },
              { label: "Peças pra separar", valor: lista.pecas },
              { label: "SKUs diferentes", valor: lista.linhas.length },
            ]}
          />
          {(montado.naoAchados.length > 0 || montado.semPedido > 0) && (
            <div className="alerta alerta-warn">
              <b>
                {montado.naoAchados.length + montado.semPedido} {montado.naoAchados.length + montado.semPedido === 1 ? "etiqueta ficou" : "etiquetas ficaram"} sem os itens
              </b>
              {montado.naoAchados.length > 0 && <> Pedidos {montado.naoAchados.join(", ")} não estão {shopee ? "no exportado da Shopee nem " : ""}nos pedidos importados — {shopee ? "exporte de novo os pedidos a enviar" : "mande o exportado da Shopee (passo 2)"}.</>}
              {montado.semPedido > 0 && <> Em {montado.semPedido} não consegui ler o nº do pedido.</>} A etiqueta sai do mesmo jeito, com o aviso na faixa.
            </div>
          )}
          {montado.semCadastro.length > 0 && (
            <div className="alerta alerta-info">
              <b>SKU sem cadastro no app:</b> {montado.semCadastro.join(", ")} — sai o SKU com o nome da Shopee e 1 peça por unidade.
            </div>
          )}
          <div className="panel">
            <h3>O que gerar</h3>
            <div className="toolbar" style={{ flexWrap: "wrap", gap: 12 }}>
              {[
                ["ambos", "Etiquetas 10×15 + lista A4"],
                ["etiquetas", "Só as etiquetas 10×15"],
                ["lista", "Só a lista A4"],
              ].map(([v, t]) => (
                <label key={v} className="check-inline">
                  <input type="radio" name="saida-etq" checked={saida === v} onChange={() => setSaida(v)} /> {t}
                </label>
              ))}
              <button className="btn btn-primary" disabled={gerando} onClick={gerar}>
                {gerando ? "Gerando…" : "Gerar e baixar"}
              </button>
            </div>
            <small className="hint">Na impressora de etiqueta, imprima em 100% (tamanho real), papel 10×15.</small>
          </div>
          <div className="panel">
            <h3>Pedidos nas etiquetas ({montado.total})</h3>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>#</th>
                    <th>Pedido</th>
                    <th>Itens</th>
                    <th className="num">Peças</th>
                  </tr>
                </thead>
                <tbody>
                  {montado.etiquetas.map((e, i) => (
                    <tr key={`${e.pagina}-${i}`}>
                      <td>{i + 1}</td>
                      <td>{e.pedido || <span className="muted">não lido</span>}</td>
                      <td style={{ whiteSpace: "normal" }}>
                        {e.achado ? (
                          e.linhas.map((l, j) => (
                            <div key={j}>
                              <b>
                                {l.qtd}× {l.sku}
                              </b>{" "}
                              <span className="muted">· {l.nome}</span>
                            </div>
                          ))
                        ) : (
                          <span className="st st-atencao">⚠ itens não encontrados</span>
                        )}
                      </td>
                      <td className="num">{e.achado ? e.pecas : "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </>
  );
}
