import { useLembrado } from "../hooks/useLembrado.js";
import { configEscada } from "../lib/escada.js";
import { usePedidos } from "../hooks/usePedidos.js";
import { CONVIDAR_DIAS, CONVIDAR_PEDIDOS, afiliadosQueVendem, juntarConversoes } from "../lib/afiliadosShopee.js";
import { assinarSede, lerSede } from "../lib/sedeDados.js";
import { MarcaAba } from "./RampaAgora.jsx";
import GraficoOrigem from "./GraficoOrigem.jsx";
import { Fragment, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { supabase } from "../lib/supabaseClient.js";
import { useLoja } from "../lib/LojaContext.jsx";
import { BRL } from "../lib/format.js";
import { gruposDoSeletor, itemTipoDoId } from "../lib/variacoes.js";
import {
  DIAS_SEM_DIVULGAR,
  STATUS_PARCEIRO,
  comissaoMaxima,
  custoAmostra,
  idPrefixado,
  resumoParceiro,
  statusEfetivo,
  sugestoesAfiliado,
  padraoDoCanal,
  periodosDeAdsDaLoja,
  vendasPorOrigemReais,
} from "../lib/afiliados.js";
import Ajuda from "./Ajuda.jsx";
import CanalTag from "./CanalTag.jsx";
import { estadoSugestaoAfiliado } from "../lib/estados.js";
import TopbarAcoes from "./TopbarAcoes.jsx";
import ConfirmDialog from "./ConfirmDialog.jsx";
import EditarDialog from "./EditarDialog.jsx";
import BuscaItem from "./BuscaItem.jsx";
import ComissaoLoja from "./ComissaoLoja.jsx";

const num = (v) => {
  const x = Number(String(v ?? "").replace(",", "."));
  return isFinite(x) ? x : 0;
};
const pct = (f) => `${Math.round(num(f) * 100)}%`;
const dataBR = (iso) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}` : "—");
const msgV35 = (e) => (/afiliado|schema cache|does not exist/.test(e?.message || "") ? "Falta rodar o supabase/schema_v35.sql no Supabase" : `Não foi possível salvar: ${e?.message}`);

const SUBS_AF = [
  { k: "resultado", rot: "1 · Está compensando?" },
  { k: "comissao", rot: "2 · Comissão" },
  { k: "parceiros", rot: "3 · Parceiros" },
];

export default function Afiliados({ dados, af, regras, linhasAf, mapaAf, hoje, onToast, pedidos, linhasAds }) {
  const { lojaId } = useLoja();
  const { itens, canais } = dados;
  const { config, parceiros, registros, disponivel } = af;
  const [parceiroForm, setParceiroForm] = useState(null); // { parceiro } | { inicial }
  // 3 abas (29/11/2026): Está compensando? · Comissão · Parceiros. Marca = avisos do Início.
  const [subLembrada, setSubLembrada] = useLembrado("ohra:afiliados-sub", "resultado");
  // "Ver em Afiliados" do teste de 15 dias (Início/Hoje) abre direto a aba Comissão.
  const [irTeste, setIrTeste] = useState(() => {
    try {
      return !!sessionStorage.getItem("ohra:af-teste");
    } catch {
      return false;
    }
  });
  // Aviso "vale convidar" do Início abre direto a aba Parceiros (Crescimento grava a sub e avisa).
  useEffect(() => {
    const ouvir = (e) => e.detail && (setIrTeste(false), setSubLembrada(e.detail));
    window.addEventListener("ohra:af-sub", ouvir);
    return () => window.removeEventListener("ohra:af-sub", ouvir);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const ouvir = () => setIrTeste(true);
    window.addEventListener("ohra:af-teste", ouvir);
    return () => window.removeEventListener("ohra:af-teste", ouvir);
  }, []);
  const sub = irTeste ? "comissao" : subLembrada;
  const setSub = (k) => {
    setIrTeste(false);
    setSubLembrada(k);
  };
  const sede = useSyncExternalStore(assinarSede, lerSede, lerSede);
  const marcasAf = useMemo(() => {
    const m = {};
    const ORD = { resolver: 3, atencao: 2, oportunidade: 1 };
    for (const p of sede.pendencias || []) {
      if (!String(p.id).startsWith("af|")) continue;
      const k = /^af\|(divulgou|amostra|convidar)\|/.test(p.id) ? "parceiros" : /^af\|prejuizo/.test(p.id) ? "resultado" : "comissao";
      const t = p.grupo === "resolver" ? "resolver" : p.grupo === "oportunidade" ? "oportunidade" : "atencao";
      if (!m[k] || ORD[t] > ORD[m[k]]) m[k] = t;
    }
    return m;
  }, [sede]);
  const ped = usePedidos();
  const conversoes = useMemo(() => juntarConversoes(ped.importacoes || []), [ped.importacoes]);
  const [excluir, setExcluir] = useState(null);
  const [perVende, setPerVende] = useState(String(CONVIDAR_DIAS));
  const [abertoAf, setAbertoAf] = useState(null);
  const vendem = useMemo(
    () => afiliadosQueVendem({ conversoes, pedidos, parceiros, hoje, dias: perVende === "tudo" ? null : Number(perVende), margemMin: configEscada(dados.cfgLoja).margemMin }),
    [conversoes, pedidos, parceiros, hoje, perVende, dados.cfgLoja]
  );
  const canalShopee = (canais || []).find((c) => c.tipo === "shopee") || null;
  function convidar(f) {
    const am = f.produtos.find((x) => /^[pvk]:/.test(x.id));
    const rede = f.origens[0]?.nome || "";
    setParceiroForm({
      inicial: {
        nome: `@${String(f.afiliado).replace(/^@+/, "")}`,
        rede,
        canal_id: canalShopee?.id,
        comissao: canalShopee ? padraoDoCanal(config, canalShopee.id).comissao ?? null : null,
        amostra_item: am?.id || "",
        status: "convidado",
        observacao: `Já vendia pra loja antes da parceria: ${f.concluidos} pedidos (${BRL(f.compra)}) — ${f.produtos.slice(0, 3).map((x) => `${x.nome} ${x.unidades}`).join(", ")}`,
      },
    });
  }

  // Comissão da LOJA (29/10/2026): as sugestões de item (ativar/usar/subir/descer) saíram — ficam
  // só as dos parceiros (amostra, marcar divulgou).
  const sugestoes = useMemo(
    () => sugestoesAfiliado({ linhas: linhasAf, parceiros, afRegistros: registros, regras, itens, hoje }).filter((sg) => /^(divulgou|amostra)\|/.test(sg.chave)),
    [linhasAf, parceiros, registros, regras, itens, hoje]
  );
  const origem = useMemo(
    () => vendasPorOrigemReais({ pedidos, periodos: periodosDeAdsDaLoja(linhasAds), afRegistros: registros, hoje, conversoes }),
    [registros, pedidos, linhasAds, hoje, conversoes]
  );

  async function mudarStatus(p, status) {
    const campos = { status, status_desde: hoje };
    if (status === "amostra" && !p.amostra_data) campos.amostra_data = hoje;
    const { error } = await supabase.from("afiliados").update(campos).eq("id", p.id);
    if (error) return onToast?.(msgV35(error));
    onToast?.(`${p.nome}: ${STATUS_PARCEIRO.find((s) => s.chave === status)?.rotulo}`);
  }

  async function excluirParceiro() {
    const p = excluir;
    setExcluir(null);
    const { error } = await supabase.from("afiliados").delete().eq("id", p.id);
    if (error) return onToast?.(`Não foi possível excluir: ${error.message}`);
    onToast?.(`${p.nome} excluído (as vendas registradas ficam, sem parceiro)`);
  }

  async function acaoSugestao(a) {
    if (a.tipo === "divulgou") return mudarStatus(a.parceiro, "divulgou");
    if (a.tipo === "amostra")
      return setParceiroForm({
        inicial: { canal_id: a.linha.canal.id, amostra_item: idPrefixado(a.linha.tipo, a.linha.id), comissao: a.linha.conf.comissao ?? a.linha.conf.padrao ?? null },
      });
  }

  if (!supabase)
    return (
      <div className="panel">
        <div className="empty">Configure o Supabase pra usar Afiliados.</div>
      </div>
    );
  if (!disponivel)
    return (
      <div className="panel">
        <h3>Afiliados</h3>
        <div className="empty">
          Falta criar as tabelas de afiliados no banco — rode o <strong>supabase/schema_v35.sql</strong> no SQL Editor do Supabase e recarregue a página.
        </div>
      </div>
    );

  // custo por venda (últimas semanas do gráfico)
  const tot = origem.reduce((a, w) => ({ af: a.af + w.afiliado, com: a.com + w.comissao, ads: a.ads + w.ads, gasto: a.gasto + w.adsGasto }), { af: 0, com: 0, ads: 0, gasto: 0 });

  return (
    <div className="af-pagina">
      <TopbarAcoes aba="crescimento">
        <button type="button" className="btn" onClick={() => setParceiroForm({ inicial: {} })}>
          + Parceiro
        </button>
      </TopbarAcoes>

      <div className="subabas">
        {SUBS_AF.map((x) => (
          <button key={x.k} type="button" className={`btn${sub === x.k ? " primary" : ""}`} onClick={() => setSub(x.k)}>
            {x.rot}
            <MarcaAba tipo={marcasAf[x.k]} />
          </button>
        ))}
      </div>

      {sub === "resultado" && (
        <>
          <ComissaoLoja dados={dados} linhasAf={linhasAf} config={config} pedidos={pedidos} registros={registros} mapaAf={mapaAf} lojaId={lojaId} hoje={hoje} onToast={onToast} parte="resultado" />
      <div className="panel">
        <h3 className="section-title">
          <span>Vendas por origem</span>
          <span className="h3-contagem">pedidos de todos os anúncios, por semana</span>
        </h3>
        <GraficoOrigem semanas={origem} />
        <div className="cmp-custo">
          <div>
            <small>Custo por venda via afiliado</small>
            <b>{tot.af ? BRL(tot.com / tot.af) : "—"}</b>
            <span className="muted-cel"> · só paga se vender</span>
          </div>
          <div>
            <small>Custo por venda via Ads</small>
            <b>{tot.ads ? BRL(tot.gasto / tot.ads) : "—"}</b>
            <span className="muted-cel"> · paga pelo clique</span>
          </div>
        </div>
      </div>

        </>
      )}
      {sub === "comissao" && <ComissaoLoja dados={dados} linhasAf={linhasAf} config={config} pedidos={pedidos} registros={registros} mapaAf={mapaAf} lojaId={lojaId} hoje={hoje} onToast={onToast} />}
      {sub === "parceiros" && (
        <>
      <QuemVende vendem={vendem} temRelatorio={conversoes.length > 0} per={perVende} setPer={setPerVende} aberto={abertoAf} setAberto={setAbertoAf} onConvidar={convidar} onVerParceiro={(p) => setParceiroForm({ parceiro: p })} />
      <div className="panel">
        <h3 className="section-title">
          <span>Sugestões</span>
          <span className="h3-contagem">{sugestoes.length || "nenhuma agora"}</span>
        </h3>
        {!sugestoes.length ? (
          <div className="empty">Nada com os parceiros agora.</div>
        ) : (
          <ul className="sug-af">
            {sugestoes.map((sg) => (
              <li key={sg.chave}>
                <span className={`sug-af-ic st-${estadoSugestaoAfiliado(sg)}`}>{sg.icone}</span>
                <div>
                  <b>{sg.titulo}</b>
                  <div className="sub-linha">{sg.texto}</div>
                </div>
                {sg.acao && (
                  <button type="button" className="btn btn-mini" onClick={() => acaoSugestao(sg.acao)}>
                    {sg.acao.rotulo}
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="panel">
        <h3 className="section-title">
          <span>
            Parceiros
            <Ajuda texto={`Campanhas exclusivas e amostras. Status: convidado → amostra enviada → divulgou → ativo → parado. Amostra enviada há mais de ${DIAS_SEM_DIVULGAR} dias sem post aparece como parado. Custo da amostra = custo de produção + embalagem das peças (ao vivo) + o frete que você informar. Retorno = lucro gerado pelas vendas dele (já sem comissão) ÷ custo da amostra.`} />
          </span>
          <button type="button" className="btn btn-mini" onClick={() => setParceiroForm({ inicial: {} })}>
            + Parceiro
          </button>
        </h3>
        {!parceiros.length ? (
          <div className="empty">Nenhum parceiro ainda. Quando tiver um item com boas avaliações, a sugestão “mandar amostra” aparece aqui embaixo.</div>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Parceiro</th>
                  <th>Status</th>
                  <th>Amostra</th>
                  <th className="num">Custo amostra</th>
                  <th className="num">Comissão</th>
                  <th className="num">Vendas</th>
                  <th className="num">Comissão paga</th>
                  <th className="num">Retorno da amostra</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {parceiros.map((p) => {
                  const r = resumoParceiro(p, { registros, mapaLinhas: mapaAf, itens });
                  const st = statusEfetivo(p, hoje, registros);
                  const canal = canais.find((c) => c.id === p.canal_id);
                  const amostraItem = r.amostra?.item;
                  // comissão do parceiro acima da máxima do item da amostra?
                  const linhaAm = p.amostra_item_id && canal ? mapaAf.get(`${p.amostra_item_tipo}|${p.amostra_item_id}|${canal.id}`) : null;
                  const acima = linhaAm && !linhaAm.emRampa && p.comissao != null && num(p.comissao) > linhaAm.max + 1e-9;
                  return (
                    <tr key={p.id}>
                      <td>
                        <b>{p.nome}</b>
                        <div className="sub-linha">
                          {[p.nicho, p.rede].filter(Boolean).join(" · ")}
                          {canal && (
                            <>
                              {p.nicho || p.rede ? " · " : ""}
                              <CanalTag canal={canal} />
                            </>
                          )}
                        </div>
                      </td>
                      <td>
                        <select className="select-status" value={p.status} onChange={(e) => mudarStatus(p, e.target.value)}>
                          {STATUS_PARCEIRO.map((s) => (
                            <option key={s.chave} value={s.chave}>
                              {s.rotulo}
                            </option>
                          ))}
                        </select>
                        {st.auto && <div className="sub-num neg">parado · {st.dias} dias sem divulgar</div>}
                        {st.vendeu > 0 && <div className="sub-num pos">já vendeu {st.vendeu} — marque “divulgou”</div>}
                      </td>
                      <td>
                        {amostraItem ? (
                          <>
                            {amostraItem.nome}
                            {num(p.amostra_qtd) > 1 ? ` × ${p.amostra_qtd}` : ""}
                            <div className="sub-linha">
                              {p.amostra_data ? `enviada ${dataBR(p.amostra_data)}` : "a enviar"}
                              {p.status === "amostra" && st.dias != null && !st.auto ? ` · ${st.dias} dia${st.dias === 1 ? "" : "s"}` : ""}
                            </div>
                          </>
                        ) : (
                          <span className="muted-cel">—</span>
                        )}
                      </td>
                      <td className="num">
                        {r.amostra ? (
                          <>
                            {BRL(r.amostra.total)}
                            <div className="sub-num">
                              peças {BRL(r.amostra.pecas)}
                              {r.amostra.frete ? ` + frete ${BRL(r.amostra.frete)}` : ""}
                            </div>
                          </>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td className={`num${acima ? " neg" : ""}`}>
                        {p.comissao != null ? pct(p.comissao) : "—"}
                        {acima && <div className="sub-num">máx. {pct(linhaAm.max)}</div>}
                      </td>
                      <td className="num">{r.vendas || (p.status === "convidado" ? "—" : 0)}</td>
                      <td className="num">{r.comissao ? BRL(r.comissao) : "—"}</td>
                      <td className="num">
                        {r.retorno != null ? (
                          <>
                            <b className={r.retorno >= 1 ? "pos" : "neg"}>{r.retorno.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}×</b>
                            <div className="sub-num">lucro {BRL(r.lucro)}</div>
                          </>
                        ) : r.vendas ? (
                          <span className="sub-num">lucro {BRL(r.lucro)}</span>
                        ) : p.status === "amostra" || p.status === "divulgou" ? (
                          <span className="muted-cel">aguardando vendas</span>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td className="num">
                        <div className="acoes-linha">
                          <button type="button" className="link-btn" onClick={() => setParceiroForm({ parceiro: p })} title="Editar">
                            ✎
                          </button>
                          <button type="button" className="link-btn" onClick={() => setExcluir(p)} title="Excluir">
                            ×
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

          <ComissaoLoja dados={dados} linhasAf={linhasAf} config={config} pedidos={pedidos} registros={registros} mapaAf={mapaAf} lojaId={lojaId} hoje={hoje} onToast={onToast} parte="proposta" />
        </>
      )}

      {parceiroForm && (
        <ParceiroDialog
          parceiro={parceiroForm.parceiro || null}
          inicial={parceiroForm.inicial || {}}
          itens={itens}
          canais={canais}
          mapaAf={mapaAf}
          hoje={hoje}
          lojaId={lojaId}
          onToast={onToast}
          onClose={() => setParceiroForm(null)}
        />
      )}
      {excluir && (
        <ConfirmDialog
          titulo="Excluir parceiro"
          mensagem={`Excluir ${excluir.nome}? As vendas já registradas continuam, só sem o parceiro.`}
          confirmarLabel="Excluir"
          perigo
          onConfirm={excluirParceiro}
          onCancel={() => setExcluir(null)}
        />
      )}
    </div>
  );
}

function ParceiroDialog({ parceiro, inicial, itens, canais, mapaAf, hoje, lojaId, onToast, onClose }) {
  const base = parceiro || {};
  const [f, setF] = useState(() => ({
    nome: base.nome || inicial.nome || "",
    rede: base.rede || inicial.rede || "",
    nicho: base.nicho || "",
    canal_id: base.canal_id || inicial.canal_id || canais[0]?.id || "",
    comissao: base.comissao != null ? String(Math.round(num(base.comissao) * 1000) / 10).replace(".", ",") : inicial.comissao != null ? String(Math.round(inicial.comissao * 100)) : "",
    status: base.status || inicial.status || (inicial.amostra_item ? "amostra" : "convidado"),
    amostra_item: base.amostra_item_id ? idPrefixado(base.amostra_item_tipo, base.amostra_item_id) : inicial.amostra_item || "",
    amostra_qtd: String(base.amostra_qtd || 1),
    amostra_data: base.amostra_data || (inicial.amostra_item && inicial.status !== "convidado" ? hoje : ""),
    amostra_frete: base.amostra_frete != null ? String(base.amostra_frete).replace(".", ",") : "",
    observacao: base.observacao || inicial.observacao || "",
  }));
  const set = (k) => (e) => setF((p) => ({ ...p, [k]: e.target.value }));
  const grupos = useMemo(() => gruposDoSeletor(itens), [itens]);
  const tipo = f.amostra_item ? itemTipoDoId(f.amostra_item) : null;
  const ca = f.amostra_item ? custoAmostra({ amostra_item_tipo: tipo, amostra_item_id: f.amostra_item.slice(2), amostra_qtd: num(f.amostra_qtd) || 1, amostra_frete: num(f.amostra_frete) }, itens) : null;
  const linhaAm = f.amostra_item && f.canal_id ? mapaAf.get(`${tipo}|${f.amostra_item.slice(2)}|${f.canal_id}`) : null;
  const maxAm = linhaAm && !linhaAm.emRampa ? comissaoMaxima(linhaAm.preco, linhaAm.lucro, linhaAm.cfg) : null;

  async function salvar() {
    if (!f.nome.trim()) return onToast?.("Informe o nome ou @ do parceiro");
    if (f.comissao !== "" && !(num(f.comissao) > 0 && num(f.comissao) < 100)) return onToast?.("Comissão entre 0 e 100%");
    const campos = {
      nome: f.nome.trim(),
      rede: f.rede.trim() || null,
      nicho: f.nicho.trim() || null,
      canal_id: f.canal_id || null,
      comissao: f.comissao === "" ? null : num(f.comissao) / 100,
      status: f.status,
      amostra_item_tipo: f.amostra_item ? tipo : null,
      amostra_item_id: f.amostra_item ? f.amostra_item.slice(2) : null,
      amostra_qtd: Math.max(1, Math.round(num(f.amostra_qtd) || 1)),
      amostra_data: f.amostra_item && f.amostra_data ? f.amostra_data : null,
      amostra_frete: f.amostra_frete === "" ? null : num(f.amostra_frete),
      observacao: f.observacao.trim() || null,
    };
    if (!parceiro || parceiro.status !== f.status) campos.status_desde = hoje;
    setSalvando(true);
    const { error } = parceiro
      ? await supabase.from("afiliados").update(campos).eq("id", parceiro.id)
      : await supabase.from("afiliados").insert({ ...campos, loja_id: lojaId || null });
    setSalvando(false);
    if (error) return onToast?.(msgV35(error));
    onToast?.(parceiro ? `${campos.nome} atualizado` : `${campos.nome} adicionado`);
    onClose();
  }

  return (
    <EditarDialog titulo={parceiro ? `Editar ${parceiro.nome}` : "Novo parceiro"} salvando={salvando} onSalvar={salvar} onCancelar={onClose} salvarLabel={parceiro ? "Salvar" : "Adicionar"} classe="modal-box-md">
      <div className="grid-auto">
        <div className="field">
          <label>Nome ou @</label>
          <input type="text" value={f.nome} onChange={set("nome")} placeholder="@perfil" />
        </div>
        <div className="field">
          <label>Rede</label>
          <input type="text" value={f.rede} onChange={set("rede")} placeholder="Instagram, TikTok, grupo…" />
        </div>
        <div className="field">
          <label>Nicho</label>
          <input type="text" value={f.nicho} onChange={set("nicho")} placeholder="decoração, pets…" />
        </div>
        <div className="field">
          <label>Canal</label>
          <select value={f.canal_id} onChange={set("canal_id")}>
            {canais.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nome}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label>Comissão (%)</label>
          <input type="text" inputMode="decimal" value={f.comissao} onChange={set("comissao")} placeholder="ex.: 15" />
        </div>
        <div className="field">
          <label>Status</label>
          <select value={f.status} onChange={set("status")}>
            {STATUS_PARCEIRO.map((s) => (
              <option key={s.chave} value={s.chave}>
                {s.rotulo}
              </option>
            ))}
          </select>
        </div>
      </div>
      <h4 className="sub-titulo-modal">Amostra (opcional)</h4>
      <div className="field">
        <label>Item enviado</label>
        <BuscaItem grupos={grupos} value={f.amostra_item} onChange={(id) => setF((p) => ({ ...p, amostra_item: id }))} vazio="— sem amostra —" />
      </div>
      {f.amostra_item && (
        <div className="grid-auto">
          <div className="field">
            <label>Quantidade</label>
            <input type="number" min="1" value={f.amostra_qtd} onChange={set("amostra_qtd")} />
          </div>
          <div className="field">
            <label>Data de envio</label>
            <input type="date" value={f.amostra_data} onChange={set("amostra_data")} />
          </div>
          <div className="field">
            <label>Frete (R$)</label>
            <input type="text" inputMode="decimal" value={f.amostra_frete} onChange={set("amostra_frete")} placeholder="0,00" />
          </div>
        </div>
      )}
      {ca && (
        <p className="hint">
          Custo da amostra: <b>{BRL(ca.total)}</b> (peças {BRL(ca.pecas)}
          {ca.frete ? ` + frete ${BRL(ca.frete)}` : ""}).
          {maxAm != null &&
            ` Comissão desse item no canal: recomendada ${linhaAm.recomendada != null ? pct(linhaAm.recomendada) : "— (sem espaço acima da sua margem)"} · máxima ${maxAm >= 0.01 ? pct(maxAm) : "sem folga"}.`}
          {linhaAm?.emRampa && " Item em rampa abaixo do alvo: ainda sem folga pra comissão."}
          {maxAm != null && f.comissao !== "" && num(f.comissao) / 100 > maxAm + 1e-9 && <b className="neg"> A comissão do parceiro passa da máxima.</b>}
        </p>
      )}
      <div className="field">
        <label>Observação</label>
        <input type="text" value={f.observacao} onChange={set("observacao")} />
      </div>
    </EditarDialog>
  );
}

// "Quem já vende pra você" (01/12/2026): afiliados do relatório de conversão da Shopee,
// pra achar quem vale virar parceiro. Só lê (lib/afiliadosShopee.js → afiliadosQueVendem).
const ROT_TEND = { subindo: "↑ subindo", caindo: "↓ caindo", igual: "→ estável" };
function QuemVende({ vendem, temRelatorio, per, setPer, aberto, setAberto, onConvidar, onVerParceiro }) {
  const vale = vendem.filter((f) => f.vale).length;
  const arroba = (a) => `@${String(a).replace(/^@+/, "")}`;
  return (
    <div className="panel">
      <h3 className="section-title">
        <span>
          Quem já vende pra você
          <Ajuda texto={`Afiliados que já trouxeram pedidos, pelo relatório de conversão da Shopee (Atualizar dados → Shopee → Afiliados). “Vale convidar” = pelo menos ${CONVIDAR_PEDIDOS} pedidos concluídos no período (1 nos últimos 30 dias), margem média depois da comissão acima da sua margem mínima (Metas de preço) e ainda não é seu parceiro. Quem dá mais lucro aparece primeiro. Direto = vendeu o produto do link dele; indireto = o cliente entrou pelo link e comprou outro produto seu. Só aparece quem já vendeu — quem divulga e não vende a Shopee não exporta. O arquivo não traz contato: o convite é pela Shopee ou pela rede dele.`} />
        </span>
        <span className="h3-contagem">
          <select value={per} onChange={(e) => setPer(e.target.value)}>
            <option value="30">últimos 30 dias</option>
            <option value="90">últimos 90 dias</option>
            <option value="tudo">tudo</option>
          </select>
        </span>
      </h3>
      {!temRelatorio ? (
        <div className="alerta alerta-neutro">
          <b>Importe o relatório de afiliados da Shopee</b> em Atualizar dados → Shopee → “Afiliados (conversão de pedidos)”: aí aparece aqui quem já vende os seus produtos.
        </div>
      ) : !vendem.length ? (
        <div className="empty">Nenhum afiliado vendeu pra você neste período.</div>
      ) : (
        <>
          {vale > 0 && (
            <p className="hint">
              <b className="st st-oportunidade">↑ {vale} {vale === 1 ? "vale convidar" : "valem convidar"}</b> — vendem bem e deixam lucro depois da comissão.
            </p>
          )}
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Afiliado</th>
                  <th className="num">Pedidos</th>
                  <th className="num">Unidades</th>
                  <th className="num">Vendeu</th>
                  <th className="num">Comissão</th>
                  <th className="num">Seu lucro (depois da comissão)</th>
                  <th>O que vende</th>
                  <th>Última · tendência</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {vendem.map((f) => (
                  <Fragment key={f.afiliado}>
                    <tr className="linha-clicavel" onClick={() => setAberto(aberto === f.afiliado ? null : f.afiliado)}>
                      <td>
                        <b>{arroba(f.afiliado)}</b>
                        {f.origens.length > 0 && <div className="muted-cel">{f.origens.map((o) => o.nome).join(" · ")}</div>}
                      </td>
                      <td className="num">
                        {f.concluidos}
                        {f.pendentes > 0 && <div className="muted-cel">+{f.pendentes} pendente{f.pendentes === 1 ? "" : "s"}</div>}
                      </td>
                      <td className="num">{f.unidades}</td>
                      <td className="num">{BRL(f.compra)}</td>
                      <td className="num">
                        {f.concluidos ? BRL(f.despesas) : "—"}
                        {f.compra > 0 && f.despesas > 0 && <div className="muted-cel">{((f.despesas / f.compra) * 100).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}% do vendido</div>}
                      </td>
                      <td className={`num${f.lucroDepois < 0 ? " neg" : ""}`}>
                        {f.concluidos ? BRL(f.lucroDepois) : "—"}
                        {f.margem != null && f.concluidos > 0 && <div className={`muted-cel${f.margem < f.margemMin ? " neg" : ""}`}>margem {(f.margem * 100).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%{f.margem < f.margemMin ? ` (abaixo de ${Math.round(f.margemMin * 100)}%)` : ""}</div>}
                        {f.semLucro && f.concluidos > 0 && <div className="muted-cel">pedido sem par na Olist</div>}
                      </td>
                      <td>
                        {f.produtos.slice(0, 2).map((x) => `${x.nome} ${x.unidades}`).join(" · ")}
                        {f.produtos.length > 2 && <span className="muted-cel"> +{f.produtos.length - 2}</span>}
                      </td>
                      <td>
                        {dataBR(f.ultima)}
                        {f.tendencia && <div className="muted-cel">{ROT_TEND[f.tendencia]}</div>}
                      </td>
                      <td onClick={(e) => e.stopPropagation()}>
                        {f.parceiro ? (
                          <button type="button" className="link-btn" onClick={() => onVerParceiro(f.parceiro)}>
                            <span className="st st-info">já é parceiro</span>
                          </button>
                        ) : (
                          <>
                            {f.vale && <span className="st st-oportunidade">↑ vale convidar</span>}{" "}
                            <button type="button" className={`btn btn-mini${f.vale ? " primary" : ""}`} onClick={() => onConvidar(f)}>
                              Convidar como parceiro
                            </button>
                          </>
                        )}
                      </td>
                    </tr>
                    {aberto === f.afiliado && (
                      <tr className="linha-detalhe">
                        <td colSpan={9}>
                          <div className="detalhe-cel">
                            <div>
                              <b>Pedidos:</b> {f.diretos} direto{f.diretos === 1 ? "" : "s"} (vendeu o produto do link) · {f.indiretos} indireto{f.indiretos === 1 ? "" : "s"} (entrou pelo link e comprou outro) · comissão + taxa {BRL(f.despesas)}
                            </div>
                            <div>
                              <b>Últimos 30 dias:</b> {f.recente} pedido{f.recente === 1 ? "" : "s"} · 30 dias antes: {f.antes}
                            </div>
                            <div>
                              <b>Produtos:</b> {f.produtos.map((x) => `${x.nome} (${x.unidades})`).join(" · ") || "—"}
                            </div>
                          </div>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
