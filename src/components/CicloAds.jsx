import { useMemo, useState } from "react";
import { useCrescimento } from "../hooks/useCrescimento.js";
import { configCiclo, datasDoCiclo, mesesComCiclo, relatorioCiclo } from "../lib/cicloAds.js";
import { pausarNoCiclo, religarNoCiclo, salvarConfigCiclo, trocarDatasDoMes } from "../lib/cicloAdsAcoes.js";
import { adsNoPeriodo, somaPedidos } from "../lib/resumoLoja.js";
import { hojeSP } from "../lib/datas.js";
import { BRL } from "../lib/format.js";
import Ajuda from "./Ajuda.jsx";

// Ciclo do Ads (29/11/2026): pausar todos os Ads no dia escolhido do mês e religar
// os MESMOS no dia de religar, com checklist. Conta em lib/cicloAds.js, gravações em
// lib/cicloAdsAcoes.js. compacto = só o checklist (cartão do Início).
const dm = (iso) => (iso ? `${String(iso).slice(8, 10)}/${String(iso).slice(5, 7)}` : "");
const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const nomeMes = (m) => MESES[Number(m.slice(5, 7)) - 1];
const n1 = (v) => (v == null ? "—" : v.toLocaleString("pt-BR", { maximumFractionDigits: 1 }));

function Checklist({ ciclo, linhas, onToast, hoje }) {
  const [ocupado, setOcupado] = useState(false);
  const periodoDe = (id) => {
    for (const l of linhas || []) for (const p of l.periodos || []) if (p.id === id) return p.motivo_fim ? null : p;
    return null;
  };
  async function pausar(itens) {
    setOcupado(true);
    const r = await pausarNoCiclo(itens, ciclo.mes, hoje);
    setOcupado(false);
    onToast?.(r.ok ? `${r.feitos} anúncio${r.feitos === 1 ? "" : "s"} marcado${r.feitos === 1 ? "" : "s"} como pausado${r.feitos === 1 ? "" : "s"} — sem aviso até ${dm(ciclo.religar)}` : `Não foi possível salvar: ${r.msg}`);
  }
  async function religar(ps) {
    setOcupado(true);
    const r = await religarNoCiclo(ps, periodoDe, ciclo.mes, hoje);
    setOcupado(false);
    onToast?.(r.ok ? `${r.feitos} religado${r.feitos === 1 ? "" : "s"} — a conferência do Ads recomeça do zero` : `Não foi possível salvar: ${r.msg}`);
  }
  if (ciclo.fase === "pausar" || ciclo.fase === "pausado") {
    return (
      <div className="ciclo-lista">
        <div className="hint">Pause na Shopee e marque aqui. A GMV Max da Loja continua ligada.</div>
        {ciclo.aPausar.map((x) => (
          <div key={x.periodo.id} className="ciclo-linha">
            <span>
              ☐ <b>{x.linha.item?.nome}</b> · {x.linha.canal?.nome}
            </span>
            <button type="button" className="btn btn-mini" disabled={ocupado} onClick={() => pausar([x])}>
              ✓ pausei
            </button>
          </div>
        ))}
        {ciclo.pausados.map((p) => (
          <div key={p.id} className="ciclo-linha ciclo-feito">
            <span>
              ☑ <b>{p.nome}</b>
              {p.canal ? ` · ${p.canal}` : ""} <span className="muted-cel">pausado {dm(p.data)}</span>
            </span>
          </div>
        ))}
        {ciclo.aPausar.length > 1 && (
          <button type="button" className="btn btn-mini primary" disabled={ocupado} onClick={() => pausar(ciclo.aPausar)}>
            Pausei todos ({ciclo.aPausar.length})
          </button>
        )}
        {!ciclo.aPausar.length && (ciclo.pausados.length ? <div className="hint">✓ Tudo pausado. Religar em {dm(ciclo.religar)} — o app avisa.</div> : <div className="hint">Nenhum Ads ligado pra pausar.</div>)}
      </div>
    );
  }
  if (ciclo.fase === "religar") {
    return (
      <div className="ciclo-lista">
        <div className="hint">Religue na Shopee os mesmos que você pausou e marque aqui.</div>
        {ciclo.pausados.map((p) => (
          <div key={p.id} className={`ciclo-linha${p.religado ? " ciclo-feito" : ""}`}>
            <span>
              {p.religado ? "☑" : "☐"} <b>{p.nome}</b>
              {p.canal ? ` · ${p.canal}` : ""} <span className="muted-cel">{p.religado ? `religado ${dm(p.religado)}` : `pausado ${dm(p.data)}`}</span>
            </span>
            {!p.religado && (
              <button type="button" className="btn btn-mini" disabled={ocupado} onClick={() => religar([p])}>
                ✓ religuei
              </button>
            )}
          </div>
        ))}
        {ciclo.faltaReligar.length > 1 && (
          <button type="button" className="btn btn-mini primary" disabled={ocupado} onClick={() => religar(ciclo.faltaReligar)}>
            Religuei todos ({ciclo.faltaReligar.length})
          </button>
        )}
      </div>
    );
  }
  return null;
}

