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
  async function fiz() {
    setSalvando(true);
    const hoje = hojeSP();
    const p1 = await passoOtimizar({ lojaId, r, tipo: "subir", novo: j.novoPreco, passo: j.passo, hoje, grupo, confirmar: e.chave === "confirmar" });
    if (!p1.ok) {
      setSalvando(false);
      return onToast?.(p1.msg);
    }
    const p2 = await ajustarPeriodoAds(periodo, { data: hoje, orcamento: j.novoOrcamento, meta: j.novaMeta ?? metaAntes, motivo: "subiu junto com o preço (os dois pediam subir)" });
    setSalvando(false);
    window.dispatchEvent(new Event("focus"));
    onToast?.(p2.ok ? `${b.item.nome}: preço em ${pt(j.novoPreco)} e Ads em ${BRL(j.novoOrcamento)}/dia — os dois são medidos juntos daqui a 7 dias` : `Preço subiu, mas o ajuste do Ads falhou: ${p2.msg}`);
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
        Depois: os dois são julgados juntos daqui a 7 dias pelo que sobrou por dia depois do Ads. Se piorar, o app volta o suspeito primeiro (vendas caíram = preço; vendas mantidas e Ads gastando mais = Ads); emergência volta os dois. {HORARIO_ADS}
      </p>
      <div className="pa-agora-acoes">
        <button type="button" className="btn btn-mini primary" disabled={salvando} onClick={fiz}>
          {salvando ? "Salvando…" : "Fiz os dois na Shopee"}
        </button>
      </div>
    </div>
  );
}
