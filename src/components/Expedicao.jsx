import { useEffect, useMemo, useRef, useState } from "react";
import { useRankingData } from "../hooks/useRankingData.js";
import { coresDoProduto } from "../lib/estoqueCor.js";
import { usePedidos } from "../hooks/usePedidos.js";
import { useExpedicao } from "../hooks/useExpedicao.js";
import { useLoja } from "../lib/LojaContext.jsx";
import { ehSaiu } from "../lib/pedidos.js";
import { aguardandoShopee, conferenciaOlist, conferidoDe, nomesQueNaoCabem, pendentesOlist, DIAS_PARADO, situacoesDoApp, DIAS_GUARDA, etiquetaDaGuardada, etiquetasDoPdf, etiquetasParaApagar, itensDoExportShopee, itensDosPedidosDoApp, listaSeparacao, montarEtiquetas, pedidosQueSairam } from "../lib/etiquetas.js";
import { apagarEtiquetas, guardarEtiquetas, marcarReimpressas } from "../lib/expedicaoAcoes.js";
import { apagarDoAparelho, guardarNoAparelho, lerDoAparelho, limparAparelho } from "../lib/etiquetasAparelho.js";
import { dataSP, hojeSP } from "../lib/datas.js";
import { irParaAba } from "../lib/navegar.js";
import Kpis from "./Kpis.jsx";
import Ajuda from "./Ajuda.jsx";
import ConfirmDialog from "./ConfirmDialog.jsx";
import ConferirSku from "./ConferirSku.jsx";
import TextoCurtoEtiqueta from "./TextoCurtoEtiqueta.jsx";
import { medirTexto } from "../lib/medirTexto.js";
import { usePreferencia } from "../hooks/usePreferencia.js";
import { CHAVE_VINCULOS } from "../lib/skuAprendido.js";

// Operação → Expedição (05/12/2026, aprovado pelo Gustavo). 3 passos numa tela:
// 1 PDF de etiquetas da Olist · 2 pedidos a enviar da Shopee (recomendado: confere pedido a
// pedido; sem ele, os pedidos importados) · 3 conferir e imprimir (etiqueta 10×15 com a faixa
// de SKU + lista A4). Guardadas 7 dias pra reimprimir: o banco guarda só pedido/rastreio/itens
// (v76); o desenho da etiqueta (nome e endereço) fica só neste aparelho. Pedido Enviado ou
// mais de 7 dias = apagado sozinho.
const dm = (iso) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
const dhm = (ts) => {
  if (!ts) return "—";
  const d = new Date(ts);
  return `${dataSP(ts).slice(8, 10)}/${dataSP(ts).slice(5, 7)} ${d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" })}`;
};
const CONF = {
  shopee: { t: "✓ bate com a Shopee", cls: "st st-oportunidade" },
  app: { t: "pelos pedidos importados", cls: "st st-info" },
};

function Saida({ valor, onChange, nome }) {
  return [
    ["ambos", "Etiquetas 10×15 + lista A4"],
    ["etiquetas", "Só as etiquetas 10×15"],
    ["lista", "Só a lista A4"],
  ].map(([v, t]) => (
    <label key={v} className="check-inline">
      <input type="radio" name={nome} checked={valor === v} onChange={() => onChange(v)} /> {t}
    </label>
  ));
}

