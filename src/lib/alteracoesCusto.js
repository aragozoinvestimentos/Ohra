// "Custo mudou" no Painel do anúncio + registro do QUE mudou no cadastro
// (29/11/2026, pedido do Gustavo: "troquei o chaveiro de PLA pra PETG — onde vejo
// se estou ganhando mais ou menos?"). Conta ÚNICA, PURA.
//
// 1) custoMudouNoAnuncio: custo de hoje × custo gravado no dia do "Salvar" do
//    preço (precos_canal.custo_total — a MESMA conta da etiqueta "custo ±R$X" de
//    Preços salvos). Efeito no lucro = −Δcusto (taxa do canal fica de fora).
// 2) Registro em preferencias_loja `produtos:alteracoes` = { <produtoId>: [{ data,
//    em, mudancas: [{ campo, rotulo, de, para }], custoAntes, custoDepois, origem }] }
//    — gravado ao salvar o produto (Cadastro de produtos) e na troca de filamento em
//    lote. Só daqui pra frente: o passado não tem o motivo.
export const CHAVE_ALTERACOES = "produtos:alteracoes";
export const CHAVE_CUSTO_VISTO = "precificados:custo-visto"; // a MESMA do "✓ visto" de Preços salvos
export const MIN_DIF = 0.05;
export const MAX_POR_PRODUTO = 30;

