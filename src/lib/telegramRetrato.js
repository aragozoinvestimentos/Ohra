// Retrato do Início pro robô do Telegram (13/12/2026): o app monta com os MESMOS
// números do Início e grava em telegram_retrato (schema v78). O robô só lê.
// Sem dado de cliente: só totais, títulos dos avisos e as contas a pagar.
import { somaPedidos, adsNoPeriodo, produtosDaSemana } from "./resumoLoja.js";
import { ateDoEnvioPedidos } from "./pedidos.js";
import { chaveCurta, somarDiasIso } from "./telegram.js";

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

export function montarRetrato({ lojaNome, hoje, pendencias = [], top3 = [], loja, kpis, bom, caixa, pedidos = [], linhasAds, importacoes = [], periodosAds = [] }) {
  const dias = [];
  for (let k = 20; k >= 0; k--) {
    const d = somarDiasIso(hoje, -k);
    const s = somaPedidos(pedidos, d, d);
    dias.push({ data: d, vendas: r2(s.vendas), pedidos: s.pedidos || 0, lucro: r2(s.lucro), ads: r2(adsNoPeriodo(linhasAds, d, d)) });
  }
  const aviso = (p) => ({ k: chaveCurta(p.id), id: String(p.id), grupo: p.grupo || null, titulo: txt(p.titulo), texto: txt(p.texto).slice(0, 400) });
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
    pedidosAte: ultimoAte(importacoes, (r) => r.startsWith("pedidos:"), ateDoEnvioPedidos),
    adsAte: ultimoAte(importacoes, (r) => r === "shopee:ads"),
    adsLigado: (periodosAds || []).some((p) => !p.fim || p.fim >= hoje),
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