async function baixar(saida, bytesOriginal, montadas, sufixo = "") {
  const { pdfEtiquetas, pdfLista, baixarPdf } = await import("../lib/gerarEtiquetas.js");
  const d = hojeSP();
  if (saida !== "lista") baixarPdf(await pdfEtiquetas(bytesOriginal, montadas), `etiquetas-10x15-${d}${sufixo}.pdf`);
  if (saida !== "etiquetas") baixarPdf(await pdfLista(montadas, { data: dm(d), hoje: d }), `lista-separacao-${d}${sufixo}.pdf`);
}
const ddmm = (iso) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}` : "—");
const listaCurta = (xs, n = 8) => (xs.length > n ? `${xs.slice(0, n).join(", ")} e mais ${xs.length - n}` : xs.join(", "));

// O que a tabela mostra na coluna "Conferido" (a pior situação primeiro).
function conferenciaDaLinha(e, fonte) {
  if (e.problema) return { t: `⚠ ${e.problema}`, cls: "st st-resolver" };
  if (e.rastreioConfere === false) return { t: "! rastreio não bate com a Shopee", cls: "st st-resolver" };
  if (e.repetida) return { t: "⚠ etiqueta repetida no PDF", cls: "st st-atencao" };
  if (e.divergente) return { t: "⚠ Shopee e Olist diferentes", cls: "st st-atencao" };
  if (e.corErrada) return { t: "! cor da variação ≠ cor do SKU", cls: "st st-resolver" };
  if (!e.achado) return { t: "⚠ verificar itens", cls: "st st-atencao" };
  if (e.rastreioConfere) return { t: "✓ pedido e rastreio conferem", cls: "st st-oportunidade" };
  return CONF[fonte] || { t: "⚠ verificar itens", cls: "st st-atencao" };
}

export default function Expedicao({ onToast }) {
  const { lojaId } = useLoja();
  const { itens, produtos, kits } = useRankingData();
  // cores da Ficha do anúncio de cada item (a cor também sai do SKU vendido — 13/12/2026)
  const coresDe = useMemo(() => {
    const pm = new Map((produtos || []).map((p) => [String(p.id), p]));
    const km = new Map((kits || []).map((k) => [String(k.id), k]));
    return (it) => {
      const id = String(it?.id || "");
      if (id.startsWith("k:")) return coresDoProduto(km.get(id.slice(2)));
      return coresDoProduto(pm.get(String(it?.produtoId || id.slice(2))));
    };
  }, [produtos, kits]);
  const { pedidos, importacoes } = usePedidos();
  const exp = useExpedicao();
  const [vinculos, setVinculos] = usePreferencia(CHAVE_VINCULOS, {}, { atraso: 0 });
  const [curtos, setCurtos] = usePreferencia("etiquetas:nomes-curtos", {}, { atraso: 0 });
  const [pdf, setPdf] = useState(null); // { nome, bytes, etiquetas }
  const [shopee, setShopee] = useState(null); // { nome, mapa, pedidos } — só na memória
  const [lendo, setLendo] = useState("");
  const [saida, setSaida] = useState("ambos");
  const [gerando, setGerando] = useState(false);
  const [mesmoAssim, setMesmoAssim] = useState(false);
  const [incluirJa, setIncluirJa] = useState(false);
  const inPdf = useRef(null);
  const inShopee = useRef(null);

  const doApp = useMemo(() => itensDosPedidosDoApp(pedidos), [pedidos]);
  const montado = useMemo(() => (pdf ? montarEtiquetas(pdf.etiquetas, [shopee?.mapa, doApp], itens, { info: shopee?.info, vinculos, curtos, coresDe }) : null), [pdf, shopee, doApp, itens, vinculos, curtos, coresDe]);
  // Já impressa = o pedido está nas guardadas (não foi enviado ainda: o que sai é apagado sozinho).
  // Vai pra uma seção à parte e só entra no PDF se você marcar — pra não imprimir duas vezes.
  const impressasEm = useMemo(() => new Map(exp.linhas.map((g) => [g.pedido, g.impresso_em || g.criado_em])), [exp.linhas]);
  const novas = useMemo(() => (montado ? montado.etiquetas.filter((e) => !e.pedido || !impressasEm.has(e.pedido)) : []), [montado, impressasEm]);
  const jaImpressas = useMemo(() => (montado ? montado.etiquetas.filter((e) => e.pedido && impressasEm.has(e.pedido)) : []), [montado, impressasEm]);
  const aImprimir = useMemo(() => (incluirJa ? montado?.etiquetas || [] : novas), [incluirJa, montado, novas]);
  const naoCabem = useMemo(() => (montado ? nomesQueNaoCabem(montado.etiquetas, medirTexto) : []), [montado]);
  // Olist = a base: a situação de cada pedido vem do último arquivo importado em Atualizar dados
  const situacoes = useMemo(() => situacoesDoApp(pedidos), [pedidos]);
  const ultimaOlist = useMemo(() => (importacoes || []).filter((i) => i.relatorio === "pedidos:olist").map((i) => i.criado_em).sort().pop() || null, [importacoes]);
  const olistDeHoje = ultimaOlist && dataSP(ultimaOlist) === hojeSP();
  const pend = useMemo(() => pendentesOlist(situacoes, hojeSP()), [situacoes]);
  const confOlist = useMemo(() => (montado ? conferenciaOlist(montado.etiquetas, situacoes, { shopeeInfo: shopee?.info }) : null), [montado, situacoes, shopee]);
  const lista = useMemo(() => (montado ? listaSeparacao(aImprimir) : null), [montado, aImprimir]);
  const conf = (e) => conferidoDe(e, shopee?.mapa, doApp);
  const naShopeeSemEtiqueta = useMemo(() => {
    if (!shopee || !pdf) return [];
    const nas = new Set(pdf.etiquetas.map((e) => e.pedido));
    const esperando = new Set(aguardandoShopee(shopee.info));
    return [...shopee.mapa.keys()].filter((p) => !nas.has(p) && !esperando.has(p));
  }, [shopee, pdf]);

  // Limpeza: pedido que virou Enviado/Entregue ou guardado há mais de 7 dias sai do banco e do aparelho.
  const sairam = useMemo(() => pedidosQueSairam(pedidos, ehSaiu), [pedidos]);
  const apagarAuto = useMemo(() => etiquetasParaApagar(exp.linhas, sairam, hojeSP(), dataSP), [exp.linhas, sairam]);
  useEffect(() => {
    limparAparelho();
  }, []);
  useEffect(() => {
    if (!apagarAuto.length) return;
    apagarEtiquetas(apagarAuto.map((x) => x.id));
    apagarDoAparelho(lojaId, apagarAuto.map((x) => x.pedido));
  }, [apagarAuto, lojaId]);

  async function escolherPdf(arq) {
    if (!arq) return;
    setLendo("pdf");
    try {
      const { paginasDoPdf } = await import("../lib/lerDanfePdf.js");
      const bytes = new Uint8Array(await arq.arrayBuffer());
      const etiquetas = etiquetasDoPdf(await paginasDoPdf(bytes.slice(), 200));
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
      } else setShopee({ nome: arq.name, mapa: r.mapa, info: r.info, pedidos: r.pedidos });
    } catch (e) {
      onToast?.(`Não consegui ler o arquivo (${e.message}).`);
    }
    setLendo("");
  }

  async function gerar() {
    if (!montado) return;
    if (bloqueado) return;
    if (!aImprimir.length) return;
    setGerando(true);
    try {
      await baixar(saida, pdf.bytes, aImprimir);
      // guarda 7 dias: itens no banco, desenho da etiqueta só neste aparelho
      const g = await guardarEtiquetas(lojaId, aImprimir, { conferido: conf, lote: `${hojeSP()}|${pdf.nome}` });
      if (g.ok) {
        const { recortarEtiquetas } = await import("../lib/gerarEtiquetas.js");
        await guardarNoAparelho(lojaId, await recortarEtiquetas(pdf.bytes, aImprimir));
        onToast?.(`Pronto. As etiquetas ficam guardadas ${DIAS_GUARDA} dias pra reimprimir (ou até o pedido ser enviado).`);
      } else onToast?.(`Etiquetas geradas, mas não guardei pra reimprimir: ${g.erro}.`);
    } catch (e) {
      onToast?.(`Não consegui gerar o PDF (${e.message}).`);
    }
    setGerando(false);
  }

  function limpar() {
    setPdf(null);
    setShopee(null);
    setMesmoAssim(false);
    setIncluirJa(false);
    if (inPdf.current) inPdf.current.value = "";
    if (inShopee.current) inShopee.current.value = "";
  }

  const achados = montado ? montado.etiquetas.filter((e) => e.achado).length : 0;
  const nVerificar = montado ? montado.etiquetas.filter((e) => e.verificar.length).length : 0;
  // trava só pelo que vai sair agora (uma já impressa e deixada de fora não trava)
  const bloqueado = !!montado?.bloqueios.some((e) => aImprimir.includes(e)) && !mesmoAssim;

  return (
    <>
      <div className="panel">
        <h3>
          Etiquetas com SKU e lista de separação
          <Ajuda texto="Cada etiqueta da Olist vira uma página 10×15 (a etiqueta original, sem perder o QR e o código de barras) com uma faixa pequena embaixo: o pedido, quantas peças e cada SKU com o nome. A lista A4 soma cada SKU pra separar tudo de uma vez. O arquivo da Shopee tem dados dos clientes: ele só é lido na hora e não fica guardado." />
        </h3>
        <ol className="passos-exp">
          <li>
            <b>Pedidos da Olist de hoje (a base)</b>{" "}
            {!ultimaOlist ? (
              <span className="st st-atencao">⚠ nunca importado</span>
            ) : olistDeHoje ? (
              <span className="st st-oportunidade">✓ importado hoje às {dhm(ultimaOlist).slice(6)}</span>
            ) : (
              <span className="st st-atencao">⚠ último em {dhm(ultimaOlist)} — importe o de hoje</span>
            )}{" "}
            <button className="link-btn" onClick={() => irParaAba("importar")}>
              Atualizar dados →
            </button>
            <small className="hint">
              O mesmo arquivo de sempre: Olist → Vendas → Pedidos de venda → <b>Exportar</b> (sem filtrar o e-commerce) e suba em Atualizar dados. É dele que vem a situação de cada pedido (Faturado, Preparando envio, Pronto para envio, Enviado) — importe logo antes de imprimir.
            </small>
            {ultimaOlist && (
              <div className="exp-pendentes">
                Na Olist{olistDeHoje ? "" : " (no último arquivo)"}: <b>{pend.faturados.length}</b> faturados esperando etiqueta · <b>{pend.preparando.length}</b> em “Preparando envio” (nota pendente)
                {Object.keys(pend.porPlataforma).length > 1 && (
                  <> — {Object.entries(pend.porPlataforma).map(([pl, c]) => `${pl} ${c.faturados}+${c.preparando}`).join(" · ")}</>
                )}
                {pend.parados.length > 0 && (
                  <div className="st st-atencao" style={{ marginTop: 4, display: "block" }}>
                    ⚠ {pend.parados.length} parados há {DIAS_PARADO}+ dias: {listaCurta(pend.parados.map((x) => `${x.pedido} (${x.etapa === "faturado" ? "faturado" : "sem nota"} desde ${ddmm(x.data)})`), 5)} — confira se não ficaram pra trás.
                  </div>
                )}
              </div>
            )}
          </li>
          <li>
            <div className="field">
              <label>PDF das etiquetas (gerado na Olist)</label>
              <input ref={inPdf} type="file" accept="application/pdf,.pdf" onChange={(e) => escolherPdf(e.target.files?.[0])} />
              <small className="hint">
                {lendo === "pdf" ? (
                  "Lendo…"
                ) : pdf ? (
                  `✓ ${pdf.nome}: ${pdf.etiquetas.length} etiquetas`
                ) : (
                  <>
                    Na Olist, na lista de pedidos, filtre a situação <b>Faturado</b>, marque todos e gere as etiquetas (do jeito que você já faz) — baixe o PDF e suba aqui. <b>Não precisa de período</b>: “Faturado” já é tudo que falta imprimir. A4 com 4 por folha ou uma por página, tanto faz.
                    {ultimaOlist ? ` Pelo arquivo da Olist, devem vir ${pend.faturados.length} etiquetas.` : ""}
                  </>
                )}
              </small>
            </div>
          </li>
          <li>
            <div className="field">
              <label>Pedidos a enviar da Shopee (recomendado)</label>
              <input ref={inShopee} type="file" accept=".xlsx,.csv" onChange={(e) => escolherShopee(e.target.files?.[0])} />
              <small className="hint">
                {lendo === "shopee" ? (
                  "Lendo…"
                ) : shopee ? (
                  `✓ ${shopee.nome}: ${shopee.pedidos} pedidos — confere cada etiqueta (só lido agora, não fica guardado)`
                ) : (
                  <>
                    Shopee → <b>Meus Pedidos</b> → aba <b>A Enviar</b> → em Status do Pedido deixe <b>Todos</b> → <b>Exportar</b> (botão no alto, à direita). Se pedir período, pegue os <b>últimos 15 dias</b> — “A Enviar” já é só o que falta sair. Confere pedido, rastreio, itens e a data limite; sem ele, uso os pedidos já importados ({doApp.size}).
                    <Ajuda texto="Na Shopee, dentro de A Enviar: “Em aberto” = a nota fiscal ainda não foi gerada (gere na Olist — a integração atualiza a Shopee); “Concluído” = nota pronta, é a hora de imprimir a etiqueta. Depois que a agência bipa o pacote, o pedido vai pra “Enviado”. Exportando com Todos, o app pega os dois e avisa quem ainda está sem nota." />
                  </>
                )}
              </small>
            </div>
          </li>
        </ol>
        {(pdf || shopee) && (
          <button className="link-btn" onClick={limpar}>
            limpar e começar de novo
          </button>
        )}
      </div>

      {montado && (
        <>
          <Kpis
            itens={[
              { label: "Etiquetas", valor: montado.total },
              { label: "Com os itens", valor: `${achados} de ${montado.total}`, tom: nVerificar ? "warn" : undefined },
              { label: "Peças pra separar", valor: lista.pecas },
              { label: "SKUs diferentes", valor: lista.linhas.length },
            ]}
          />
          {montado.bloqueios.length > 0 && (
            <div className="alerta alerta-bad">
              <b>Pare e confira antes de imprimir</b>
              {montado.bloqueios.map((e) => (
                <div key={`${e.pagina}-${e.pedido}`}>
                  Pedido {e.pedido || "?"}: {e.problema || `o rastreio da etiqueta (${e.rastreio}) não é o que a Shopee mostra pra esse pedido (${shopee?.info?.get(e.pedido)?.rastreio})`}.
                </div>
              ))}
              <label className="check-inline" style={{ marginTop: 6 }}>
                <input type="checkbox" checked={mesmoAssim} onChange={(ev) => setMesmoAssim(ev.target.checked)} /> Conferi no site — gerar mesmo assim
              </label>
            </div>
          )}
          {nVerificar > 0 && (
            <div className="alerta alerta-warn">
              <b>
                {nVerificar} {nVerificar === 1 ? "etiqueta sai" : "etiquetas saem"} com “Verificar itens”
              </b>
              {montado.naoAchados.length > 0 && <> Pedidos {listaCurta(montado.naoAchados)} não estão {shopee ? "no arquivo da Shopee nem " : ""}nos pedidos importados — {shopee ? "exporte de novo os pedidos a enviar" : "suba o arquivo da Shopee (passo 2)"} ou confira no site.</>}
              {montado.divergentes.length > 0 && <> Em {listaCurta(montado.divergentes)} a Shopee e a Olist mostram itens diferentes — confira no site.</>}
              {montado.semPedido > 0 && <> Em {montado.semPedido} não consegui ler o nº do pedido.</>}
            </div>
          )}
          {montado.repetidos.length > 0 && (
            <div className="alerta alerta-warn">
              <b>Etiqueta repetida no PDF:</b> {listaCurta(montado.repetidos)} — vai sair duas vezes. Confira se não gerou o mesmo pedido duas vezes na Olist.
            </div>
          )}
          <ConferirSku lista={montado.aConferir} itens={itens} vinculos={vinculos} setVinculos={setVinculos} onToast={onToast} />
          <TextoCurtoEtiqueta lista={naoCabem} curtos={curtos} setCurtos={setCurtos} onToast={onToast} />
          {confOlist && (
            <div className="panel">
              <h3>
                Conferência com a Olist{shopee ? " e a Shopee" : ""}
                <Ajuda texto="A Olist é a base: Faturado = nota pronta e falta imprimir a etiqueta; Preparando envio = nota pendente; Pronto para envio = etiqueta já impressa. A situação vem do último arquivo de pedidos importado em Atualizar dados — o mesmo de sempre, sem exportar de novo." />
              </h3>
              {!ultimaOlist ? (
                <div className="alerta alerta-warn">Nenhum arquivo de pedidos da Olist importado ainda — importe em Atualizar dados pra conferir.</div>
              ) : !olistDeHoje ? (
                <div className="alerta alerta-warn">
                  Os pedidos da Olist foram importados em {dhm(ultimaOlist)} — a situação pode estar velha. Importe o arquivo de hoje em Atualizar dados antes de imprimir.
                </div>
              ) : (
                <small className="hint">Situação da Olist do arquivo importado hoje às {dhm(ultimaOlist).slice(6)}.</small>
              )}
              <Kpis
                itens={[
                  { label: `Faturados na Olist${confOlist.plataformas.length === 1 ? ` (${confOlist.plataformas[0]})` : ""}`, valor: confOlist.faturados.length },
                  { label: "Etiquetas no PDF", valor: montado.total, tom: confOlist.faltamEtiqueta.length ? "warn" : undefined },
                  shopee && { label: "A enviar na Shopee", valor: shopee.pedidos },
                ]}
              />
              <ul className="lista-simples">
                {confOlist.faltamEtiqueta.length > 0 && (
                  <li>
                    <span className="st st-atencao">⚠ faltou etiqueta</span> {confOlist.faltamEtiqueta.length} faturados na Olist sem etiqueta neste PDF: {listaCurta(confOlist.faltamEtiqueta)} — na Olist, gere a etiqueta deles (filtro Faturado) e suba o PDF junto.
                  </li>
                )}
                {confOlist.reimpressao.length > 0 && (
                  <li>
                    <span className="st st-info">já impresso</span> {listaCurta(confOlist.reimpressao)} já estão em “Pronto para envio” na Olist — é reimpressão?
                  </li>
                )}
                {confOlist.jaEnviado.length > 0 && (
                  <li>
                    <span className="st st-atencao">⚠ já enviado</span> {listaCurta(confOlist.jaEnviado)} já estão como Enviado na Olist.
                  </li>
                )}
                {confOlist.notaPendente.length > 0 && (
                  <li>
                    <span className="st st-info">nota pendente</span> {confOlist.notaPendente.length} em “Preparando envio” (nota fiscal pendente — ainda sem etiqueta): {listaCurta(confOlist.notaPendente)} — emita a nota na Olist pra eles entrarem no próximo lote (na Shopee aparecem como “Em aberto”).
                  </li>
                )}
                {ultimaOlist && confOlist.foraDaOlist.length > 0 && (
                  <li>
                    <span className="st st-atencao">⚠ fora da Olist</span> {listaCurta(confOlist.foraDaOlist)} estão no PDF mas não nos pedidos importados — importe o arquivo de hoje.
                  </li>
                )}
                {confOlist.aguardando?.length > 0 && (
                  <li>
                    <span className="st st-info">aguardando a Shopee</span> {confOlist.aguardando.length} “Em processamento” na Shopee: {listaCurta(confOlist.aguardando)} — a Shopee ainda não liberou a etiqueta (costuma liberar 24h depois do pedido). Não falta nada seu: eles entram no próximo lote.
                  </li>
                )}
                {naShopeeSemEtiqueta.length > 0 && (
                  <li>
                    <span className="st st-atencao">⚠ sem etiqueta</span> {naShopeeSemEtiqueta.length} a enviar na Shopee sem etiqueta neste PDF: {listaCurta(naShopeeSemEtiqueta)} — veja na Olist em que situação eles estão (nota pendente? faltou gerar a etiqueta?).
                  </li>
                )}
                {ultimaOlist && confOlist.shopeeForaOlist.length > 0 && (
                  <li>
                    <span className="st st-atencao">⚠ só na Shopee</span> {listaCurta(confOlist.shopeeForaOlist)} estão a enviar na Shopee e não aparecem na Olist — a Olist ainda não puxou esses pedidos: confira a integração na Olist, depois exporte e importe os pedidos de novo.
                  </li>
                )}
                {!confOlist.faltamEtiqueta.length && !confOlist.aguardando?.length && !naShopeeSemEtiqueta.length && !confOlist.reimpressao.length && !confOlist.jaEnviado.length && !confOlist.foraDaOlist.length && !confOlist.shopeeForaOlist.length && (
                  <li>
                    <span className="st st-oportunidade">✓</span> Tudo que está faturado na Olist tem etiqueta neste PDF.
                  </li>
                )}
              </ul>
            </div>
          )}
          {montado.semCadastro.length > 0 && (
            <div className="alerta alerta-info">
              <b>SKU sem cadastro no app:</b> {montado.semCadastro.join(", ")} — sai o SKU com o nome da Shopee e 1 peça por unidade. Diga qual produto é no quadro “Qual produto é?” e o app aprende.
            </div>
          )}
          <div className="panel">
            <h3>3 · Conferir e imprimir</h3>
            <div className="toolbar" style={{ flexWrap: "wrap", gap: 12 }}>
              <Saida valor={saida} onChange={setSaida} nome="saida-etq" />
              <button className="btn primary" disabled={gerando || bloqueado || !aImprimir.length} onClick={gerar} title={bloqueado ? "Confira os pedidos em vermelho acima" : undefined}>
                {gerando ? "Gerando…" : `Gerar e imprimir (${aImprimir.length})`}
              </button>
            </div>
            {jaImpressas.length > 0 && (
              <div className={`alerta ${incluirJa ? "alerta-warn" : "alerta-info"}`}>
                <b>
                  {jaImpressas.length} {jaImpressas.length === 1 ? "etiqueta já foi impressa" : "etiquetas já foram impressas"}
                </b>{" "}
                e o pedido ainda não saiu — {incluirJa ? "vão sair de novo neste PDF." : "ficaram de fora pra não imprimir duas vezes (lista embaixo)."}{" "}
                <label className="check-inline">
                  <input type="checkbox" checked={incluirJa} onChange={(ev) => setIncluirJa(ev.target.checked)} /> imprimir de novo também
                </label>
              </div>
            )}
            {!novas.length && !incluirJa && <div className="alerta alerta-info">Todas as etiquetas deste PDF já foram impressas — nada novo pra imprimir.</div>}
            <small className="hint">Na impressora de etiqueta, imprima em 100% (tamanho real), papel 10×15. As etiquetas saem na ordem da data limite de despacho (a que vence primeiro em cima).</small>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>#</th>
                    <th>Pedido</th>
                    <th>Desp.</th>
                    <th>Itens</th>
                    <th className="num">Peças</th>
                    <th>Conferido</th>
                  </tr>
                </thead>
                <tbody>
                  {[...novas.map((e, i) => ({ e, i }))]
                    .sort((a, b) => Number(!a.e.verificar.length) - Number(!b.e.verificar.length) || a.i - b.i)
                    .map(({ e, i }) => {
                      const c = conferenciaDaLinha(e, conf(e));
                      return (
                        <tr key={`${e.pagina}-${i}`}>
                          <td>{i + 1}</td>
                          <td>{e.pedido || <span className="muted">não lido</span>}</td>
                          <td>{ddmm(e.prazo)}</td>
                          <td style={{ whiteSpace: "normal" }}>
                            {e.achado
                              ? e.linhas.map((l, j) => (
                                  <div key={j}>
                                    <b>
                                      {l.qtd}× {l.sku}
                                    </b>{" "}
                                    <span className="muted">· {l.nome}</span>
                                  </div>
                                ))
                              : "—"}
                          </td>
                          <td className="num">{e.achado ? e.pecas : "—"}</td>
                          <td>
                            <span className={c.cls}>{c.t}</span>
                            {e.linhas.some((l) => l.perguntar) && <div className="muted">⚠ confirmar o produto (acima)</div>}
                          </td>
                        </tr>
                      );
                    })}
                </tbody>
              </table>
            </div>
          </div>
          {jaImpressas.length > 0 && (
            <div className="panel">
              <h3>
                Já impressas — pedido ainda não saiu ({jaImpressas.length})
                <Ajuda texto="Estes pedidos estão no PDF, mas a etiqueta já foi impressa antes e o pedido ainda não apareceu como Enviado. Ficam fora do PDF novo pra você não imprimir duas vezes. Perdeu a etiqueta? Marque “imprimir de novo também” acima ou use “reimprimir” em Guardadas." />
              </h3>
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Pedido</th>
                      <th>Desp.</th>
                      <th>Itens</th>
                      <th className="num">Peças</th>
                      <th>Impressa em</th>
                    </tr>
                  </thead>
                  <tbody>
                    {jaImpressas.map((e, i) => (
                      <tr key={`ja-${e.pagina}-${i}`} className="muted">
                        <td>{e.pedido}</td>
                        <td>{ddmm(e.prazo)}</td>
                        <td style={{ whiteSpace: "normal" }}>{e.achado ? e.linhas.map((l) => `${l.qtd}× ${l.sku}`).join(" · ") : "—"}</td>
                        <td className="num">{e.achado ? e.pecas : "—"}</td>
                        <td>{dhm(impressasEm.get(e.pedido))}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}

      <Guardadas exp={exp} lojaId={lojaId} onToast={onToast} />
    </>
  );
}

// ------------------------------------------------------------ Guardadas (7 dias)
function Guardadas({ exp, lojaId, onToast }) {
  const [sel, setSel] = useState(() => new Set());
  const [saida, setSaida] = useState("etiquetas");
  const [noAparelho, setNoAparelho] = useState(() => new Set());
  const [apagar, setApagar] = useState(null);
  const [gerando, setGerando] = useState(false);
  const [busca, setBusca] = useState("");
  const todas = useMemo(() => [...exp.linhas].sort((a, b) => String(b.impresso_em || b.criado_em).localeCompare(String(a.impresso_em || a.criado_em))), [exp.linhas]);
  const linhas = useMemo(() => {
    const b = busca.trim().toUpperCase();
    if (!b) return todas;
    return todas.filter((g) => String(g.pedido).toUpperCase().includes(b) || String(g.rastreio || "").toUpperCase().includes(b) || (g.itens || []).some((l) => String(l.sku).toUpperCase().includes(b) || String(l.nome).toUpperCase().includes(b)));
  }, [todas, busca]);
  const chaveLista = todas.map((g) => g.pedido).join(",");
  useEffect(() => {
    let vivo = true;
    lerDoAparelho(lojaId, chaveLista ? chaveLista.split(",") : []).then((m) => vivo && setNoAparelho(new Set(m.keys())));
    return () => {
      vivo = false;
    };
  }, [lojaId, chaveLista]);

  if (!exp.disponivel)
    return (
      <div className="panel">
        <h3>Guardadas pra reimprimir</h3>
        <div className="alerta alerta-warn">Rode o supabase/schema_v76.sql no Supabase pra guardar as etiquetas por {DIAS_GUARDA} dias e reimprimir sem subir tudo de novo.</div>
      </div>
    );
  if (!todas.length) return null;

  const escolhidas = linhas.filter((g) => sel.has(g.id));
  const alvo = escolhidas.length ? escolhidas : linhas;
  const trocar = (id) =>
    setSel((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  async function reimprimir(alvo) {
    setGerando(true);
    try {
      const m = await lerDoAparelho(lojaId, alvo.map((g) => g.pedido));
      const montadas = alvo
        .map((g) => ({ ...etiquetaDaGuardada(g), bytes: m.get(g.pedido) }))
        .sort((a, b) => (a.prazo || "9999").localeCompare(b.prazo || "9999"));
      const semDesenho = montadas.filter((x) => !x.bytes);
      if (saida !== "lista" && semDesenho.length) {
        onToast?.(`${semDesenho.length === montadas.length ? "Nenhuma etiqueta" : `${semDesenho.length} etiquetas`} deste lote não estão neste aparelho (foram impressas em outro ou o navegador limpou). Suba o PDF de novo no passo 1.`);
        if (semDesenho.length === montadas.length) return;
      }
      if (saida !== "lista") {
        const { pdfEtiquetas, baixarPdf } = await import("../lib/gerarEtiquetas.js");
        baixarPdf(await pdfEtiquetas(null, montadas.filter((x) => x.bytes)), `etiquetas-10x15-${hojeSP()}-reimpressao.pdf`);
      }
      if (saida !== "etiquetas") {
        const { pdfLista, baixarPdf } = await import("../lib/gerarEtiquetas.js");
        baixarPdf(await pdfLista(montadas, { data: dm(hojeSP()), hoje: hojeSP() }), `lista-separacao-${hojeSP()}-reimpressao.pdf`);
      }
      await marcarReimpressas(alvo.map((g) => g.id));
    } catch (e) {
      onToast?.(`Não consegui gerar (${e.message}).`);
    } finally {
      setGerando(false);
    }
  }

  return (
    <div className="panel">
      <h3>
        Guardadas pra reimprimir ({todas.length})
        <Ajuda texto={`Ficam ${DIAS_GUARDA} dias ou até o pedido aparecer como Enviado nos pedidos importados — aí somem sozinhas. No banco ficam só o nº do pedido e os itens; o desenho da etiqueta (com nome e endereço) fica só neste aparelho.`} />
      </h3>
      <div className="toolbar" style={{ flexWrap: "wrap", gap: 12 }}>
        <Saida valor={saida} onChange={setSaida} nome="saida-reimp" />
        <button className="btn" disabled={gerando || !alvo.length} onClick={() => reimprimir(alvo)}>
          {gerando ? "Gerando…" : escolhidas.length ? `Reimprimir ${escolhidas.length} ${escolhidas.length === 1 ? "selecionada" : "selecionadas"}` : busca.trim() ? `Reimprimir as ${linhas.length} da busca` : "Reimprimir todas"}
        </button>
        <input className="busca" placeholder="Buscar pedido, rastreio ou SKU" value={busca} onChange={(e) => setBusca(e.target.value)} style={{ minWidth: 220 }} />
        {escolhidas.length > 0 && (
          <button className="link-btn" onClick={() => setSel(new Set())}>
            limpar seleção
          </button>
        )}
      </div>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th />
              <th>Pedido</th>
              <th>Desp.</th>
              <th>Itens</th>
              <th className="num">Peças</th>
              <th>Impressa</th>
              <th>Etiqueta neste aparelho</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {linhas.map((g) => {
              const e = etiquetaDaGuardada(g);
              return (
                <tr key={g.id}>
                  <td>
                    <input type="checkbox" checked={sel.has(g.id)} onChange={() => trocar(g.id)} aria-label={`selecionar ${g.pedido}`} />
                  </td>
                  <td>{g.pedido}</td>
                  <td>{ddmm(g.prazo)}</td>
                  <td style={{ whiteSpace: "normal" }}>
                    {e.achado
                      ? e.linhas.map((l, j) => (
                          <div key={j}>
                            <b>
                              {l.qtd}× {l.sku}
                            </b>{" "}
                            <span className="muted">· {l.nome}</span>
                          </div>
                        ))
                      : <span className="st st-atencao">⚠ verificar itens</span>}
                  </td>
                  <td className="num">{e.achado ? e.pecas : "—"}</td>
                  <td>{dhm(g.impresso_em || g.criado_em)}</td>
                  <td>{noAparelho.has(g.pedido) ? "✓" : <span className="muted">— suba o PDF de novo</span>}</td>
                  <td>
                    <button className="link-btn" disabled={gerando} onClick={() => reimprimir([g])}>
                      reimprimir
                    </button>{" "}
                    <button className="link-btn" title="Tirar da lista" onClick={() => setApagar(g)}>
                      ×
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {apagar && (
        <ConfirmDialog
          titulo={`Tirar o pedido ${apagar.pedido} da lista?`}
          mensagem="Sai daqui e deste aparelho. O pedido na Shopee/Olist não muda."
          confirmarLabel="Tirar"
          onConfirm={async () => {
            await apagarEtiquetas([apagar.id]);
            await apagarDoAparelho(lojaId, [apagar.pedido]);
            setApagar(null);
          }}
          onCancel={() => setApagar(null)}
        />
      )}
    </div>
  );
}
