import { useMemo, useState } from "react";
import { BRL, PCT, arredondarPreco } from "../lib/format.js";
import { supabase } from "../lib/supabaseClient.js";
import { useLoja } from "../lib/LojaContext.jsx";
import SeletorItens from "./SeletorItens.jsx";
import TopbarAcoes from "./TopbarAcoes.jsx";
import { useEscada } from "../hooks/useEscada.js";
import { MARKUP_PADRAO, canalEmMarkup, configEscada, escadaDoProduto, markupDoCanal, precoPorMarkup } from "../lib/escada.js";
import { ATACADO_PADRAO, arredBaixo, configAtacado, melhorOpcao, orcarPedido, proximaFaixa, rotuloFaixa } from "../lib/vendaDireta.js";
import { ordenarCanais } from "../lib/canais.js";
import Ajuda from "./Ajuda.jsx";

const PADROES = { freteLote: 0, imposto: 0, custosFixos: 2 };
const virgula = (v) => String(Math.round(Number(v) * 100) / 100).replace(".", ",");

// Encomenda em volume (venda direta; refeita em 17/12/2026): ATACADO pela
// REFERÊNCIA = o menor preço por peça já anunciado no canal escolhido (o maior
// kit/variação com preço salvo) × peças → PEDIDA (−X%, arredondada pra baixo)
// e FECHA ATÉ (−Y%, pra cima), nunca abaixo do PISO (custo + trabalho manual +
// lucro mínimo = % do custo); compara com o lucro pelo anúncio. Abaixo da 1ª
// faixa vale o VAREJO DIRETO (canal próprio em markup). + PERSONALIZAÇÃO.
// Conta única em lib/vendaDireta.js; esta tela só mostra e salva.
export default function OrcamentoVolume({ onToast }) {
  const { lojaId, atualizar } = useLoja();
  const { itens, canais, precos, concorrentes, cfgLoja, cfgDoProduto, agoraDe } = useEscada();
  const [canalRefId, setCanalRefId] = useState("");
  const [precoTxt, setPrecoTxt] = useState(""); // preço das peças escolhido (vazio = pedida)
  const [minPecaTxt, setMinPecaTxt] = useState(""); // minutos por peça neste orçamento (vazio = da loja)
  const [itensLote, setItensLote] = useState([]); // [{ itemId, quantidade }]
  const [freteLote, setFreteLote] = useState(PADROES.freteLote);
  const [imposto, setImposto] = useState(PADROES.imposto);
  const [custosFixos, setCustosFixos] = useState(PADROES.custosFixos);
  const [pers, setPers] = useState({ ativa: false, porPeca: null, arte: null, isentarArte: null, isentarArteMin: null });
  const [nomePedido, setNomePedido] = useState("");
  const [salvando, setSalvando] = useState(false);
  const [regras, setRegras] = useState(null); // edição das faixas da loja

  const [lojaAnterior, setLojaAnterior] = useState(lojaId);
  if (lojaId !== lojaAnterior) {
    setLojaAnterior(lojaId);
    setItensLote([]);
    setPrecoTxt("");
  }

  const n = (v) => {
    const x = Number(v);
    return isFinite(x) ? x : 0;
  };

  const cfgA = configAtacado(cfgLoja);
  const cfgL = configEscada(cfgLoja, null);
  // Personalização: padrões da loja, editáveis só neste orçamento.
  const persEf = {
    ativa: pers.ativa,
    porPeca: pers.porPeca ?? cfgA.porPeca,
    arte: pers.arte ?? cfgA.arte,
    isentarArte: pers.isentarArte ?? cfgA.isentarArte,
    isentarArteMin: pers.isentarArteMin ?? cfgA.isentarArteMin,
  };

  // Varejo direto (abaixo da 1ª faixa): o canal próprio em markup (o 1º que
  // tiver); sem nenhum, um canal direto sem taxa com markup padrão.
  const canalVarejo = useMemo(() => {
    const c = canais.find((x) => canalEmMarkup(x));
    return c || { id: "__direto", nome: "venda direta", tipo: "custom", comissao_pct: 0, taxa_fixa: 0, imposto_pct: 0, custos_fixos_pct: 0, modo_preco: "markup", markup: MARKUP_PADRAO };
  }, [canais]);

  // Catálogo: custo por unidade SEM o frete (o frete aqui é o do pedido).
  const catalogoProdutos = useMemo(
    () =>
      itens.map((it) => ({
        id: it.id,
        nome: it.tipo === "Kit" ? `[Kit] ${it.nome}` : it.nome,
        sku: it.sku || "",
        preco:
          it.tipo === "Variação"
            ? arredondarPreco((it.custoProducao || 0) + (it.embalagem || 0) + (it.calc?.ajuste || 0))
            : it.tipo === "Produto"
            ? arredondarPreco(it.custoTotal - (it.freteProduto || 0))
            : arredondarPreco(it.custoTotal || 0),
        unidade: "un",
      })),
    [itens]
  );

  // Canal da REFERÊNCIA (padrão: Shopee, senão o 1º marketplace).
  const canaisRef = useMemo(() => ordenarCanais((canais || []).filter((c) => !canalEmMarkup(c))), [canais]);
  const canalRef = canaisRef.find((c) => c.id === canalRefId) || canaisRef.find((c) => c.tipo === "shopee") || canaisRef[0] || null;

  // Opções anunciadas da família do item no canal (produto + variações; kit =
  // ele mesmo), no preço de AGORA (rampa) — a de menor preço por peça é a
  // referência; o lucro dela por peça dá o "lucro pelo anúncio".
  function referenciaDe(item) {
    if (!item || !canalRef) return null;
    const pid = item.id.startsWith("p:") ? item.id.slice(2) : item.tipo === "Variação" ? item.produtoId : null;
    const familia = pid ? itens.filter((x) => x.id === `p:${pid}` || (x.tipo === "Variação" && x.produtoId === pid)) : [item];
    const opcoes = familia
      .map((x) => {
        const a = agoraDe(x, canalRef);
        return a?.agora?.preco > 0 ? { nome: x.tipo === "Variação" ? `${x.pecas} un.` : x.tipo === "Kit" ? "kit" : "1 un.", pecas: x.pecas || 1, preco: a.agora.preco, lucro: a.agora.lucro } : null;
      })
      .filter(Boolean);
    return melhorOpcao(opcoes);
  }

  const linhas = itensLote
    .filter((it) => it.itemId && n(it.quantidade) > 0)
    .map((it) => {
      const c = catalogoProdutos.find((x) => x.id === it.itemId);
      const item = itens.find((i) => i.id === it.itemId);
      const qtd = n(it.quantidade);
      const pecasUn = item?.pecas || 1;
      const m = referenciaDe(item);
      const custo = n(c?.preco);
      const varejoUn = precoPorMarkup(custo, markupDoCanal(canalVarejo, item?.produtoId ? cfgDoProduto(item.produtoId) : cfgL)) || 0;
      return {
        id: it.itemId,
        nome: c?.nome || "",
        custo,
        qtd,
        pecasUn,
        ref: m ? m.porPeca * pecasUn * qtd : varejoUn * qtd,
        lucroAnuncio: m && m.lucroPeca != null ? m.lucroPeca * pecasUn * qtd : null,
        semRef: !m,
        melhor: m,
      };
    });

  // Varejo direto de uma linha: produto = escada do canal próprio (avulso por
  // markup + curva pra 2–9 un.); variação/kit = custo × markup por unidade.
  function varejoDe(l) {
    const item = itens.find((i) => i.id === l.id);
    if (item?.id.startsWith("p:")) {
      const pid = item.id.slice(2);
      const d = escadaDoProduto({ produtoId: pid, canal: canalVarejo, itens, precos, concorrentes, cfg: cfgDoProduto(pid), quantidadesExtras: l.qtd > 1 ? [l.qtd] : [] });
      if (d?.escada) {
        if (l.qtd <= 1) return d.p1 * l.qtd;
        const linha = d.escada.linhas.find((x) => x.n === l.qtd);
        if (linha?.sugerido > 0) return linha.sugerido;
        return d.p1 * l.qtd;
      }
    }
    const p = precoPorMarkup(l.custo, markupDoCanal(canalVarejo, item?.produtoId ? cfgDoProduto(item.produtoId) : cfgL));
    return (p || 0) * l.qtd;
  }

  const totalPct = (n(imposto) + n(custosFixos)) / 100;
  const precoEscolhido = Number(String(precoTxt).replace(",", "."));
  const base = { linhas, cfgA, totalPct, margemMin: cfgL.margemMin, pers: persEf, frete: n(freteLote), varejoDe, minPeca: minPecaTxt === "" ? null : n(String(minPecaTxt).replace(",", ".")) };
  const orc = orcarPedido({ ...base, precoPecas: precoEscolhido > 0 ? precoEscolhido : null });
  const at = orc?.atacado || null;
  const prox = orc ? proximaFaixa(orc.pecas, cfgA) : null;
  const refPeca = at && orc.pecas > 0 ? at.referencia / orc.pecas : null;
  const proxPreco = prox && refPeca ? arredBaixo(refPeca * prox.min * (1 - prox.pedida)) / prox.min : null;
  const umItem = linhas.length === 1;
  // Os 3 preços com o resultado de cada um (mesma conta do orcarPedido).
  const cenario = (v) => (v > 0 ? orcarPedido({ ...base, precoPecas: v }) : null);

  async function salvar() {
    const nome = nomePedido.trim();
    if (!nome) return onToast?.("Dê um nome ao pedido antes de salvar");
    if (!supabase) return onToast?.("Histórico indisponível (Supabase não configurado)");
    if (!orc) return onToast?.("Adicione pelo menos um item antes de salvar");
    setSalvando(true);
    const base = {
      nome,
      quantidade: Math.round(orc.pecas) || 1,
      custo_total: arredondarPreco(orc.custo + orc.frete),
      preco: arredondarPreco(orc.total),
      lucro: arredondarPreco(orc.lucro),
      margem: orc.margem,
      ...(lojaId ? { loja_id: lojaId } : {}),
    };
    const extra = { personalizacao: orc.personalizacao, arte: orc.arte, frete: orc.frete, valor_pecas: orc.valorPecas };
    let { error } = await supabase.from("orcamentos_avulsos").insert({ ...base, ...extra });
    let semColunas = false;
    if (error && /personalizacao|arte|valor_pecas|frete|column/i.test(error.message || "")) {
      semColunas = true;
      ({ error } = await supabase.from("orcamentos_avulsos").insert(base));
    }
    setSalvando(false);
    if (error) return onToast?.("Não foi possível salvar agora — tente de novo");
    onToast?.(semColunas ? "Salvo (sem o detalhe da personalização — rode o SQL v43)" : "Orçamento salvo em Orçamentos salvos");
    setNomePedido("");
  }

  // ---- Regras da loja (faixas + padrões de personalização)
  const pct100 = (v) => virgula(Math.round(Number(v) * 1000) / 10);
  function abrirRegras() {
    setRegras({
      faixas: cfgA.faixas.map((f) => ({ min: String(f.min), pedida: pct100(f.pedida), fecha: pct100(f.fecha) })),
      horaValor: virgula(cfgA.horaValor),
      minPeca: virgula(cfgA.minPeca),
      lucroMinPct: pct100(cfgA.lucroMinPct),
      arte: virgula(cfgA.arte),
      porPeca: virgula(cfgA.porPeca),
      isentarArte: cfgA.isentarArte,
      isentarArteMin: String(cfgA.isentarArteMin),
    });
  }
  const numTxt = (t) => Number(String(t ?? "").trim().replace(",", "."));
  async function salvarRegras() {
    const faixas = regras.faixas
      .map((f) => ({ min: Math.round(numTxt(f.min)), pedida: Math.max(0, numTxt(f.pedida) || 0) / 100, fecha: Math.max(0, numTxt(f.fecha) || 0) / 100 }))
      .filter((f) => f.min > 0);
    if (!faixas.length) return onToast?.("Informe ao menos uma faixa (a partir de N un.)");
    if (faixas.some((f) => f.pedida >= 0.9 || f.fecha >= 0.9)) return onToast?.("Desconto precisa ficar abaixo de 90%");
    if (faixas.some((f) => f.fecha < f.pedida)) return onToast?.("O “fecha até” precisa ter desconto igual ou maior que a pedida");
    const atacado = {
      faixas: faixas.sort((a, b) => a.min - b.min),
      horaValor: Math.max(0, numTxt(regras.horaValor) || 0),
      minPeca: Math.max(0, numTxt(regras.minPeca) || 0),
      lucroMinPct: Math.max(0, numTxt(regras.lucroMinPct) || 0) / 100,
      arte: Math.max(0, numTxt(regras.arte) || 0),
      porPeca: Math.max(0, numTxt(regras.porPeca) || 0),
      isentarArte: !!regras.isentarArte,
      isentarArteMin: Math.max(1, Math.round(numTxt(regras.isentarArteMin) || 100)),
    };
    const r = await atualizar(lojaId, { configEscada: { ...(cfgLoja || {}), atacado } });
    if (!r.ok) return onToast?.(/config_escada|column/i.test(r.error || "") ? "Rode o SQL v27 no Supabase pra salvar as regras" : `Não foi possível salvar: ${r.error}`);
    setRegras(null);
    onToast?.("Regras do atacado salvas pra loja");
  }

  if (!supabase) {
    return (
      <div className="panel">
        <h3>Encomenda em volume</h3>
        <div className="empty">Indisponível — configure VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY para ativar.</div>
      </div>
    );
  }

  function limparTudo() {
    setItensLote([]);
    setFreteLote(PADROES.freteLote);
    setImposto(PADROES.imposto);
    setCustosFixos(PADROES.custosFixos);
    setPers({ ativa: false, porPeca: null, arte: null, isentarArte: null, isentarArteMin: null });
    setPrecoTxt("");
    setMinPecaTxt("");
  }

  const textoFaixas = cfgA.faixas.map((f) => `${rotuloFaixa(f, cfgA)}: pedida −${pct100(f.pedida)}% · fecha até −${pct100(f.fecha)}%`).join(" · ");

  return (
    <>
      <TopbarAcoes aba="orcamento">
        <button type="button" className="btn" onClick={limparTudo}>
          Limpar
        </button>
      </TopbarAcoes>
      <div className="grid2">
        <div>
          <div className="panel">
            <h3 className="section-title">
              <span>
                Produtos e quantidades
                <Ajuda texto="Pedido direto (fora do marketplace). A faixa de atacado vale pelo TOTAL de peças do pedido. O preço parte da referência: o menor preço por peça que você já anuncia no canal escolhido (o maior kit com preço salvo, no preço de agora) × as peças. Daí saem a pedida e o “fecha até”, nunca abaixo do piso (custo + seu trabalho + lucro mínimo). Abaixo da 1ª faixa vale o varejo direto (canal próprio por markup). O frete do pedido é repassado ao cliente (entra no total, não no lucro)." />
              </span>
            </h3>
            {catalogoProdutos.length === 0 ? (
              <div className="empty">Cadastre um produto em Cadastros → Produtos primeiro.</div>
            ) : (
              <SeletorItens catalogo={catalogoProdutos} itens={itensLote} onChange={setItensLote} rotuloVazio="Cadastre um produto em Cadastros → Produtos primeiro." />
            )}
            <div className="row3" style={{ marginTop: 12 }}>
              <div className="field" style={{ marginBottom: 0 }}>
                <label>Frete do pedido (R$)</label>
                <input type="number" step="0.01" min="0" value={freteLote} onChange={(e) => setFreteLote(e.target.value)} />
              </div>
              <div className="field" style={{ marginBottom: 0 }}>
                <label>Imposto (%)</label>
                <input type="number" step="0.1" value={imposto} onChange={(e) => setImposto(e.target.value)} />
              </div>
              <div className="field" style={{ marginBottom: 0 }}>
                <label>Custos fixos (%)</label>
                <input type="number" step="0.1" value={custosFixos} onChange={(e) => setCustosFixos(e.target.value)} />
              </div>
            </div>
            <div className="row3" style={{ marginTop: 10 }}>
              <div className="field" style={{ marginBottom: 0 }}>
                <label>
                  Comparar com o canal
                  <Ajuda texto="De onde vem a referência: o menor preço por peça que você anuncia nesse canal. Também é o canal do “lucro pelo anúncio” (quanto você lucraria vendendo esse volume no seu melhor kit, pagando a taxa em cada kit)." />
                </label>
                <select value={canalRef?.id || ""} onChange={(e) => setCanalRefId(e.target.value)}>
                  {canaisRef.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.nome}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field" style={{ marginBottom: 0 }}>
                <label>
                  Trabalho por peça (min)
                  <Ajuda texto={`Minutos de trabalho manual por peça que não estão no custo do produto (pôr argola, embalar uma por uma, separar, conferir). Vazio = o padrão da loja. Entra no piso e sai do lucro, a ${BRL(cfgA.horaValor)}/hora.`} />
                </label>
                <input type="text" inputMode="decimal" placeholder={`${virgula(cfgA.minPeca)} (da loja)`} value={minPecaTxt} onChange={(e) => setMinPecaTxt(e.target.value)} />
              </div>
            </div>
          </div>

          <div className="panel">
            <h3 className="section-title">
              <span>
                Personalização
                <Ajuda texto="Arte/preparação é cobrada uma vez por pedido; o adicional é por peça (deixe 0 quando a personalização não aumenta o tempo). Dá pra isentar a arte a partir de N peças. Os padrões vêm das regras da loja (abaixo) e podem ser mudados só neste orçamento." />
              </span>
            </h3>
            <label className="check-inline">
              <input type="checkbox" checked={pers.ativa} onChange={(e) => setPers((x) => ({ ...x, ativa: e.target.checked }))} /> Pedido personalizado
            </label>
            {pers.ativa && (
              <div className="row3" style={{ marginTop: 8 }}>
                <div className="field">
                  <label>Adicional por peça (R$)</label>
                  <input type="number" min="0" step="0.05" value={persEf.porPeca} onChange={(e) => setPers((x) => ({ ...x, porPeca: e.target.value }))} />
                </div>
                <div className="field">
                  <label>Arte / preparação (R$)</label>
                  <input type="number" min="0" step="1" value={persEf.arte} onChange={(e) => setPers((x) => ({ ...x, arte: e.target.value }))} />
                </div>
                <div className="field">
                  <label className="check-inline" style={{ marginBottom: 4 }}>
                    <input type="checkbox" checked={!!persEf.isentarArte} onChange={(e) => setPers((x) => ({ ...x, isentarArte: e.target.checked }))} /> Isentar arte a partir de
                  </label>
                  <input type="number" min="1" step="1" value={persEf.isentarArteMin} disabled={!persEf.isentarArte} onChange={(e) => setPers((x) => ({ ...x, isentarArteMin: e.target.value }))} />
                </div>
              </div>
            )}
          </div>

          <div className="panel">
            <h3 className="section-title">
              <span>
                Regras do atacado (loja)
                <Ajuda texto="Faixas pelo total de peças do pedido, com o desconto da pedida e do “fecha até” sobre a referência. O piso = custo + trabalho (valor da hora × minutos por peça) + lucro mínimo (% do custo; 100% = lucrar pelo menos o que gastou). Também os padrões de personalização. Vale pra loja toda." />
              </span>
              {!regras && (
                <button type="button" className="btn btn-sm" onClick={abrirRegras}>
                  ⚙ Editar
                </button>
              )}
            </h3>
            {!regras ? (
              <div className="hint" style={{ margin: 0 }}>
                {textoFaixas} sobre a referência · trabalho {virgula(cfgA.minPeca)} min/peça a {BRL(cfgA.horaValor)}/h · lucro mínimo {pct100(cfgA.lucroMinPct)}% do custo · abaixo de {cfgA.faixas[0].min} un. = varejo direto ({canalVarejo.id === "__direto" ? `markup ${virgula(MARKUP_PADRAO)}× — ligue o modo markup no canal próprio em Configuração → Canais` : `${canalVarejo.nome}, markup ${virgula(markupDoCanal(canalVarejo, cfgL))}×`}) · personalização: arte {BRL(cfgA.arte)} + {BRL(cfgA.porPeca)}/peça
                {cfgA.isentarArte ? ` (arte isenta a partir de ${cfgA.isentarArteMin} un.)` : ""}
              </div>
            ) : (
              <>
                <div className="grid-auto">
                  {regras.faixas.map((f, i) => (
                    <div className="field" key={i}>
                      <label>Faixa {i + 1}: a partir de (un.) · pedida −% · fecha até −%</label>
                      <div style={{ display: "flex", gap: 6 }}>
                        <input type="text" inputMode="numeric" value={f.min} onChange={(e) => setRegras((r) => ({ ...r, faixas: r.faixas.map((x, k) => (k === i ? { ...x, min: e.target.value } : x)) }))} />
                        <input type="text" inputMode="decimal" title="Desconto da pedida (%)" value={f.pedida} onChange={(e) => setRegras((r) => ({ ...r, faixas: r.faixas.map((x, k) => (k === i ? { ...x, pedida: e.target.value } : x)) }))} />
                        <input type="text" inputMode="decimal" title="Desconto do fecha até (%)" value={f.fecha} onChange={(e) => setRegras((r) => ({ ...r, faixas: r.faixas.map((x, k) => (k === i ? { ...x, fecha: e.target.value } : x)) }))} />
                        <button type="button" className="del" title="Tirar faixa" onClick={() => setRegras((r) => ({ ...r, faixas: r.faixas.filter((_, k) => k !== i) }))}>
                          ×
                        </button>
                      </div>
                    </div>
                  ))}
                  <div className="field">
                    <label>Valor da sua hora (R$)</label>
                    <input type="text" inputMode="decimal" value={regras.horaValor} onChange={(e) => setRegras((r) => ({ ...r, horaValor: e.target.value }))} />
                  </div>
                  <div className="field">
                    <label>Trabalho manual por peça (min)</label>
                    <input type="text" inputMode="decimal" value={regras.minPeca} onChange={(e) => setRegras((r) => ({ ...r, minPeca: e.target.value }))} />
                  </div>
                  <div className="field">
                    <label>Lucro mínimo do pedido (% do custo)</label>
                    <input type="text" inputMode="decimal" value={regras.lucroMinPct} onChange={(e) => setRegras((r) => ({ ...r, lucroMinPct: e.target.value }))} />
                  </div>
                  <div className="field">
                    <label>Arte / preparação padrão (R$)</label>
                    <input type="text" inputMode="decimal" value={regras.arte} onChange={(e) => setRegras((r) => ({ ...r, arte: e.target.value }))} />
                  </div>
                  <div className="field">
                    <label>Adicional por peça padrão (R$)</label>
                    <input type="text" inputMode="decimal" value={regras.porPeca} onChange={(e) => setRegras((r) => ({ ...r, porPeca: e.target.value }))} />
                  </div>
                  <div className="field">
                    <label className="check-inline" style={{ marginBottom: 4 }}>
                      <input type="checkbox" checked={regras.isentarArte} onChange={(e) => setRegras((r) => ({ ...r, isentarArte: e.target.checked }))} /> Isentar arte a partir de (un.)
                    </label>
                    <input type="text" inputMode="numeric" value={regras.isentarArteMin} disabled={!regras.isentarArte} onChange={(e) => setRegras((r) => ({ ...r, isentarArteMin: e.target.value }))} />
                  </div>
                </div>
                <div style={{ display: "flex", gap: 8, justifyContent: "space-between", flexWrap: "wrap" }}>
                  <button type="button" className="link-btn" onClick={() => setRegras((r) => ({ ...r, faixas: [...r.faixas, { min: "", pedida: "", fecha: "" }] }))}>
                    + faixa
                  </button>
                  <span style={{ display: "flex", gap: 8 }}>
                    <button type="button" className="link-btn" onClick={() => setRegras({ ...regras, faixas: ATACADO_PADRAO.faixas.map((f) => ({ min: String(f.min), pedida: pct100(f.pedida), fecha: pct100(f.fecha) })) })}>
                      voltar ao padrão
                    </button>
                    <button type="button" className="btn" onClick={() => setRegras(null)}>
                      Cancelar
                    </button>
                    <button type="button" className="btn primary" onClick={salvarRegras}>
                      Salvar regras
                    </button>
                  </span>
                </div>
              </>
            )}
          </div>
        </div>

        <div>
          <div className="panel">
            <h3 className="section-title">Preço deste pedido</h3>
            {!orc ? (
              <div className="empty">Adicione pelo menos um item acima.</div>
            ) : !at ? (
              <>
                <div className="kv">
                  <span className="k">Faixa</span>
                  <span className="v">varejo direto (abaixo de {cfgA.faixas[0].min} un.)</span>
                </div>
                {orc.linhas.map((l) => (
                  <div className="kv" key={l.id}>
                    <span className="k">
                      {l.nome} · {l.qtd} × {BRL(l.precoPeca)}
                    </span>
                    <span className="v">{BRL(l.subtotal)}</span>
                  </div>
                ))}
                <ResumoTotal orc={orc} pers={pers} persEf={persEf} />
                {prox && (
                  <div className="hint" style={{ marginTop: 10, marginBottom: 0 }}>
                    A partir de {prox.min} peças vale o atacado (pedida −{pct100(prox.pedida)}% sobre o seu melhor preço por peça anunciado).
                  </div>
                )}
              </>
            ) : (
              <>
                <div className="kv">
                  <span className="k">Faixa</span>
                  <span className="v">
                    {rotuloFaixa(orc.faixa, cfgA)} · pedida −{pct100(orc.faixa.pedida)}% · fecha até −{pct100(orc.faixa.fecha)}%
                  </span>
                </div>
                <div className="kv">
                  <span className="k">
                    Referência ({orc.pecas} peças)
                    <Ajuda texto={`O que o cliente pagaria comprando pelo seu melhor preço por peça anunciado em ${canalRef?.nome || "o canal"} (preço de agora).${at.semRef ? " Item sem preço salvo no canal usa o preço do varejo direto (markup)." : ""}`} />
                  </span>
                  <span className="v">{BRL(at.referencia)}</span>
                </div>
                {orc.linhas.map((l) => (
                  <div className="hint" key={l.id} style={{ margin: "0 0 4px" }}>
                    {l.nome}: {l.melhor ? `${BRL(l.melhor.porPeca)} por peça (${l.melhor.nome} a ${BRL(l.melhor.preco)})` : "sem preço salvo no canal — referência pelo markup"}
                  </div>
                ))}
                <div className="grid-cards" style={{ marginTop: 10 }}>
                  {[
                    { k: "pedida", t: "Pedida", d: "o preço que você manda primeiro", v: at.pedida },
                    { k: "fecha", t: "Fecha até", d: "o mínimo pra fechar negociando", v: at.fecha },
                    { k: "piso", t: "Piso", d: "custo + trabalho + lucro mínimo", v: at.piso },
                  ].map((c) => {
                    const r = cenario(c.v);
                    const ativo = Math.abs(orc.valorPecas - c.v) < 0.005;
                    return (
                      <button type="button" key={c.k} className="kpi" style={{ textAlign: "left", cursor: "pointer", font: "inherit", color: "inherit", outline: ativo ? "2px solid var(--accent)" : "none" }} onClick={() => setPrecoTxt(c.k === "pedida" ? "" : String(c.v))} title="Usar este preço">
                        <div className="l">{c.t}</div>
                        <div className="v">{BRL(c.v)}</div>
                        <div className="s">{c.d}</div>
                        {r && (
                          <div className="s">
                            {BRL(c.v / orc.pecas)}/peça · lucro {BRL(r.lucro)}
                            {r.economia > 0 ? ` · cliente economiza ${BRL(r.economia)} (${PCT(r.economiaPct)})` : ""}
                          </div>
                        )}
                      </button>
                    );
                  })}
                </div>
                {at.noPiso && <div className="hint" style={{ marginTop: 6 }}>A pedida já está no piso: com esse custo e trabalho não dá pra dar o desconto da faixa.</div>}
                <div className="kv" style={{ marginTop: 6 }}>
                  <span className="k">
                    Pelo anúncio ({canalRef?.nome || "canal"})
                    <Ajuda texto="Quanto você lucraria vendendo esse mesmo volume no seu melhor kit anunciado, pagando a taxa da plataforma em cada kit (preço e custo de hoje). É a comparação de lucro — não de preço." />
                  </span>
                  <span className="v">{at.lucroAnuncio != null ? `lucro ${BRL(at.lucroAnuncio)}` : "—"}</span>
                </div>

                <div className="field" style={{ marginTop: 12 }}>
                  <label>Preço que vou cobrar (peças, sem frete)</label>
                  <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
                    <input type="text" inputMode="decimal" placeholder={`${virgula(at.pedida)} (pedida)`} value={precoTxt} onChange={(e) => setPrecoTxt(e.target.value)} style={{ maxWidth: 160 }} />
                    {precoTxt !== "" && (
                      <button type="button" className="link-btn" onClick={() => setPrecoTxt("")}>
                        voltar à pedida
                      </button>
                    )}
                  </div>
                </div>
                {orc.abaixoPiso && <div className="st st-resolver" style={{ marginBottom: 6 }}>! Abaixo do piso ({BRL(at.piso)}): lucro menor que o mínimo do pedido.</div>}
                {!orc.abaixoPiso && orc.perdeProAnuncio && <div className="st st-atencao" style={{ marginBottom: 6 }}>⚠ Vender pelo anúncio rende mais (lucro {BRL(at.lucroAnuncio)}).</div>}
                <div className="kv">
                  <span className="k">Peças ({orc.pecas}) · {BRL(orc.valorPecas / orc.pecas)} cada</span>
                  <span className="v">{BRL(orc.valorPecas)}</span>
                </div>
                {!umItem &&
                  orc.linhas.map((l) => (
                    <div className="hint" key={l.id} style={{ margin: "0 0 4px" }}>
                      {l.nome}: {l.qtd} × {BRL(l.precoPeca)} = {BRL(l.subtotal)}
                    </div>
                  ))}
                {orc.economia > 0 && (
                  <div className="kv">
                    <span className="k">Cliente economiza (vs referência)</span>
                    <span className="v">
                      {BRL(orc.economia)} · {PCT(orc.economiaPct)}
                    </span>
                  </div>
                )}
                <ResumoTotal orc={orc} pers={pers} persEf={persEf} />
                {orc.trabalho > 0 && (
                  <div className="kv">
                    <span className="k">Seu trabalho ({Math.round(orc.horas * 60)} min) — já fora do lucro</span>
                    <span className="v">{BRL(orc.trabalho)}</span>
                  </div>
                )}
                {orc.ganhoHora != null && (
                  <div className="kv">
                    <span className="k">
                      Você ganha por hora de trabalho
                      <Ajuda texto="(Lucro + o valor do seu trabalho) ÷ as horas de trabalho manual deste pedido." />
                    </span>
                    <span className="v">{BRL(orc.ganhoHora)}/h</span>
                  </div>
                )}
                {prox && proxPreco != null && (
                  <div className="hint" style={{ marginTop: 10, marginBottom: 0 }}>
                    Com {prox.min} peças a pedida cai pra ~{BRL(proxPreco)} por peça (−{pct100(prox.pedida)}%).
                  </div>
                )}
              </>
            )}
          </div>

          {orc && (
            <div className="panel">
              <h3 className="section-title">Salvar em Orçamentos</h3>
              <div className="save-row">
                <div className="field">
                  <label>Nome do pedido</label>
                  <input
                    type="text"
                    placeholder={`ex: Encomenda ${Math.round(orc.pecas) || 1} peças`}
                    value={nomePedido}
                    onChange={(e) => setNomePedido(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") salvar();
                    }}
                  />
                </div>
                <button className="btn primary" onClick={salvar} disabled={salvando}>
                  {salvando ? "Salvando…" : "Salvar"}
                </button>
              </div>
              <div className="hint" style={{ marginTop: 8, marginBottom: 0 }}>
                Salva o TOTAL do pedido de {Math.round(orc.pecas) || 1} peças (peças · personalização · arte · frete separados).
              </div>
            </div>
          )}

          {orc && refPeca > 0 && (
            <div className="panel">
              <h3 className="section-title">Tabela de atacado</h3>
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Faixa</th>
                      <th className="num">Pedida (por peça)</th>
                      <th className="num">Fecha até (por peça)</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td>Referência (seu melhor preço anunciado)</td>
                      <td className="num" colSpan={2}>{BRL(refPeca)}</td>
                    </tr>
                    {cfgA.faixas.map((f) => (
                      <tr key={f.min} className={orc.faixa === f ? "linha-atual" : ""}>
                        <td>
                          {rotuloFaixa(f, cfgA)}
                          {orc.faixa === f ? " · atual" : ""}
                        </td>
                        <td className="num">
                          {BRL(refPeca * (1 - f.pedida))} <span className="sub-num-inline">−{pct100(f.pedida)}%</span>
                        </td>
                        <td className="num">
                          {BRL(refPeca * (1 - f.fecha))} <span className="sub-num-inline">−{pct100(f.fecha)}%</span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="hint" style={{ marginTop: 8, marginBottom: 0 }}>
                Por peça antes do arredondamento do total e do piso deste pedido.
              </div>
            </div>
          )}
        </div>
      </div>
    </>
  );
}

// Linhas finais do pedido (personalização, arte, frete, total, lucro).
function ResumoTotal({ orc, pers, persEf }) {
  const n = (v) => (isFinite(Number(v)) ? Number(v) : 0);
  return (
    <>
      {pers.ativa && (
        <div className="kv">
          <span className="k">
            Personalização ({orc.pecas} × {BRL(n(persEf.porPeca))})
          </span>
          <span className="v">{BRL(orc.personalizacao)}</span>
        </div>
      )}
      {pers.ativa && (
        <div className="kv">
          <span className="k">Arte / preparação{orc.arteIsenta ? " (isenta)" : ""}</span>
          <span className="v">{BRL(orc.arte)}</span>
        </div>
      )}
      {orc.frete > 0 && (
        <div className="kv">
          <span className="k">Frete (repassado)</span>
          <span className="v">{BRL(orc.frete)}</span>
        </div>
      )}
      <div className="kv total">
        <span className="k">Total do pedido</span>
        <span className="v">{BRL(orc.total)}</span>
      </div>
      <div className="kv">
        <span className="k">Lucro</span>
        <span className="v">
          {BRL(orc.lucro)} · {PCT(orc.margem)}
        </span>
      </div>
    </>
  );
}