/** Checklist sozinho (cartão do aviso no Início). */
export function CicloAdsChecklist({ onToast }) {
  const { linhasAds } = useCrescimento();
  const c = linhasAds?.ciclo;
  if (!c?.ativo || !["pausar", "pausado", "religar"].includes(c.fase)) return null;
  return <Checklist ciclo={c} linhas={linhasAds.linhas} onToast={onToast} hoje={hojeSP()} />;
}

export default function CicloAds({ onToast }) {
  const cres = useCrescimento();
  const { linhasAds } = cres;
  const hoje = hojeSP();
  const cfg = configCiclo(linhasAds?.cicloCfg);
  const c = linhasAds?.ciclo || { ativo: false };
  const [aberto, setAberto] = useState(false);
  const mesConf = c.mes || hoje.slice(0, 7);
  const dConf = datasDoCiclo(cfg, mesConf);

  const relatorios = useMemo(() => {
    const medir = (de, ate) => {
      const s = somaPedidos(cres.pedidosValidos, de, ate);
      return { pedidos: s.pedidos, vendas: s.vendas, lucro: s.lucro, ads: adsNoPeriodo(linhasAds, de, ate) };
    };
    return mesesComCiclo(cfg)
      .map((m) => relatorioCiclo(cfg, m, hoje, medir))
      .filter(Boolean)
      .slice(0, 4);
  }, [cfg, hoje, cres.pedidosValidos, linhasAds]);

  const salvar = async (campos, ok) => {
    const r = await salvarConfigCiclo(campos);
    onToast?.(r?.ok === false ? `Não foi possível salvar: ${r.msg}` : ok);
  };
  const faseTxt = !c.ativo
    ? "desligado"
    : c.fase === "pausar"
      ? `pausar hoje (${c.aPausar.length})`
      : c.fase === "pausado"
        ? `pausado até ${dm(c.religar)}`
        : c.fase === "religar"
          ? `religar hoje (${c.faltaReligar.length})`
          : `próxima pausa ${dm(c.proximo?.pausar)}`;

  return (
    <div className="panel ciclo-ads">
      <h3>
        Ciclo do Ads · <span className={c.fase === "pausar" || c.fase === "religar" ? "st st-atencao" : "muted-cel"}>{faseTxt}</span>{" "}
        <Ajuda texto="Método do Luan: no fim do mês os Ads vendem menos (salário acabando) — desliga por volta do dia 20 e religa no dia 1º. No dia de pausar o app avisa no Início com a lista dos anúncios com Ads ligado; no dia de religar, a lista dos MESMOS que você pausou. Durante a pausa nenhum aviso do Ads aparece e esses dias não contam nas contas; ao religar a conferência recomeça do zero. A GMV Max da Loja nunca entra. O relatório compara, por dia, o mês com o Ads ligado × a pausa." />
        <button type="button" className="link-btn" onClick={() => setAberto(!aberto)}>
          {aberto ? "fechar" : c.ativo ? "configurar" : "ligar o ciclo"}
        </button>
      </h3>
      {aberto && (
        <div className="grid-auto">
          <label className="field">
            <span>Usar o ciclo</span>
            <select value={cfg.ativo ? "1" : "0"} onChange={(e) => salvar({ ativo: e.target.value === "1" }, e.target.value === "1" ? "Ciclo do Ads ligado" : "Ciclo do Ads desligado")}>
              <option value="1">Sim</option>
              <option value="0">Não</option>
            </select>
          </label>
          <label className="field">
            <span>Pausar todo dia</span>
            <input type="number" min="1" max="31" defaultValue={cfg.pausarDia} onBlur={(e) => Number(e.target.value) !== cfg.pausarDia && salvar({ pausarDia: Number(e.target.value) || 20 }, "Dia de pausar salvo")} />
          </label>
          <label className="field">
            <span>Religar todo dia</span>
            <input type="number" min="1" max="28" defaultValue={cfg.religarDia} onBlur={(e) => Number(e.target.value) !== cfg.religarDia && salvar({ religarDia: Number(e.target.value) || 1 }, "Dia de religar salvo")} />
          </label>
          <label className="field">
            <span>Em {nomeMes(mesConf)}: pausar em</span>
            <input type="date" value={dConf.pausar} onChange={(e) => trocarDatasDoMes(mesConf, { pausar: e.target.value, religar: dConf.religar }).then(() => onToast?.("Data deste mês salva"))} />
          </label>
          <label className="field">
            <span>religar em</span>
            <input type="date" value={dConf.religar} onChange={(e) => trocarDatasDoMes(mesConf, { pausar: dConf.pausar, religar: e.target.value }).then(() => onToast?.("Data deste mês salva"))} />
          </label>
        </div>
      )}
      {c.ativo && <Checklist ciclo={c} linhas={linhasAds.linhas} onToast={onToast} hoje={hoje} />}
      {c.ativo && c.fase === "ligado" && <div className="hint">Ads ligado normalmente. Em {nomeMes(c.proximo.mes)}: pausar em {dm(c.proximo.pausar)}, religar em {dm(c.proximo.religar)}.</div>}
      {relatorios.length > 0 && (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Ciclo</th>
                <th>Trecho</th>
                <th className="num">Pedidos/dia</th>
                <th className="num">Faturado/dia</th>
                <th className="num">Lucro bruto/dia</th>
                <th className="num">Ads/dia</th>
                <th className="num">Sobrou/dia</th>
              </tr>
            </thead>
            <tbody>
              {relatorios.flatMap((r) =>
                [
                  ["Ads ligado", r.ligado],
                  [`Pausado${r.fechado ? "" : " (em andamento)"}`, r.pausado],
                ].map(([rot, t], i) => (
                  <tr key={`${r.mes}-${i}`}>
                    <td>{i === 0 ? `${nomeMes(r.mes)} · ${r.anuncios} anúncios` : ""}</td>
                    <td>
                      {rot}
                      {t ? <span className="muted-cel"> · {dm(t.de)}–{dm(t.ate)}</span> : ""}
                    </td>
                    <td className="num">{t ? n1(t.pedidos) : "—"}</td>
                    <td className="num">{t ? BRL(t.vendas) : "—"}</td>
                    <td className="num">{t ? BRL(t.lucro) : "—"}</td>
                    <td className="num">{t ? BRL(t.ads) : "—"}</td>
                    <td className="num">{t ? BRL(t.sobrou) : "—"}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
          <div className="hint">Por dia, pelos pedidos importados (lucro bruto = depois de taxas e custo, antes do Ads). Venda que veio do Ads pode cair alguns dias depois da pausa. Depois de 2 ou 3 ciclos dá pra ver se a pausa compensa.</div>
        </div>
      )}
    </div>
  );
}
