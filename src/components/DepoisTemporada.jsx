import { useMemo } from "react";
import { useCrescimento } from "../hooks/useCrescimento.js";
import { useRankingData } from "../hooks/useRankingData.js";
import { depoisDaTemporada } from "../lib/depoisTemporada.js";
import { irParaAba } from "../lib/navegar.js";
import { BRL, PCT } from "../lib/format.js";
import Kpis from "./Kpis.jsx";
import Estado from "./Estado.jsx";

// Vender mais → Hoje → "Depois da temporada" (13/12/2026, o "Plano de janeiro" da prévia).
// Aparece só perto do fim de uma data de época (15 dias antes até 30 depois). Só lê.
const TIPO = { ads: ["atencao", "Ads"], preco: ["info", "Preço"], lancar: ["oportunidade", "Lançar"] };
const dm = (iso) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

export default function DepoisTemporada() {
  const { linhasAds, calendario, pedidosValidos, hoje } = useCrescimento();
  const { produtos } = useRankingData();
  const dt = useMemo(() => depoisDaTemporada({ produtos: produtos || [], pedidos: pedidosValidos || [], linhasAds, cal: calendario, hoje }), [produtos, pedidosValidos, linhasAds, calendario, hoje]);
  if (!dt) return null;
  const ev = dt.evento;
  return (
    <div className="panel">
      <h3>
        Depois de {ev.nome}: o próximo mês <span className="dir">{ev.passou ? `${ev.nome} foi em ${dm(ev.data)}` : `${ev.nome} em ${ev.dias} dia${ev.dias === 1 ? "" : "s"} (${dm(ev.data)})`} · só informa</span>
      </h3>
      <Kpis
        itens={[
          { label: "Lucro bruto · 30 dias", valor: BRL(dt.lucro30), sub: `de época: ${BRL(dt.lucroEpoca30)}` },
          { label: "De época", valor: dt.pctEpoca != null ? PCT(dt.pctEpoca) : "—", sub: `${dt.produtosEpoca.length} produto${dt.produtosEpoca.length === 1 ? "" : "s"} só em ${ev.nome}` },
          { label: "Sem a época", valor: BRL(dt.semEpoca30), sub: "o que os outros deram em 30 dias", tom: dt.semEpoca30 < 0 ? "bad" : null },
          { label: "Ads de época ligado", valor: dt.adsLigados.length ? BRL(dt.adsLigados.reduce((s, a) => s + a.orcamento, 0)) + "/dia" : "nenhum", sub: dt.adsLigados.length ? `${dt.adsLigados.length} anúncio${dt.adsLigados.length === 1 ? "" : "s"}` : "", tom: dt.adsLigados.length && ev.passou ? "warn" : null },
        ]}
      />
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Quando</th>
              <th>O que</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {dt.passos.map((p, i) => (
              <tr key={i}>
                <td style={{ whiteSpace: "nowrap" }}>{p.quando}</td>
                <td>
                  <Estado tipo={TIPO[p.tipo][0]}>{TIPO[p.tipo][1]}</Estado> {p.texto}
                </td>
                <td>
                  <button type="button" className="btn btn-mini" onClick={() => irParaAba(p.ir.aba, p.ir.pedido)}>
                    Abrir
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="hint" style={{ margin: "6px 0 0" }}>
        Datas do seu calendário (Configuração → Regras → Calendário de vendas). Datas como Volta às aulas e Carnaval podem ser criadas lá como data própria. Lance ~45 dias antes pra dar tempo de a rampa subir.
      </p>
    </div>
  );
}
