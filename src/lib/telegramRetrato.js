// Retrato do Início pro robô do Telegram (13/12/2026): o app monta com os MESMOS
// números do Início e grava em telegram_retrato (schema v78). O robô só lê.
// Sem dado de cliente: só totais, títulos dos avisos e as contas a pagar.
import { somaPedidos, adsNoPeriodo, produtosDaSemana } from "./resumoLoja.js";
import { ateDoEnvioPedidos } from "./pedidos.js";
import { chaveCurta, somarDiasIso } from "./telegram.js";
import { pendentesOlist, situacoesDoApp } from "./etiquetas.js";
import { ELENCO, pessoaDoAviso } from "./sede.js";
import { gastoAdsNaJanela } from "./ads.js";

const num = (v) => Number(v) || 0;
const r2 = (v) => Math.round(num(v) * 100) / 100;
const ultimoAte = (lista, teste, ateDe = (i) => i.periodo_ate) =>
  (lista || [])
    .filter((i) => i.ok && teste(String(i.relatorio || "")))
    .map(ateDe)
    .filter(Boolean)
    .map((d) => String(d).slice(0, 10))
    .sort()
    .pop() || null;
const txt = (v) => (typeof v === "string" ? v : "");

// Rotina que o robô manda sozinho (etapa 2, 13/12/2026): avisos do Início por prefixo do id.
// Os de Ads com "voltar ao que era" ganham o botão "Voltei" (grava o ajuste no período).
export const PREFIXOS_ROTINA = ["ads|recarregar", "farm-manut|", "estoque|contagem|", "meta|reta|", "ads7|", "ads-desativar|", "ads-saz|"];
export const ehRotina = (id) => PREFIXOS_ROTINA.some((x) => String(id).startsWith(x)) || /^ads\|.+\|(voltar-(efeito|juntos)|meta-travou)\|/.test(String(id));
const diasEntre = (a, b) => Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 864e5);
// arquivo sem subir: só avisa depois de 2 dias (pedido do Gustavo — ele sobe toda noite)
export const DIAS_ARQUIVO = 2;

// quem assina cada aviso no Telegram (a mesma pessoa da Sede): "Leo · Ads e Afiliados"
function assinatura(p, nomes) {
  try {
    const id = pessoaDoAviso(p);
    const e = ELENCO.find((x) => x.id === id);
    if (!e) return null;
    const nome = nomes?.[id] || e.nome || (id === "ceo1" || id === "ceo2" ? "Diretoria" : id);
    return `${nome} · ${e.funcao}`;
  } catch {
    return null;
  }
}

// produtos pra busca do /produto: vendas 7/30 dias, faturado, lucro e Ads de 30 dias (por produto pai ou kit)
function produtosParaBusca({ pedidos, catalogo, linhasAds, hoje, pendencias, grupos = [] }) {
  const d7 = somarDiasIso(hoje, -6);
  const d14 = somarDiasIso(hoje, -13);
  const d30 = somarDiasIso(hoje, -29);
  const m = new Map();
  const base = (id, nome, sku) => m.get(id) || { id, nome, sku: sku || "", v7: 0, v7a: 0, v30: 0, f30: 0, l30: 0, ads30: 0, canais: new Set() };
  for (const c of catalogo || []) {
    const id = String(c.id || "");
    if (!/^[pk]:/.test(id)) continue;
    m.set(id, base(id, c.nome, c.sku));
  }
  // Anúncio com vários itens (20/12/2026): "/produto conjunto natal" acha o anúncio inteiro.
  for (const g of grupos || []) m.set(`g:${g.id}`, base(`g:${g.id}`, `Anúncio: ${g.nome}`, ""));
  for (const p of pedidos || []) {
    if (!p.valido || !p.item) continue;
    const d = String(p.data).slice(0, 10);
    if (d < d30 || d > hoje) continue;
    if (p.grupo?.id && m.has(`g:${p.grupo.id}`)) {
      const g = m.get(`g:${p.grupo.id}`);
      const q0 = num(p.q);
      g.v30 += q0;
      g.f30 += num(p.pago);
      g.l30 += num(p.lucro);
      if (d >= d7) g.v7 += q0;
      else if (d >= d14) g.v7a += q0;
      if (p.canal?.nome) g.canais.add(p.canal.nome);
    }
    const id = p.item.produtoId ? `p:${p.item.produtoId}` : p.item.id;
    const nome = p.item.produtoId ? String(p.item.nome).split(" — ")[0] : p.item.nome;
    const x = base(id, nome, p.item.produtoId ? "" : p.item.sku);
    const q = num(p.q);
    x.v30 += q;
    x.f30 += num(p.pago);
    x.l30 += num(p.lucro);
    if (d >= d7) x.v7 += q;
    else if (d >= d14) x.v7a += q;
    if (p.canal?.nome) x.canais.add(p.canal.nome);
    m.set(id, x);
  }
  for (const l of linhasAds?.linhas || []) {
    const x = m.get(l.tipo === "grupo" && l.grupo?.id ? `g:${l.grupo.id}` : String(l.item?.id || ""));
    if (x) x.ads30 += gastoAdsNaJanela(l.periodos || [], l.semanas || [], d30, hoje);
  }
  return [...m.values()]
    .map((x) => ({ ...x, f30: r2(x.f30), l30: r2(x.l30), ads30: r2(x.ads30), canais: [...x.canais], situacao: txt(pendencias.find((p) => typeof p.titulo === "string" && p.titulo.startsWith(`${x.nome}:`))?.titulo) || null }))
    .sort((a, b) => b.v30 - a.v30)
    .slice(0, 300);
}