const num = (v) => {
  const x = Number(String(v ?? "").replace(",", "."));
  return isFinite(x) ? x : 0;
};
const r2 = (v) => Math.round(v * 100) / 100;
const brl = (v) => (Number(v) || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

/** Filamento(s) do produto: o do fatiador (uma mesa, AMS ou várias mesas) › material_nome. */
export function filamentoDe(p) {
  const d = p?.producao_detalhe || null;
  const nomes = [];
  if (d?.impressao === "varias" && Array.isArray(d.mesas)) for (const m of d.mesas) if (m?.materialNome) nomes.push(m.materialNome);
  else if (d?.impressao === "ams" && Array.isArray(d.ams?.filamentos)) for (const f of d.ams.filamentos) if (f?.materialNome) nomes.push(f.materialNome);
  if (!nomes.length) {
    const n = d?.materialNome || p?.material_nome;
    if (n) nomes.push(n);
  }
  return [...new Set(nomes)].join(" + ");
}

function textoReceita(receita, embalagens) {
  const nome = (id) => (embalagens || []).find((e) => e.id === id)?.nome || "item";
  return (receita || [])
    .filter((r) => r?.embalagem_id && num(r.quantidade) > 0)
    .map((r) => `${num(r.quantidade) !== 1 ? `${String(num(r.quantidade)).replace(".", ",")}× ` : ""}${nome(r.embalagem_id)}`)
    .sort()
    .join(" + ");
}

/** Como o produto é impresso, em uma linha: "1 mesa · 12 peças" / "Letras rende 60 + Chaveiro rende 24 → 24 por rodada". */
export function textoMesas(p) {
  const d = p?.producao_detalhe || {};
  const ms = d.impressao === "varias" && Array.isArray(d.mesas) ? d.mesas : [];
  if (!ms.length) return `1 mesa · ${num(p?.pecas_por_impressao) || 1} ${(num(p?.pecas_por_impressao) || 1) === 1 ? "peça" : "peças"}`;
  const leva = (m) => (m.leva === "" || m.leva == null ? 1 : num(m.leva) || 1);
  const rodada = Math.min(...ms.map((m) => Math.floor((num(m.rende) || 1) / leva(m))));
  return `${ms.map((m) => `${m.nome || "mesa"} rende ${num(m.rende) || 1}${leva(m) !== 1 ? ` (leva ${leva(m)})` : ""}`).join(" + ")} → ${rodada} por rodada`;
}

/**
 * Mudanças já guardadas com "peças por mesa" de um produto que hoje é em várias mesas
 * (ex.: 12 → 60, onde 60 era só a mesa das letras): troca pela descrição das mesas de hoje.
 */
export function corrigirMudancas(mudancas, produto) {
  const varias = produto?.producao_detalhe?.impressao === "varias";
  if (!varias) return mudancas || [];
  return (mudancas || []).map((m) => (m.campo === "pecas" ? { ...m, campo: "mesas", rotulo: "impressão", de: `1 mesa · ${m.de} ${m.de === "1" ? "peça" : "peças"}`, para: textoMesas(produto) } : m));
}

/**
 * O que mudou no cadastro que mexe no custo. antes/depois = produto (cru);
 * receitaAntes/Depois = [{ embalagem_id, quantidade }]. → [{ campo, rotulo, de, para }]
 */
export function diferencasCadastro(antes, depois, { receitaAntes = null, receitaDepois = null, embalagens = [], impressoras = [] } = {}) {
  if (!antes || !depois) return [];
  const out = [];
  const add = (campo, rotulo, de, para) => {
    if (String(de ?? "") !== String(para ?? "")) out.push({ campo, rotulo, de: de === "" || de == null ? "—" : String(de), para: para === "" || para == null ? "—" : String(para) });
  };
  add("filamento", "filamento", filamentoDe(antes), filamentoDe(depois));
  const da = antes.producao_detalhe || {};
  const dd = depois.producao_detalhe || {};
  const min = (v) => (v == null || v === "" ? "" : `${Math.round(num(v))} min`);
  const g = (v) => (v == null || v === "" ? "" : `${String(Math.round(num(v) * 100) / 100).replace(".", ",")} m`);
  if (da.impressao !== "varias" && dd.impressao !== "varias") {
    add("tempo", "tempo da mesa", min(da.tempo), min(dd.tempo));
    add("comprimento", "filamento na mesa", g(da.comprimento), g(dd.comprimento));
  }
  if (da.impressao === "varias" || dd.impressao === "varias") add("mesas", "impressão", textoMesas(antes), textoMesas(depois));
  else add("pecas", "peças por mesa", antes.pecas_por_impressao ?? 1, depois.pecas_por_impressao ?? 1);
  if (impressoras.length) {
    const imp = (id) => impressoras.find((i) => i.id === id)?.nome || (id ? "outra" : "padrão");
    add("impressora", "impressora", imp(antes.impressora_id), imp(depois.impressora_id));
  }
  if (!antes.producao_detalhe && !depois.producao_detalhe) add("custo", "custo digitado", brl(antes.custo_producao), brl(depois.custo_producao));
  if (receitaAntes || receitaDepois) add("embalagem", "embalagem", textoReceita(receitaAntes, embalagens), textoReceita(receitaDepois, embalagens));
  else if (num(antes.embalagem_padrao) !== num(depois.embalagem_padrao)) add("embalagem", "embalagem", brl(antes.embalagem_padrao), brl(depois.embalagem_padrao));
  if (r2(num(antes.frete_padrao)) !== r2(num(depois.frete_padrao))) add("frete", "frete", brl(antes.frete_padrao), brl(depois.frete_padrao));
  const peso = (v) => (v == null || v === "" ? "" : `${Math.round(num(v))} g`);
  add("peso", "peso", peso(antes.peso_g), peso(depois.peso_g));
  if (antes.origem !== depois.origem && depois.origem) add("origem", "origem", antes.origem || "fabricado", depois.origem);
  return out;
}

/** Junta a alteração nova ao registro (mais nova primeiro, no máx. MAX_POR_PRODUTO por produto). */
export function registrarAlteracao(log, produtoId, alt) {
  if (!produtoId || !alt?.mudancas?.length) return log || {};
  const atual = Array.isArray(log?.[produtoId]) ? log[produtoId] : [];
  return { ...(log || {}), [produtoId]: [alt, ...atual].slice(0, MAX_POR_PRODUTO) };
}

/** Mudanças de um produto desde `desde` (inclusive), de→para juntando as do mesmo campo (a 1ª "de", a última "para"). */
export function mudancasDesde(log, produtoId, desde) {
  const lista = (Array.isArray(log?.[produtoId]) ? log[produtoId] : []).filter((a) => !desde || String(a.data) >= desde).slice().reverse();
  const porCampo = new Map();
  for (const a of lista)
    for (const m of a.mudancas || []) {
      const x = porCampo.get(m.campo);
      porCampo.set(m.campo, x ? { ...x, para: m.para, data: a.data } : { ...m, data: a.data });
    }
  return [...porCampo.values()].filter((m) => m.de !== m.para);
}

export const textoMudanca = (m) => `${m.rotulo} ${m.de} → ${m.para}`;

/**
 * Custo mudou neste anúncio? itens = [item principal, …variações/kits do anúncio];
 * precoDe(it) = linha de precos_canal AO VIVO (com custo_salvo, lucro, atualizado_em);
 * custoDe(it) = custo de hoje no canal; visto = { "itemId|canalId": custo visto }.
 * → null | { item, custoSalvo, custoHoje, dCusto, lucroHoje, dLucro, pct, desde, outros, mudancas }
 */
export function custoMudouNoAnuncio({ itens, canalId, precoDe, custoDe, visto = {}, log = {}, produtos = [], dataDe = (v) => String(v || "").slice(0, 10) }) {
  const lista = [];
  for (const it of itens || []) {
    const p = it && precoDe(it);
    if (!p || p.custo_salvo == null || !(num(p.preco) > 0)) continue;
    const custoHoje = r2(num(custoDe(it)));
    const dCusto = r2(custoHoje - num(p.custo_salvo));
    if (Math.abs(dCusto) < MIN_DIF) continue;
    const v = visto?.[`${it.id}|${canalId}`];
    if (v != null && Math.abs(custoHoje - num(v)) < MIN_DIF) continue;
    const lucroHoje = p.lucro != null ? num(p.lucro) : null;
    const lucroAntes = lucroHoje != null ? lucroHoje + dCusto : null;
    lista.push({ item: it, custoSalvo: r2(num(p.custo_salvo)), custoHoje, dCusto, lucroHoje, dLucro: -dCusto, pct: lucroAntes && lucroAntes > 0 ? -dCusto / lucroAntes : null, desde: p.atualizado_em ? dataDe(p.atualizado_em) : null });
  }
  if (!lista.length) return null;
  const pri = lista[0];
  const pid = pri.item.id.startsWith("p:") ? pri.item.id.slice(2) : pri.item.produtoId || null;
  return { ...pri, outros: lista.slice(1), mudancas: pid ? corrigirMudancas(mudancasDesde(log, pid, pri.desde), (produtos || []).find((x) => x.id === pid)) : [] };
}
