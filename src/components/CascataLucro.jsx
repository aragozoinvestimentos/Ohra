import { Fragment, useMemo, useState } from "react";
import { useLoja } from "../lib/LojaContext.jsx";
import { useCatalogo } from "../hooks/useCatalogo.js";
import { useLancamentosCaixa } from "../hooks/useLancamentosCaixa.js";
import { ACERTO_FALHAS_DESDE, reservaManutencao } from "../lib/acertos.js";
import { LINHAS_CASCATA, cascataDoPeriodo, fraseDoResultado, variacaoSegura } from "../lib/resumoLoja.js";
import { baixarCsvRelatorio, imprimirRelatorio, relatorioDoPeriodo } from "../lib/relatorios.js";
import { BRL, PCT } from "../lib/format.js";
import Ajuda from "./Ajuda.jsx";
import CanalTag from "./CanalTag.jsx";
import Kpis from "./Kpis.jsx";
import ConfirmDialog from "./ConfirmDialog.jsx";
import { conferenciaRepasse } from "../lib/repasseReal.js";
import { congeladoDisponivel, recalcularPeriodo } from "../lib/congelarAcoes.js";
import { resultadoPorOrigem } from "../lib/origemVendas.js";

// Dinheiro → Resultado → "Do faturamento ao lucro" (28/10/2026, enxuta pela prévia):
// 8 linhas com % do faturado e o período anterior; cheio/descontos/devoluções numa linha
// pequena; canais recolhidos; o detalhe vai pro relatório (2 folhas, lib/relatorios.js →
// relatorioDoPeriodo). Conta ÚNICA em lib/resumoLoja.js (cascataDoPeriodo).
const NOMES_MES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const fimDoMes = (mes) => {
  const [a, m] = mes.split("-").map(Number);
  return `${mes}-${String(new Date(a, m, 0).getDate()).padStart(2, "0")}`;
};
const mesesAtras = (mes, n) => {
  const [a, m] = mes.split("-").map(Number);
  const d = new Date(a, m - 1 - n, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
};
const somarDias = (iso, n) => {
  const d = new Date(`${iso}T12:00:00`);
  d.setDate(d.getDate() + n);
  return d.toISOString().slice(0, 10);
};
const diasEntre = (a, b) => Math.round((new Date(`${b}T12:00:00`) - new Date(`${a}T12:00:00`)) / 86400000);
const PERIODOS = [
  { k: "mes", rot: "Mês" },
  { k: "3m", rot: "3 meses" },
  { k: "ano", rot: "Ano" },
  { k: "tudo", rot: "Desde o início" },
];
const dmy = (iso) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;

export default function CascataLucro({ pedidos, linhasAds, mes, hoje, anuncioDoPedido }) {
  const { lojas, lojaId } = useLoja();
  const nomeLoja = (lojas || []).find((l) => l.id === lojaId)?.nome || "loja";
  const { lancamentos } = useLancamentosCaixa();
  const cat = useCatalogo();
  const [per, setPer] = useState("mes");
  const [verCanais, setVerCanais] = useState(false);
  const [aberta, setAberta] = useState(null); // linha da tabela com o detalhe aberto
  const p = useMemo(() => {
    const ateM = fimDoMes(mes) < hoje ? fimDoMes(mes) : hoje;
    if (per === "mes") {
      const ma = mesesAtras(mes, 1);
      return { de: `${mes}-01`, ate: ateM, titulo: `Fechamento de ${NOMES_MES[Number(mes.slice(5, 7)) - 1]} de ${mes.slice(0, 4)}`, aberto: ateM < fimDoMes(mes), deA: `${ma}-01`, ateA: fimDoMes(ma), rotA: NOMES_MES[Number(ma.slice(5, 7)) - 1] };
    }
    let de = `${mesesAtras(mes, 2)}-01`;
    let ate = ateM;
    let titulo = "Últimos 3 meses";
    if (per === "ano") [de, ate, titulo] = [`${hoje.slice(0, 4)}-01-01`, hoje, `Ano de ${hoje.slice(0, 4)}`];
    if (per === "tudo") {
      const datas = (pedidos || []).filter((x) => x.valido).map((x) => String(x.data).slice(0, 10)).sort();
      [de, ate, titulo] = [datas[0] || `${hoje.slice(0, 7)}-01`, hoje, "Desde o início"];
    }
    // período anterior do mesmo tamanho
    const n = diasEntre(de, ate) + 1;
    return { de, ate, titulo, deA: somarDias(de, -n), ateA: somarDias(de, -1), rotA: "o período antes" };
  }, [per, mes, hoje, pedidos]);
  const c = useMemo(() => cascataDoPeriodo({ pedidos, linhasAds, lancamentos: lancamentos || [], de: p.de, ate: p.ate }), [pedidos, linhasAds, lancamentos, p.de, p.ate]);
  const a = useMemo(() => cascataDoPeriodo({ pedidos, linhasAds, lancamentos: lancamentos || [], de: p.deA, ate: p.ateA }), [pedidos, linhasAds, lancamentos, p.deA, p.ateA]);
  const t = c.total;
  const ta = a.total;
  const valor = (x, l) => (x[l.k] == null ? "—" : l.acerto ? `${x[l.k] > 0 ? "+" : ""}${BRL(x[l.k])}` : BRL(l.menos && x[l.k] ? -x[l.k] : x[l.k]));
  const perc = (x, l) => (x[l.k] == null || !(x.pago > 0) ? "" : PCT(x[l.k] / x.pago));
  const variacao = (l) => (p.aberto ? null : variacaoSegura(t[l.k], ta[l.k], ta.pago)); // mês pela metade × mês inteiro: sem %
  // Os 4 números de cima e a frase saem da MESMA conta da tabela (31/10/2026).
  const final = t.liquido != null ? t.liquido : t.depoisAds;
  const rotulo = per === "mes" ? `${NOMES_MES[Number(mes.slice(5, 7)) - 1].replace(/^./, (x) => x.toUpperCase())}${p.aberto ? ` (até ${p.ate.slice(8, 10)}/${p.ate.slice(5, 7)})` : ""}` : p.titulo;
  const frase = fraseDoResultado(t, rotulo);
  const guardado = guardadoNoCaixa(c.detalhe);
  const [recalc, setRecalc] = useState(null); // null | "confirmar" | "gravando" | texto

  const ctx = () => {
    const nomeDe = (k) => (String(k).startsWith("p:") ? (cat.produtos || []).find((x) => x.id === k.slice(2))?.nome : (cat.kits || []).find((x) => x.id === String(k).slice(2))?.nome);
    return { pedidos, linhasAds, lancamentos: lancamentos || [], hoje, nomeDe };
  };
  const relatorio = () => relatorioDoPeriodo(ctx(), p);
  const partes = t.pago > 0
    ? [
        ["plataformas", t.taxas, "#8a7f75"],
        ["impostos", t.imposto, "#a69a8d"],
        ["custo", t.custo, "#5c6f7d"],
        ["Ads", t.ads, "#b98a2c"],
        ["fixas", t.fixas || 0, "#7a6a9a"],
        ["sobrou", Math.max(0, t.liquido || 0), "#c25a26"],
      ].map(([rot, v, cor]) => ({ rot, v: (100 * v) / t.pago, cor })).filter((x) => x.v >= 0.5)
    : [];

  return (
    <>
    {t.pago > 0 && (
      <Kpis
        itens={[
          { label: "Faturado", valor: BRL(t.pago), sub: `${t.nPedidos} pedidos · ${t.un} un.` },
          { label: "Lucro bruto", valor: BRL(t.lucroBruto), tom: t.lucroBruto < 0 ? "bad" : undefined, sub: "depois de taxas, impostos e custo" },
          { label: "Ads", valor: BRL(t.ads), sub: t.pago > 0 ? `${PCT(t.ads / t.pago)} do faturado` : null },
          { label: final >= 0 ? "Sobrou pra você" : "Faltou", valor: BRL(final), tom: final > 0 ? "good" : final < 0 ? "bad" : undefined, sub: t.liquido != null ? `depois do Ads e das contas fixas (${BRL(t.fixas)})` : "depois do Ads" },
        ]}
      />
    )}
    {frase && (
      <div className={`frase-resultado${frase.tom ? ` frase-${frase.tom}` : ""}`}>
        <b>{frase.titulo}.</b> {frase.texto}
        {guardado.total >= 1 && (
          <div className="muted-cel" style={{ marginTop: 4 }}>
            Desse custo, {BRL(guardado.total)} não saíram do caixa: {guardado.partes.join(" · ")} — ficam guardados pra quando precisar (detalhe em "− Custo dos produtos").
          </div>
        )}
        {c.detalhe.equipamento?.total > 0 && (
          <div className="muted-cel" style={{ marginTop: 4 }}>
            Parcelas da impressora/equipamento no período: {BRL(c.detalhe.equipamento.total)} — não entram em "Contas fixas" porque a impressora já está no custo de cada peça como máquina ({BRL(c.detalhe.partes?.maquina || 0)} nas vendas do período). No caixa, a parcela sai inteira.
          </div>
        )}
      </div>
    )}
    <div className="panel">
      <h3>
        Do faturamento ao lucro
        <Ajuda texto="Pelos pedidos importados. Cada venda guarda o custo e as taxas do dia em que entrou no app (mudar o cadastro vale só pras vendas novas). Plataformas = comissão + taxa fixa. Impostos = o imposto (%) de cada canal (MEI = 0; o DAS do MEI entra em Contas fixas). Ads = a mesma conta do teto. Contas fixas = as recorrentes de saída do Caixa (sem Ads, filamento e mercadoria, que já estão nas outras linhas)." />
      </h3>
      <div className="toolbar" style={{ gap: 6 }}>
        <div className="subabas" style={{ marginBottom: 0 }}>
          {PERIODOS.map((x) => (
            <button key={x.k} type="button" className={`btn${per === x.k ? " primary" : ""}`} onClick={() => setPer(x.k)}>
              {x.rot}
            </button>
          ))}
        </div>
        <span className="muted-cel">
          {dmy(p.de)} a {dmy(p.ate)} · {t.nPedidos} pedidos · custo e taxas do dia em que cada venda entrou
          {c.detalhe.nAoVivo > 0 && ` (${c.detalhe.nAoVivo} ainda com o custo de hoje)`}
        </span>
        {congeladoDisponivel() && c.detalhe.nVendas > 0 && (
          <button type="button" className="link-btn" onClick={() => setRecalc("confirmar")} disabled={recalc === "gravando"}>
            {recalc === "gravando" ? "recalculando…" : "recalcular com o custo de hoje"}
          </button>
        )}
        {typeof recalc === "string" && !["confirmar", "gravando"].includes(recalc) && <span className="muted-cel">{recalc}</span>}
      </div>
      <div className="table-wrap">
        <table className="cascata">
          <thead>
            <tr>
              <th>Conta</th>
              <th className="num">Valor</th>
              <th className="num">% do faturado</th>
              <th className="num">{p.rotA === "o período antes" ? "Período antes" : p.rotA.charAt(0).toUpperCase() + p.rotA.slice(1)}{p.aberto ? " (inteiro)" : ""}</th>
            </tr>
          </thead>
          <tbody>
            {LINHAS_CASCATA.map((l) => {
              if (l.acerto && t[l.k] == null && ta[l.k] == null) return null;
              if (l.seTiver && !t[l.k] && !ta[l.k]) return null;
              const v = variacao(l);
              const abre = aberta === l.k;
              return (
                <Fragment key={l.k}>
                <tr className={`${l.total ? "cascata-total" : ""}${l.forte ? " cascata-forte" : ""} cascata-clica`} onClick={() => setAberta(abre ? null : l.k)} title="Clique pra ver de onde vem">
                  <td>
                    <span className="cascata-seta">{abre ? "▾" : "▸"}</span> {l.rot}
                    {l.k === "pago" && t.bruto > 0 && (
                      <div className="muted-cel" style={{ fontWeight: 500 }}>
                        cheio {BRL(t.bruto)} − descontos {BRL(t.descontos)} (promo, cupom, rampa)
                        {" · "}
                        {t.devolvido > 0 ? `devolvido ${BRL(t.devolvido)} (${t.nDevolvidos} pedido${t.nDevolvidos === 1 ? "" : "s"}, já fora)` : "nenhuma devolução no período"}
                      </div>
                    )}
                  </td>
                  <td className={`num${l.total && t[l.k] < 0 ? " neg" : ""}`}>{valor(t, l)}</td>
                  <td className="num muted-cel">{perc(t, l)}</td>
                  <td className="num muted-cel">
                    {ta.pago > 0 ? valor(ta, l) : "—"}
                    {l.forte && v != null && <span style={{ marginLeft: 6, color: v >= 0 ? "var(--good)" : "var(--bad)" }}>{`${v >= 0 ? "↑" : "↓"} ${Math.abs(Math.round(v * 100))}%`}</span>}
                  </td>
                </tr>
                {abre && (
                  <tr className="linha-detalhe">
                    <td colSpan={4}>
                      <DetalheLinha k={l.k} t={t} d={c.detalhe} />
                      {l.k === "taxas" && <ConferenciaRepasse pedidos={pedidos} de={p.de} ate={p.ate} />}
                    </td>
                  </tr>
                )}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
      {partes.length > 0 && (
        <div className="barra-cem" role="img" aria-label={`De cada R$ 100 faturados: ${partes.map((x) => `${Math.round(x.v)} ${x.rot}`).join(", ")}`}>
          {partes.map((x) => (
            <span key={x.rot} style={{ flex: x.v, background: x.cor }}>
              {x.v >= 7 ? `${x.rot} ${Math.round(x.v)}` : Math.round(x.v)}
            </span>
          ))}
        </div>
      )}
      <div className="toolbar" style={{ gap: 8, marginTop: 8 }}>
        <button type="button" className="btn primary btn-mini" onClick={() => imprimirRelatorio(relatorio(), nomeLoja)}>
          Gerar relatório (PDF)
        </button>
        <button type="button" className="btn btn-mini" onClick={() => baixarCsvRelatorio(relatorio(), `faturamento-ao-lucro-${p.de}-${p.ate}.csv`)}>
          Baixar CSV
        </button>
        {c.canais.length > 1 && (
          <button type="button" className="link-btn" style={{ margin: 0 }} onClick={() => setVerCanais(!verCanais)}>
            {verCanais ? "esconder canais ▾" : "ver por canal ▸"}
          </button>
        )}
      </div>
      {verCanais && (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Canal</th>
                <th className="num">Faturado</th>
                <th className="num">Lucro bruto</th>
                <th className="num">Ads</th>
                <th className="num">Depois do Ads</th>
                <th className="num">Margem</th>
              </tr>
            </thead>
            <tbody>
              {c.canais.map((k) => (
                <tr key={k.nome}>
                  <td>{k.canal ? <CanalTag canal={k.canal} /> : k.nome}</td>
                  <td className="num">{BRL(k.pago)}</td>
                  <td className="num">{BRL(k.lucroBruto)}</td>
                  <td className="num">{BRL(k.ads)}</td>
                  <td className="num">{BRL(k.depoisAds)}</td>
                  <td className="num">{k.pago > 0 ? PCT(k.depoisAds / k.pago) : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="hint">As contas fixas não se dividem por canal; entram só no total.</p>
        </div>
      )}
      <ResultadoPorOrigem pedidos={pedidos} linhasAds={linhasAds} lancamentos={lancamentos} anuncioDoPedido={anuncioDoPedido} de={p.de} ate={p.ate} />
      <ReservaManutencaoBloco pedidos={pedidos} lancamentos={lancamentos} />
      {t.semFixas && t.pago > 0 && <p className="hint">Nenhuma conta fixa cadastrada neste período (Dinheiro → Contas a pagar) — "Sobrou pra você" fica igual ao "depois do Ads".</p>}
      {t.semCusto > 0 && <p className="hint">{t.semCusto} item(ns) sem produto ligado (SKU não cadastrado) entram no faturado, mas sem custo.</p>}
    </div>
    {recalc === "confirmar" && (
      <ConfirmDialog
        titulo="Recalcular com o custo de hoje?"
        mensagem={`As ${c.detalhe.nVendas} vendas de ${dmy(p.de)} a ${dmy(p.ate)} passam a usar o custo e as taxas de HOJE — o resultado guardado de cada uma é trocado. Use só se o custo estava errado no cadastro (ex.: esqueceu um consumível). Mudança de verdade (filamento mais caro, taxa nova) deve valer só daqui pra frente — aí não recalcule.`}
        confirmarLabel="Recalcular"
        onConfirm={async () => {
          setRecalc("gravando");
          const r = await recalcularPeriodo(p.de, p.ate);
          setRecalc(r.ok ? `✓ ${r.n} vendas recalculadas` : r.semSql ? "rode o SQL v77 no Supabase" : "não deu pra recalcular agora");
        }}
        onCancel={() => setRecalc(null)}
      />
    )}
    </>
  );
}

// Detalhe de cada linha da tabela "Do faturamento ao lucro" (07/12/2026) — só mostra
// de onde vem o número; a conta é a mesma (cascataDoPeriodo).
const COL_ITEM = { pago: "pago", taxas: "taxas", afiliados: "afiliados", imposto: "imposto", custo: "custo", lucroBruto: "lucro" };
// Taxa REAL da Shopee pelo Extrato do Meu Saldo (08/12/2026): pedidos liberados usam o
// que caiu de verdade; os outros continuam pela taxa oficial.
function ConferenciaRepasse({ pedidos, de, ate }) {
  const [ver, setVer] = useState(false);
  const r = useMemo(() => conferenciaRepasse(pedidos, { de, ate }), [pedidos, de, ate]);
  if (!r.pedidos) return <div className="muted-cel" style={{ marginTop: 6 }}>Shopee: nenhum pedido deste período com o valor real do Extrato do Meu Saldo ainda — vale a taxa oficial. Importe o extrato em Atualizar dados.</div>;
  return (
    <div style={{ marginTop: 8 }}>
      <div>
        <b>Shopee pelo extrato:</b> {r.pedidos} pedidos com o valor que caiu de verdade — recebeu {BRL(r.real)} de {BRL(r.pago)} pagos
        {r.afiliado > 0 ? <> (afiliado {BRL(r.afiliado)} já descontado pela Shopee)</> : null}. Taxa real da Shopee: {BRL(r.taxaReal)}{r.taxaPct != null ? ` (${String(r.taxaPct).replace(".", ",")}% do pago)` : ""}.{" "}
        Pela taxa oficial o app estimava {BRL(r.estimado - r.afiliado)}: {r.dif >= 0 ? `caiu ${BRL(r.dif)} a mais` : `caiu ${BRL(-r.dif)} a menos`}.{" "}
        <button className="link-btn" onClick={() => setVer(!ver)}>{ver ? "esconder pedidos" : "ver pedidos"}</button>
      </div>
      {ver && (
        <table className="tabela-mini" style={{ marginTop: 6 }}>
          <thead><tr><th>Pedido</th><th className="num">Pago</th><th className="num">Estimado</th><th className="num">Real</th><th className="num">Diferença</th></tr></thead>
          <tbody>
            {r.lista.slice(0, 20).map((x) => (
              <tr key={x.pedido}>
                <td>{x.pedido} <span className="muted-cel">{x.data.slice(8, 10)}/{x.data.slice(5, 7)}</span></td>
                <td className="num">{BRL(x.pago)}</td>
                <td className="num">{BRL(x.estimado - x.afiliado)}</td>
                <td className="num">{BRL(x.real)}</td>
                <td className="num">{BRL(x.dif)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

function DetalheLinha({ k, t, d }) {
  const [todos, setTodos] = useState(false);
  if (!d) return null;
  if (k === "fixas") {
    const eq = d.equipamento?.total > 0 ? <div className="muted-cel" style={{ marginTop: 4 }}>Fora daqui: parcelas da impressora/equipamento {BRL(d.equipamento.total)} ({d.equipamento.itens.map((x) => x.descricao).join(" · ")}) — já descontadas no custo como máquina ({BRL(d.partes?.maquina || 0)}).</div> : null;
    if (!d.fixas.length) return <>{eq}<div className="muted-cel">Nenhuma conta fixa nem parcela neste período (Dinheiro → Lançamentos e contas → Contas a pagar).</div></>;
    return (
      <>
      <table className="tabela-mini">
        <tbody>
          {d.fixas.map((f, i) => (
            <tr key={i}>
              <td>{f.descricao}{f.parcela ? <span className="muted-cel"> · parcela</span> : <span className="muted-cel"> · recorrente</span>}</td>
              <td className="muted-cel">{f.mes ? `${f.mes.slice(5, 7)}/${f.mes.slice(0, 4)}` : ""}</td>
              <td className="num">{BRL(f.valor)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {eq}
      </>
    );
  }
  if (k === "ads") {
    if (!d.ads.length) return <div className="muted-cel">Nenhum gasto de Ads no período (pelos CSVs importados).</div>;
    return (
      <table className="tabela-mini">
        <tbody>
          {d.ads.map((a, i) => (
            <tr key={i}>
              <td>{a.nome} <span className="muted-cel">{a.canal}</span></td>
              <td className="num">{BRL(a.gasto)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    );
  }
  if (k === "acertoFalhas") {
    const f = d.falhas;
    if (!f) return <div className="muted-cel">O acerto das falhas começa em {ACERTO_FALHAS_DESDE.slice(8, 10)}/{ACERTO_FALHAS_DESDE.slice(5, 7)}/{ACERTO_FALHAS_DESDE.slice(0, 4)} (desde então só a falha é lançada no Registro de impressões).</div>;
    return (
      <div>
        <div>
          Desde {f.desde.slice(8, 10)}/{f.desde.slice(5, 7)}: as vendas reservaram <b>{BRL(f.reservado)}</b> pra falhas (a % de falhas do cadastro de cada produto) e as impressões que falharam custaram <b>{BRL(f.perdido)}</b>.{" "}
          {f.acerto >= 0 ? <>Sobrou {BRL(f.acerto)} de reserva — volta pro lucro.</> : <>Faltaram {BRL(-f.acerto)} — a falha passou da reserva e sai do lucro.</>}
        </div>
        {f.itens.length > 0 ? (
          <table className="tabela-mini" style={{ marginTop: 6 }}>
            <tbody>
              {f.itens.slice(0, 15).map((x, i) => (
                <tr key={i}>
                  <td>{x.data.slice(8, 10)}/{x.data.slice(5, 7)} · {x.nome}</td>
                  <td className="muted-cel">falhou em {x.pct}%</td>
                  <td className="num">{x.semCusto ? "sem custo" : BRL(x.custo)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <div className="muted-cel" style={{ marginTop: 4 }}>Nenhuma falha registrada no período (Produção → Registro de impressões). Lance todas — falha esquecida aparece aqui como lucro que não existe.</div>
        )}
        <div className="muted-cel" style={{ marginTop: 4 }}>
          O custo de uma falha é o custo do lote gravado no registro × a % em que falhou. Só no total (não se divide por canal nem por produto). O preço continua com a % de falhas do cadastro — nada muda sozinho.
          {f.semReserva > 0 ? ` ${f.semReserva} venda(s) sem a reserva separada (custo à mão) ficam fora.` : ""}
        </div>
      </div>
    );
  }
  if (k === "liquido") {
    return <div className="muted-cel">Lucro bruto {BRL(t.lucroBruto)} − Ads {BRL(t.ads)} − contas fixas {BRL(t.fixas || 0)} = {BRL(t.liquido ?? t.depoisAds)}. Clique nas linhas de cima pra ver cada parte.</div>;
  }
  const col = COL_ITEM[k];
  const lista = [...d.porItem].sort((a, b) => (k === "lucroBruto" ? a.lucro - b.lucro : b[col] - a[col]));
  const mostra = todos ? lista : lista.slice(0, 10);
  return (
    <div>
      {k === "custo" && <PartesCusto d={d} t={t} />}
      {k === "afiliados" && <div className="muted-cel" style={{ marginBottom: 6 }}>O que a Shopee cobrou pelos pedidos que vieram de afiliado: comissão + taxa de serviço, pelo relatório de conversão (Atualizar dados → Shopee → Afiliados). Antes ficava junto das Plataformas.</div>}
      {k === "pago" && d.soCaixa?.itens?.length > 0 && (
        <div style={{ marginBottom: 6 }}>
          <b>Vendas lançadas só no Caixa ({BRL(d.soCaixa.total)}):</b>{" "}
          <span className="muted-cel">venda particular/encomenda sem pedido importado — entram no faturado e no lucro sem custo (pra descontar o custo, lance pela Venda física em Atualizar dados).</span>
          <ul style={{ margin: "4px 0 0 18px" }}>
            {d.soCaixa.itens.map((x, i) => (
              <li key={i}>
                {x.data.slice(8, 10)}/{x.data.slice(5, 7)} · {x.descricao} · {BRL(x.valor)}
              </li>
            ))}
          </ul>
        </div>
      )}
      {k === "pago" && (
        <div style={{ marginBottom: 6 }}>
          <b>Devoluções no período:</b>{" "}
          {d.devolvidos.length ? (
            <ul style={{ margin: "4px 0 0 18px" }}>
              {d.devolvidos.map((x, i) => (
                <li key={i}>
                  {x.data.slice(8, 10)}/{x.data.slice(5, 7)} · {x.canal} · pedido {x.pedido} · {x.nome} × {x.q} · {BRL(x.pago)} (fora do faturado e do lucro)
                </li>
              ))}
            </ul>
          ) : (
            <span className="muted-cel">nenhuma — só aparece quando a Olist manda o pedido como "Devolvido" no arquivo importado.</span>
          )}
        </div>
      )}
      <table className="tabela-mini">
        <thead>
          <tr>
            <th>Produto</th>
            <th className="num">Un.</th>
            <th className="num">Faturado</th>
            <th className="num">Plataformas</th>
            {t.afiliados > 0 && <th className="num">Afiliados</th>}
            <th className="num">Impostos</th>
            <th className="num">Custo</th>
            <th className="num">Lucro bruto</th>
          </tr>
        </thead>
        <tbody>
          {mostra.map((x, i) => (
            <tr key={i}>
              <td>{x.nome}</td>
              <td className="num">{x.q}</td>
              <td className="num">{BRL(x.pago)}</td>
              <td className="num">{BRL(x.taxas)}</td>
              {t.afiliados > 0 && <td className="num">{BRL(x.afiliados || 0)}</td>}
              <td className="num">{BRL(x.imposto)}</td>
              <td className="num">{BRL(x.custo)}</td>
              <td className={`num${x.lucro < 0 ? " neg" : ""}`}>{BRL(x.lucro)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {lista.length > 10 && (
        <button type="button" className="link-btn" onClick={() => setTodos(!todos)}>
          {todos ? "mostrar só 10" : `ver todos (${lista.length})`}
        </button>
      )}
      {k === "lucroBruto" && <div className="muted-cel">Do menor pro maior lucro — os de cima são os que mais puxaram pra baixo.{t.acertoFalhas ? ` O lucro bruto do total já inclui o acerto das falhas (${t.acertoFalhas > 0 ? "+" : ""}${BRL(t.acertoFalhas)}), que não se divide por produto.` : ""}</div>}
    </div>
  );
}

// Do que é feito o custo do período e quanto dele NÃO saiu do caixa (07/12/2026).
// Energia: só conta como guardada se não houver conta de luz nas contas fixas.
function guardadoNoCaixa(d) {
  const pt = d?.partes;
  if (!pt) return { total: 0, partes: [] };
  const temLuz = (d.fixas || []).some((f) => f.categoria === "energia" || /luz|energia/i.test(f.descricao || ""));
  const itens = [
    ["máquina (fundo da próxima impressora)", pt.maquina],
    ["reserva de manutenção e acabamento", pt.reserva],
    ...(temLuz ? [] : [["energia (sem conta de luz lançada)", pt.energia]]),
  ].filter(([, v]) => v >= 0.5);
  return { total: itens.reduce((s, [, v]) => s + v, 0), partes: itens.map(([r, v]) => `${BRL(v)} de ${r}`) };
}

function PartesCusto({ d, t }) {
  const pt = d.partes;
  if (!pt) return null;
  const linhas = [
    ["Material e embalagem", pt.material, "o que você recompra (filamento, falhas, consumíveis, embalagem)"],
    ["Produtos de revenda", pt.revenda, "custo de compra"],
    ["Energia", pt.energia, "luz da impressora"],
    ["Máquina", pt.maquina, "fundo da próxima impressora — não sai do caixa"],
    ["Reserva", pt.reserva, "manutenção e acabamento — só sai quando acontece"],
    ["Frete e outros", pt.frete, ""],
    ["Sem detalhamento", pt.semParte, "itens sem as partes guardadas"],
  ].filter(([, v]) => v >= 0.01);
  if (!linhas.length) return null;
  const g = guardadoNoCaixa(d);
  return (
    <div style={{ marginBottom: 8 }}>
      <b>De que é feito o custo ({BRL(t.custo)}):</b>
      <table className="tabela-mini" style={{ marginTop: 4 }}>
        <tbody>
          {linhas.map(([r, v, obs]) => (
            <tr key={r}>
              <td>{r} {obs && <span className="muted-cel">· {obs}</span>}</td>
              <td className="num">{BRL(v)}</td>
              <td className="num muted-cel">{t.custo > 0 ? PCT(v / t.custo) : ""}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {g.total >= 1 && <div className="muted-cel">Não saíram do caixa: {BRL(g.total)} ({g.partes.join(" · ")}). Por isso o caixa pode crescer mesmo com o resultado no zero.</div>}
      <div className="muted-cel">Cada venda guarda o custo do dia em que entrou no app — mudar o cadastro vale só pras vendas novas.</div>
    </div>
  );
}

// Manutenção e acabamento (08/12/2026): reservado nas vendas desde o início × o que foi
// lançado no Caixa nessas categorias. Só informação — gasto de manutenção não é todo mês.
function ReservaManutencaoBloco({ pedidos, lancamentos }) {
  const [aberto, setAberto] = useState(false);
  const r = useMemo(() => reservaManutencao({ vendas: pedidos || [], lancamentos: lancamentos || [] }), [pedidos, lancamentos]);
  if (!(r.total.reservado > 0) && !(r.total.gasto > 0)) return null;
  const txt = (x) => (x.sobra >= 0 ? `sobra ${BRL(x.sobra)}` : `passou ${BRL(-x.sobra)}`);
  return (
    <div className="hint" style={{ marginTop: 8 }}>
      <b>Manutenção e acabamento, desde o início:</b> as vendas reservaram {BRL(r.total.reservado)} e você gastou {BRL(r.total.gasto)} → {txt(r.total)}.{" "}
      <button type="button" className="link-btn" style={{ margin: 0 }} onClick={() => setAberto(!aberto)}>
        {aberto ? "esconder" : "ver"}
      </button>
      {aberto && (
        <div style={{ marginTop: 4 }}>
          <div>Manutenção: reservado {BRL(r.manutencao.reservado)} · gasto {BRL(r.manutencao.gasto)} · {txt(r.manutencao)}</div>
          <div>Acabamento: reservado {BRL(r.acabamento.reservado)} · gasto {BRL(r.acabamento.gasto)} · {txt(r.acabamento)}</div>
          {r.itens.slice(0, 10).map((x, i) => (
            <div key={i}>
              {x.data.slice(8, 10)}/{x.data.slice(5, 7)}/{x.data.slice(2, 4)} · {x.categoria === "manutencao" ? "manutenção" : "acabamento"} · {x.descricao} · {BRL(x.valor)}
            </div>
          ))}
          <div style={{ marginTop: 4 }}>
            O gasto vem das saídas pagas no Caixa nas categorias "Manutenção / peças" e "Acabamento". A reserva já está no custo de cada venda — por isso esses gastos não entram nas contas fixas (não conta 2×). Só informação: olhando vários meses juntos, porque manutenção não é gasto de todo mês.
          </div>
        </div>
      )}
    </div>
  );
}

// Resultado por origem da venda (08/12/2026, aprovado pela prévia): cada jeito de vender
// com o que vendeu, o que custou vender por ali e o que sobrou. Mesma conta do bloco
// "De onde vieram as vendas" do Painel do anúncio (lib/origemVendas.js); fecha com o
// "Sobrou pra você" da tabela de cima.
function ResultadoPorOrigem({ pedidos, linhasAds, lancamentos, anuncioDoPedido, de, ate }) {
  const r = useMemo(() => resultadoPorOrigem({ pedidos: pedidos || [], linhasAds, lancamentos: lancamentos || [], anuncioDoPedido, de, ate }), [pedidos, linhasAds, lancamentos, anuncioDoPedido, de, ate]);
  if (!r.linhas.length) return null;
  const un = (v) => (Math.abs(v - Math.round(v)) < 0.05 ? String(Math.round(v)) : v.toFixed(1).replace(".", ","));
  return (
    <div style={{ marginTop: 14 }}>
      <h3 style={{ marginBottom: 2 }}>
        Resultado por origem da venda{" "}
        <Ajuda texto="Cada linha é um jeito de vender: o que vendeu, o que custou o produto e as plataformas, o que custou vender por ali (Ads, comissão do afiliado) e o lucro. Vendas via Ads = a contagem do CSV do Shopee Ads (só as pagas), tirada primeiro dos pedidos sem afiliado. Afiliado = pedido que está no relatório de conversão; se a contagem do Ads não couber nos outros pedidos, a venda de duas origens fica com o Ads. GMV Max da Loja = as vendas que o arquivo da campanha dá pra cada produto. Orgânico = o resto (inclui vendas lançadas só no Caixa)." />
      </h3>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Origem</th>
              <th className="num">Vendas</th>
              <th className="num">Faturado</th>
              <th className="num">Produto + plataformas</th>
              <th className="num">Custo pra vender</th>
              <th className="num">Lucro</th>
            </tr>
          </thead>
          <tbody>
            {r.linhas.map((x) => (
              <tr key={x.k}>
                <td>{x.nome}</td>
                <td className="num">{un(x.un)}</td>
                <td className="num">{BRL(x.fat)}</td>
                <td className="num">{BRL(-x.produto)}</td>
                <td className="num" title={x.custo}>{x.custoVender ? BRL(-x.custoVender) : "R$ 0,00"}</td>
                <td className={`num${x.lucro < 0 ? " neg" : ""}`}>
                  <b>{BRL(x.lucro)}</b>
                  {x.margem != null && <div className="muted-cel">{PCT(x.margem)} do faturado</div>}
                </td>
              </tr>
            ))}
            <tr className="cascata-total">
              <td>= Lucro das vendas</td>
              <td />
              <td className="num">{BRL(r.total.fat)}</td>
              <td className="num">{BRL(-r.total.produto)}</td>
              <td className="num">{BRL(-r.total.custoVender)}</td>
              <td className={`num${r.total.lucro < 0 ? " neg" : ""}`}>{BRL(r.total.lucro)}</td>
            </tr>
            {r.acertoFalhas != null && (
              <tr>
                <td>± Falhas de impressão</td>
                <td colSpan={4} />
                <td className="num">{`${r.acertoFalhas > 0 ? "+" : ""}${BRL(r.acertoFalhas)}`}</td>
              </tr>
            )}
            <tr>
              <td>− Contas fixas</td>
              <td colSpan={4} />
              <td className="num">{BRL(-(r.fixas || 0))}</td>
            </tr>
            <tr className="cascata-total cascata-forte">
              <td>= Sobrou pra você</td>
              <td colSpan={4} />
              <td className={`num${(r.liquido ?? r.depoisAds) < 0 ? " neg" : ""}`}>{BRL(r.liquido ?? r.depoisAds)}</td>
            </tr>
          </tbody>
        </table>
      </div>
      {r.dupla > 0.05 && <p className="hint">{un(r.dupla)} venda(s) vieram de duas origens (Ads e afiliado) — ficaram no Ads, e a comissão delas entra no custo pra vender do Ads.</p>}
    </div>
  );
}
