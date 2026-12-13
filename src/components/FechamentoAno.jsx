import { useMemo, useState } from "react";
import { useCrescimento } from "../hooks/useCrescimento.js";
import { useLancamentosCaixa } from "../hooks/useLancamentosCaixa.js";
import { useRankingData } from "../hooks/useRankingData.js";
import { useMedalhas } from "../hooks/useMedalhas.js";
import { useLoja } from "../lib/LojaContext.jsx";
import { hojeSP } from "../lib/datas.js";
import { BRL, PCT } from "../lib/format.js";
import { quandoVendeDe } from "../lib/calendario.js";
import { fechamentoDoAno } from "../lib/fechamentoAno.js";
import { relatorioDoAno, imprimirRelatorio, baixarCsvRelatorio } from "../lib/relatorios.js";
import Kpis from "./Kpis.jsx";
import LucroMesAMes from "./LucroMesAMes.jsx";

// Dinheiro → 2 · Estou ganhando? → "Do ano" (13/12/2026). Só lê: a mesma conta do mês
// (cascataDoPeriodo), somada no ano. Barras: mês positivo verde, mês no vermelho vermelho
// (pedido do Gustavo).
export default function FechamentoAno() {
  const cres = useCrescimento();
  const { lancamentos } = useLancamentosCaixa();
  const { produtos } = useRankingData();
  const { loja } = useLoja();
  const hoje = hojeSP();
  const [ano, setAno] = useState(Number(hoje.slice(0, 4)));
  const med = useMedalhas();
  const epocaDe = useMemo(() => {
    const ep = new Set((produtos || []).filter((p) => quandoVendeDe(p)?.tipo === "epoca").map((p) => p.id));
    return (p) => {
      const it = p.item;
      if (!it) return false;
      if (it.produtoId) return ep.has(it.produtoId);
      if (it.id?.startsWith("p:")) return ep.has(it.id.slice(2));
      return (it.componentes || []).some((c) => ep.has(c.produtoId));
    };
  }, [produtos]);
  const f = useMemo(() => fechamentoDoAno({ pedidos: cres.pedidosValidos || [], linhasAds: cres.linhasAds, lancamentos, ano: String(ano), hoje, epocaDe }), [cres.pedidosValidos, cres.linhasAds, lancamentos, ano, hoje, epocaDe]);
  const t = f.total;
  const max = Math.max(1, ...f.meses.map((m) => Math.max(Math.abs(m.sobrou), Math.abs(m.projSobrou ?? 0))));
  const medalhas = (med.historico || []).filter((h) => String(h.mes).startsWith(String(ano)) && h.medalha && h.valida);
  const contagem = medalhas.reduce((o, h) => ({ ...o, [h.medalha.n]: (o[h.medalha.n] || 0) + 1 }), {});
  const rel = () => relatorioDoAno({ fechamento: f, medalhas: contagem });
  const nPed = t.nPedidos ?? 0;

  return (
    <div>
      <div className="toolbar">
        <button type="button" className="btn btn-mini" onClick={() => setAno(ano - 1)}>‹</button>
        <b>{ano}</b>
        <button type="button" className="btn btn-mini" onClick={() => setAno(ano + 1)} disabled={ano >= Number(hoje.slice(0, 4))}>›</button>
        <span className="muted-cel">{f.aberto ? `até ${hoje.slice(8, 10)}/${hoje.slice(5, 7)} — o ano ainda não fechou` : "ano fechado"} · mesma conta do "Do faturamento ao lucro"</span>
        <span style={{ marginLeft: "auto", display: "flex", gap: 6 }}>
          <button type="button" className="btn btn-mini" onClick={() => imprimirRelatorio(rel(), loja?.nome || "")} disabled={!f.meses.length}>Gerar relatório (PDF)</button>
          <button type="button" className="btn btn-mini" onClick={() => baixarCsvRelatorio(rel(), `fechamento-${ano}.csv`)} disabled={!f.meses.length}>CSV</button>
        </span>
      </div>
      {!f.meses.length ? (
        <div className="panel">
          <div className="empty">Sem pedidos importados em {ano}.</div>
        </div>
      ) : (
        <>
          <div className="panel">
            <h3>
              {ano}: você faturou {BRL(t.pago)} e {num(t.liquido) >= 0 ? `sobrou ${BRL(t.liquido)}` : `faltaram ${BRL(-t.liquido)}`}
            </h3>
            <Kpis
              itens={[
                { label: "Faturado", valor: BRL(t.pago), sub: `${nPed} pedidos${nPed ? ` · ticket ${BRL(t.pago / nPed)}` : ""}` },
                { label: "Lucro bruto", valor: BRL(t.lucroBruto), sub: t.pago > 0 ? `${PCT(t.lucroBruto / t.pago)} do faturado` : "" },
                { label: "Ads do ano", valor: BRL(t.ads), sub: t.lucroBruto > 0 ? `${PCT(t.ads / t.lucroBruto)} do lucro bruto` : "" },
                { label: "Sobrou pra você", valor: BRL(t.liquido || 0), sub: t.pago > 0 ? `${PCT((t.liquido || 0) / t.pago)} do faturado` : "", tom: (t.liquido || 0) < 0 ? "bad" : null },
              ]}
            />
            <h3>Sobrou pra você, mês a mês</h3>
            <div className="ano-barras">
              {f.meses.map((m) => (
                <div key={m.mes} className="ano-barra">
                  <span className="ano-mes">
                    {m.rotulo}
                    {m.parcial ? "*" : ""}
                  </span>
                  <div className="ano-trilho">
                    {m.projSobrou != null && (
                      <div
                        className={`ano-proj ${m.projSobrou < 0 ? "neg" : "pos"}`}
                        style={{ width: `${Math.max(2, (Math.abs(m.projSobrou) / max) * 100)}%` }}
                        title={`Projeção pelo ritmo até o dia ${m.dia}: fecha o mês em ${BRL(m.projSobrou)} (faturado ~${BRL(m.projFaturado)})`}
                      />
                    )}
                    <div className={`ano-fill ${m.sobrou < 0 ? "neg" : "pos"}`} style={{ width: `${Math.max(2, (Math.abs(m.sobrou) / max) * 100)}%` }} />
                  </div>
                  <span className={`ano-val ${m.sobrou < 0 ? "neg" : "pos"}`}>
                    {BRL(m.sobrou)}
                    {m.projSobrou != null && <span className="ano-proj-val">projeção {BRL(m.projSobrou)}</span>}
                  </span>
                </div>
              ))}
            </div>
            {f.meses.some((m) => m.parcial) && (
              <p className="muted-cel">
                * mês ainda aberto
                {f.meses.some((m) => m.projSobrou != null) && " · tracejado = projeção pro mês inteiro pelo ritmo até hoje (vendas, lucro e Ads escalados pros dias que faltam; as contas fixas do mês já estão inteiras) — estimativa, não promessa"}
              </p>
            )}
          </div>
          <LucroMesAMes pedidos={cres.pedidosValidos || []} linhasAds={cres.linhasAds} lancamentos={lancamentos} hoje={hoje} ano={String(ano)} />
          <div className="grid-cards">
            <div className="panel">
              <h3>Os 5 que mais deram lucro</h3>
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Produto</th>
                      <th className="num">Vendas</th>
                      <th className="num">Faturado</th>
                      <th className="num">Lucro bruto</th>
                    </tr>
                  </thead>
                  <tbody>
                    {f.top.map((g) => (
                      <tr key={g.nome}>
                        <td>{g.nome}</td>
                        <td className="num">{g.unidades}</td>
                        <td className="num">{BRL(g.faturado)}</td>
                        <td className="num">{BRL(g.lucro)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
            <div className="panel">
              <h3>Marcos do ano</h3>
              <ul className="lista-simples">
                {f.melhor && (
                  <li>
                    Melhor mês: <b>{f.melhor.rotulo}</b> ({BRL(f.melhor.faturado)} faturados)
                  </li>
                )}
                {Object.keys(contagem).length > 0 && <li>Medalhas: {Object.entries(contagem).map(([n, q]) => `${q} ${n}`).join(" · ")}</li>}
                {f.epoca != null && <li>Produto de época: {PCT(f.epoca)} do lucro bruto do ano</li>}
                {t.devolvido > 0 && <li>Devoluções: {BRL(t.devolvido)} (fora do faturado)</li>}
                {f.base && (
                  <li>
                    Ritmo dos últimos 3 meses fechados: {BRL(f.base)}/mês — num ano assim, ~{BRL(f.meta)}
                  </li>
                )}
              </ul>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
const num = (v) => Number(v) || 0;