export function montarRetrato({ lojaNome, hoje, pendencias = [], top3 = [], loja, kpis, bom, caixa, pedidos = [], linhasAds, importacoes = [], periodosAds = [], pedidosBrutos = [], medalha = null, catalogo = [], nomesSede = null, mesesMedalha = [], historicoMedalhas = [], grupos = [] }) {
  const dias = [];
  // só os pedidos dos 21 dias (antes cada dia varria todos os pedidos da loja)
  const ini21 = somarDiasIso(hoje, -20);
  const recentes = (pedidos || []).filter((p) => {
    const d = String(p.data || "").slice(0, 10);
    return d >= ini21 && d <= hoje;
  });
  for (let k = 20; k >= 0; k--) {
    const d = somarDiasIso(hoje, -k);
    const s = somaPedidos(recentes, d, d);
    dias.push({ data: d, vendas: r2(s.vendas), pedidos: s.pedidos || 0, lucro: r2(s.lucro), ads: r2(adsNoPeriodo(linhasAds, d, d)) });
  }
  // "Voltei o Ads": valores exatos de antes da mudança (a mesma do botão da aba Ads)
  const voltarDe = new Map();
  for (const l of [...(linhasAds?.linhas || []), ...(linhasAds?.lojaLinha ? [linhasAds.lojaLinha] : [])]) {
    const av = l.av;
    if (av?.chave === "meta-travou" && av.ativo?.id && av.novaMeta)
      voltarDe.set(l.chave, { periodoId: av.ativo.id, orcamento: null, meta: av.novaMeta, motivo: "a meta travou a entrega: voltei pela média real de antes" });
    if (av?.chave === "voltar-efeito" && av.ativo?.id && (av.novoOrcamento || av.novaMeta))
      voltarDe.set(l.chave, { periodoId: av.ativo.id, orcamento: av.novoOrcamento || null, meta: av.novaMeta || null, motivo: av.juntos ? "voltei o Ads: o suspeito da piora depois da subida junta" : "voltei ao que era: piorou depois do ajuste" });
  }
  const adsDoAviso = (id) => {
    const m = String(id).match(/^ads\|(.+)\|(?:voltar-(?:efeito|juntos)|meta-travou)\|/);
    return m ? voltarDe.get(m[1]) || null : null;
  };
  const aviso = (p) => ({ k: chaveCurta(p.id), id: String(p.id), grupo: p.grupo || null, titulo: txt(p.titulo), texto: txt(p.texto).slice(0, 400), ads: adsDoAviso(p.id), de: assinatura(p, nomesSede) });
  const rotina = pendencias.filter((p) => !p.tarefa && p.grupo !== "resolver" && ehRotina(p.id)).slice(0, 15).map(aviso);
  // arquivos atrasados
  const pedidosAte = ultimoAte(importacoes, (r) => r.startsWith("pedidos:"), ateDoEnvioPedidos);
  const adsAte = ultimoAte(importacoes, (r) => r === "shopee:ads");
  const adsLigado = (periodosAds || []).some((p) => !p.motivo_fim && (!p.fim || p.fim >= hoje));
  const arq = (nome, ate, chave) => {
    const d = ate ? diasEntre(ate, hoje) : null;
    if (d == null || d <= DIAS_ARQUIVO) return;
    const a = { id: `arq|${chave}|${ate}`, titulo: `${nome} sem subir há ${d} dias`, texto: `O último arquivo vai até ${ate.slice(8, 10)}/${ate.slice(5, 7)}. Suba em Atualizar dados pra os números ficarem certos.` };
    rotina.push({ ...a, k: chaveCurta(a.id), grupo: "rotina", ads: null, de: assinatura({ id: "analise|importar", ir: { aba: "importar" } }, nomesSede) });
  };
  arq("Pedidos", pedidosAte, "pedidos");
  if (adsLigado) arq("CSV do Shopee Ads", adsAte, "ads");
  // etiquetas: pedidos faturados esperando etiqueta (o que está parado há 2+ dias vira aviso)
  const pend = pedidosBrutos.length ? pendentesOlist(situacoesDoApp(pedidosBrutos), hoje) : null;
  if (pend?.parados?.length) {
    const a = { id: `etq|${pend.parados.map((x) => x.pedido).join(",").slice(0, 200)}`, titulo: `${pend.parados.length} pedido${pend.parados.length > 1 ? "s" : ""} parado${pend.parados.length > 1 ? "s" : ""} há 2+ dias esperando envio`, texto: "Confira a etiqueta e a nota em Expedição." };
    rotina.push({ ...a, k: chaveCurta(a.id), grupo: "rotina", ads: null, de: assinatura({ id: "etq", ir: { aba: "expedicao" } }, nomesSede) });
  }
  // meta batida (a medalha só vale com lucro)
  if (medalha?.ant) {
    const a = { id: `meta-batida|${hoje.slice(0, 7)}|${medalha.ant}`, titulo: `🏅 Bateu o ${medalha.ant} do mês!`, texto: medalha.valida === false ? "Faturou a medalha, mas o mês ainda está no vermelho — ela só vale com lucro." : medalha.prox ? `Próxima: ${medalha.prox}.` : "Todas as medalhas do mês ✓" };
    rotina.push({ ...a, k: chaveCurta(a.id), grupo: "oportunidade", ads: null, de: "Diretoria" });
  }
  const contas = caixa
    ? [...(caixa.atrasados || []), ...(caixa.proximos || [])]
        .filter((l) => l.tipo === "saida")
        .slice(0, 20)
        .map((l) => ({ id: l.id ? String(l.id) : null, descricao: txt(l.descricao) || l.categoria || "conta", valor: r2(l.valor), data: l.data_prevista }))
    : [];
  const ligadosAds = [...(linhasAds?.lojaLinha ? [linhasAds.lojaLinha] : []), ...(linhasAds?.linhas || [])].filter((l) => l.av?.ativo);
  const a = loja?.atual;
  return {
    v: 1,
    em: new Date().toISOString(),
    hoje,
    loja: { nome: lojaNome || "" },
    dias,
    pedidosAte,
    adsAte,
    adsLigado,
    etiquetas: pend ? { faturados: pend.faturados.length, preparando: pend.preparando.length, parados: pend.parados.length } : null,
    rotina,
    mesAnterior: (() => {
      const ant = somarDiasIso(`${hoje.slice(0, 7)}-01`, -1).slice(0, 7);
      const mm = (mesesMedalha || []).find((x) => x.mes === ant);
      if (!mm) return null;
      const h = (historicoMedalhas || []).find((x) => x.mes === ant);
      return { mes: ant, faturado: r2(mm.pago), sobrou: r2(mm.liquido ?? mm.depoisAds), medalha: h?.medalha?.n || null };
    })(),
    produtosBusca: produtosParaBusca({ pedidos, catalogo, linhasAds, hoje, pendencias, grupos }),
    adsOrcamento: bom?.ads?.orcamento || null,
    faltando: (bom?.faltando || []).map((f) => f.texto),
    mes: a && (a.pedidos > 0 || num(loja?.antes?.vendas) > 0)
      ? { mes: hoje.slice(0, 7), faturado: r2(a.vendas), pedidos: a.pedidos, lucroBruto: r2(a.lucro), ads: r2(a.ads), fixas: r2(a.fixas), sobrou: r2(a.liquido ?? a.depoisAds), ritmo: r2(loja.ritmo), antes: r2(loja.antes?.vendas) }
      : null,
    medalha: kpis?.medalha || null,
    meta: num(kpis?.meta),
    caixa: caixa ? r2(caixa.saldoHoje) : null,
    menorSaldo: caixa?.menor ? r2(caixa.menor.saldoFinal) : null,
    contas,
    top3: top3.map(aviso),
    urgentes: pendencias.filter((p) => !p.tarefa && p.grupo === "resolver").slice(0, 15).map(aviso),
    produtos: produtosDaSemana(pedidos, hoje, 5).map((p) => ({ nome: p.nome, vendas: p.vendas, antes: p.vendasAntes, lucro: r2(p.lucro) })),
    ads: ligadosAds.slice(0, 12).map((l) => ({ nome: `${l.item?.nome || l.nome || "anúncio"}${l.canal?.nome ? ` · ${l.canal.nome}` : ""}`, situacao: txt(l.av?.titulo), retorno: l.av?.semana?.retorno ?? l.av?.retorno ?? null })),
    adsMes: linhasAds ? r2(adsNoPeriodo(linhasAds, `${hoje.slice(0, 7)}-01`, hoje)) : null,
  };
}

/** Assinatura sem o horário: grava de novo só quando algo mudou (ou a cada 15 min). */
export const assinaturaRetrato = (r) => JSON.stringify({ ...r, em: null });
