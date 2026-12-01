import { useState } from "react";
import { useLoja } from "../lib/LojaContext.jsx";
import { passoOtimizar } from "../lib/otimizarAcoes.js";
import { ajustarPeriodoAds } from "../lib/adsAcoes.js";
import { HORARIO_ADS, valoresAtuais } from "../lib/ads.js";
import { BRL } from "../lib/format.js";
import { hojeSP } from "../lib/datas.js";
import Estado from "./Estado.jsx";

// "Subir o preço e o Ads juntos" (30/11/2026, lib/precoEAds.js decide; aqui só mostra
// e grava os dois passos de uma vez: o degrau do Otimizar e o ajuste do período de Ads).
// b = linha do Ads (useCrescimento().linhasAds.linhas[]) com b.juntos.
const um = (v) => (v == null ? "—" : (Math.round(v * 10) / 10).toLocaleString("pt-BR"));

export default function JuntosPrecoAds({ b, onToast }) {
  const { lojaId } = useLoja();
  const [salvando, setSalvando] = useState(false);
  const j = b?.juntos;
  const r = b?.otimizar?.rampaLinha?.r;
  const e = b?.otimizar?.estado;
  const periodo = b?.av?.ativo;
  if (!j || !r || !e || !periodo) return null;
  const grupo = !!b.otimizar.grupo;
  const pt = (v) => (grupo ? `${Math.round(v)}% do preço salvo` : BRL(v));
  const va = valoresAtuais(periodo) || {};
  const orcAntes = va.orcamento;
  const metaAntes = va.meta;
  // modo: "os-dois" | "preco" | "ads" (30/11/2026, pedido do Gustavo: dá pra fazer só um;
  // o outro fica acompanhando e volta a ser avaliado junto, no mesmo dia — relógio único).
  async function fiz(modo) {
    setSalvando(true);
    const hoje = hojeSP();
    if (modo !== "ads") {
      const p1 = await passoOtimizar({ lojaId, r, tipo: "subir", novo: j.novoPreco, passo: j.passo, hoje, grupo, confirmar: e.chave === "confirmar" });
      if (!p1.ok) {
        setSalvando(false);
        return onToast?.(p1.msg);
      }
    }
    let p2 = { ok: true };
    if (modo !== "preco") p2 = await ajustarPeriodoAds(periodo, { data: hoje, orcamento: j.novoOrcamento, meta: j.novaMeta ?? metaAntes, motivo: modo === "ads" ? "subi só o Ads (o preço ficou pra depois)" : "subiu junto com o preço (os dois pediam subir)" });
    setSalvando(false);
    window.dispatchEvent(new Event("focus"));
    if (!p2.ok) return onToast?.(modo === "ads" ? `Não foi possível salvar: ${p2.msg}` : `Preço subiu, mas o ajuste do Ads falhou: ${p2.msg}`);
    onToast?.(
      modo === "preco"
        ? `${b.item.nome}: preço em ${pt(j.novoPreco)} — o Ads fica como está e volta a ser avaliado junto com o preço daqui a 7 dias`
        : modo === "ads"
          ? `${b.item.nome}: Ads em ${BRL(j.novoOrcamento)}/dia — o preço fica como está e volta a ser avaliado junto daqui a 7 dias`
          : `${b.item.nome}: preço em ${pt(j.novoPreco)} e Ads em ${BRL(j.novoOrcamento)}/dia — os dois são medidos juntos daqui a 7 dias`
    );
  }
  return (
    <div className="pa-agora st-borda-oportunidade">
      <Estado tipo="oportunidade">Preço e Ads · os dois pedem subir</Estado>
      <h4>Subir os dois juntos hoje à noite</h4>
      <p>
        Preço: <b>{pt(b.otimizar.atual)} → {pt(j.novoPreco)}</b> · Ads: <b>{BRL(orcAntes)} → {BRL(j.novoOrcamento)}/dia</b>
        {j.novaMeta ? (
          <>
            {" "}
            · meta <b>{um(metaAntes)} → {um(j.novaMeta)}</b>
          </>
        ) : null}
        . {j.amostra} vendas pagas na medição — amostra boa pra mexer nos dois.
      </p>
      <p className="hint">
        Pode fazer só um: o outro fica como está e é avaliado de novo junto, no mesmo dia. Depois: os dois são julgados juntos daqui a 7 dias pelo que sobrou por dia depois do Ads. Se piorar, o app volta o suspeito primeiro (vendas caíram = preço; vendas mantidas e Ads gastando mais = Ads); emergência volta os dois. {HORARIO_ADS}
      </p>
      <div className="pa-agora-acoes">
        <button type="button" className="btn btn-mini primary" disabled={salvando} onClick={() => fiz("os-dois")}>
          {salvando ? "Salvando…" : "Fiz os dois na Shopee"}
        </button>
        <button type="button" className="btn btn-mini" disabled={salvando} onClick={() => fiz("preco")} title="Sobe só o preço. O Ads fica como está e é avaliado de novo junto com o preço, no mesmo dia.">
          Fiz só o preço
        </button>
        <button type="button" className="btn btn-mini" disabled={salvando} onClick={() => fiz("ads")} title="Sobe só o Ads. O preço fica como está e é avaliado de novo junto com o Ads, no mesmo dia.">
          Fiz só o Ads
        </button>
      </div>
    </div>
  );
}
