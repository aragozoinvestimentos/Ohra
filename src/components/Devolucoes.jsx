import { Fragment, useMemo, useState } from "react";
import { useCrescimento } from "../hooks/useCrescimento.js";
import { useLoja } from "../lib/LojaContext.jsx";
import { hojeSP } from "../lib/datas.js";
import { BRL, PCT } from "../lib/format.js";
import { DIAS_DEVOLUCAO, devolucoesPorProduto, regrasDevolucao } from "../lib/devolucoes.js";
import { abrirAnuncio } from "../lib/anuncios.js";
import CanalTag from "./CanalTag.jsx";
import Estado from "./Estado.jsx";
import Kpis from "./Kpis.jsx";

// Análise → Devoluções (13/12/2026). Só lê os pedidos importados com situação "devolvido".
const ESTADO = {
  resolver: { tipo: "resolver", txt: "acima do limite" },
  atencao: { tipo: "atencao", txt: "atenção" },
  ok: { tipo: null, txt: "ok" },
  pouco: { tipo: "info", txt: "poucas vendas" },
};
const PERIODOS = [30, 90, 180];

export default function Devolucoes() {
  const cres = useCrescimento();
  const { loja } = useLoja();
  const hoje = hojeSP();
  const [dias, setDias] = useState(DIAS_DEVOLUCAO);
  const regras = regrasDevolucao(loja?.config_escada);
  const r = useMemo(() => devolucoesPorProduto({ pedidos: cres.pedidosValidos || [], hoje, dias, regras }), [cres.pedidosValidos, hoje, dias, regras]);
  const [aberto, setAberto] = useState(null);
  const t = r.total;
  return (
    <div>
      <div className="toolbar">
        <div className="subabas">
          {PERIODOS.map((d) => (
            <button key={d} type="button" className={`btn${dias === d ? " primary" : ""}`} onClick={() => setDias(d)}>
              {d} dias
            </button>
          ))}
        </div>
        <span className="muted-cel">pedidos importados com situação "devolvido" — já ficam fora do faturado</span>
      </div>
      <Kpis
        itens={[
          { label: "Devolvido", valor: PCT(t.taxa), sub: `${t.devolvidas} de ${t.vendas} un.`, tom: t.taxa > regras.resolver ? "bad" : t.taxa > regras.atencao ? "warn" : null },
          { label: "Pedidos devolvidos", valor: String(t.nPedidos) },
          { label: "Deixou de entrar", valor: BRL(t.valor), sub: "o que o cliente tinha pago" },
          { label: "Produto perdido", valor: BRL(t.custo), sub: "custo do item (se não voltar bom)" },
        ]}
      />
      <div className="panel">
        <h3>
          Por produto <span className="dir">até {Math.round(regras.atencao * 100)}% ok · {Math.round(regras.atencao * 100)}–{Math.round(regras.resolver * 100)}% atenção · acima de {Math.round(regras.resolver * 100)}% resolver (com {regras.minVendas}+ vendas)</span>
        </h3>
        {!r.linhas.length ? (
          <div className="empty">Nenhuma devolução nos últimos {dias} dias.</div>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Produto</th>
                  <th className="num">Vendas</th>
                  <th className="num">Devolvidas</th>
                  <th className="num">%</th>
                  <th className="num">Deixou de entrar</th>
                  <th className="num">Produto perdido</th>
                  <th>Situação</th>
                </tr>
              </thead>
              <tbody>
                {r.linhas.map((l) => {
                  const e = ESTADO[l.estado];
                  const k = `${l.k}|${l.canal?.id}`;
                  return (
                    <Fragment key={k}>
                      <tr className="linha-clicavel" onClick={() => setAberto(aberto === k ? null : k)}>
                        <td>
                          <b>{l.nome}</b> {l.canal && <CanalTag canal={l.canal} />}
                        </td>
                        <td className="num">{l.vendas}</td>
                        <td className="num">{l.devolvidas}</td>
                        <td className="num">{PCT(l.taxa)}</td>
                        <td className="num">{BRL(l.valor)}</td>
                        <td className="num">{BRL(l.custo)}</td>
                        <td>{e.tipo ? <Estado tipo={e.tipo}>{e.txt}</Estado> : <span className="muted-cel">{e.txt}</span>}</td>
                      </tr>
                      {aberto === k && (
                        <tr className="linha-detalhe">
                          <td colSpan={7}>
                            <div className="detalhe-cel">
                              <div>
                                Pedidos: {l.pedidos.map((p) => `${p.pedido} (${p.data.slice(8, 10)}/${p.data.slice(5, 7)})`).join(" · ")}
                              </div>
                              {(l.estado === "resolver" || l.estado === "atencao") && (
                                <div className="muted-cel" style={{ marginTop: 6 }}>
                                  Devolução alta faz a plataforma tirar visibilidade do anúncio. O arquivo não diz o motivo — confira as mensagens dos clientes. Os mais comuns: tamanho diferente do esperado (medidas no título e na 1ª foto, foto com algo pra dar escala), cor/acabamento (foto real, sem filtro) e chegou quebrado (embalagem).
                                </div>
                              )}
                              {l.itemId && l.canal && (
                                <button type="button" className="btn btn-mini" style={{ marginTop: 8 }} onClick={() => abrirAnuncio(l.itemId, l.canal.id)}>
                                  Abrir no Painel do anúncio →
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
