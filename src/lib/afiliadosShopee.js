// Relatório de afiliados da Shopee (29/11/2026, pedido do Gustavo — 1º arquivo real
// "SellerConversionReport", Afiliados do Vendedor → Relatórios → Conversão de Pedidos).
// Conta ÚNICA, PURA. Cada envio fica em `importacoes` (relatorio `shopee:afiliados`,
// dados.linhas); os envios se JUNTAM pela chave pedido|modelo e vale o envio mais
// novo (pendente que virou concluído/cancelado se atualiza sozinho).
//
// O que o arquivo diz (conferido com o real): uma linha por item do pedido; "Valor da
// Compra" = a base da comissão, JÁ COM o cupom da loja; "Ordem indireta" (o cliente
// entrou pelo link e comprou outro produto) paga taxa menor que o "Pedido direto";
// "despesas(R$)" = comissão + taxa de serviço da Shopee (14% da comissão) = o que sai
// do repasse. Nenhum dado de cliente vem no arquivo.
import { lerCsv } from "./relatorioShopee.js";

export const REL_AFILIADOS = "shopee:afiliados";
const num = (v) => {
  const s = String(v ?? "").trim().replace("%", "");
  if (!s) return 0;
  const n = Number(s.includes(",") && !s.includes(".") ? s.replace(",", ".") : s);
  return Number.isFinite(n) ? n : 0;
};
const r2 = (v) => Math.round(v * 100) / 100;
const norm = (s) =>
  String(s || "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .trim();

export function statusAfiliado(st, verificado) {
  const s = norm(st);
  const v = norm(verificado);
  if (/inval/.test(v)) return "invalido";
  if (/cancel|devolv|reembols/.test(s)) return "cancelado";
  if (/conclu|complet/.test(s)) return "concluido";
  if (/pend|process|aguard/.test(s)) return "pendente";
  return "pendente";
}
export const ROTULO_STATUS_AF = { concluido: "concluído", pendente: "pendente", cancelado: "cancelado", invalido: "inválido" };

/** Texto do CSV → { ok, linhas, periodo } | { ok: false, erro }. */
export function interpretarConversoesAfiliado(texto) {
  const tab = lerCsv(String(texto || ""));
  const cab = (tab[0] || []).map((c) => norm(c));
  const col = (...nomes) => cab.findIndex((c) => nomes.some((n) => c === norm(n) || c.startsWith(norm(n))));
  const c = {
    pedido: col("ID do pedido"),
    status: col("Status do Pedido"),
    verificado: col("Status verificado"),
    hora: col("Horário do pedido"),
    conclusao: col("Período de Conclusão do Pedido"),
    produtoId: col("ID do Produto"),
    produto: col("Nome do Produto"),
    modelo: col("ID do modelo"),
    preco: col("Preço(R$)"),
    qtd: col("Qtd"),
    afiliado: col("Nome de usuário do afiliado"),
    afiliadoNome: col("Nome do afiliado"),
    tipoCampanha: col("Tipo de Campanha"),
    compra: col("Valor da Compra(R$)"),
    reembolso: col("Valor do reembolso(R$)"),
    tipo: col("Tipo de Pedido"),
    comissao: col("Comissão do item da marca(R$)"),
    taxaCom: col("Taxa de Comissão do item da marca para o Afiliado"),
    canal: col("Canal"),
    servico: col("Taxa de serviço de Afiliados do Vendedor(R$)"),
    despesas: col("despesas(R$)"),
    deducao: col("Estado de dedução"),
  };
  if (c.pedido < 0 || c.despesas < 0 || c.compra < 0) return { ok: false, erro: "Este arquivo não é o relatório de conversão de afiliados da Shopee (Afiliados do Vendedor → Relatórios → Conversão de Pedidos → Exportar)." };
  const vistos = {};
  const linhas = [];
  for (const l of tab.slice(1)) {
    const pedido = String(l[c.pedido] || "").trim();
    if (!pedido) continue;
    const modelo = String(l[c.modelo] || "").trim();
    const base = `${pedido}|${modelo || String(l[c.produtoId] || "").trim()}`;
    vistos[base] = (vistos[base] || 0) + 1;
    const chave = vistos[base] > 1 ? `${base}|${vistos[base]}` : base;
    const st = statusAfiliado(l[c.status], c.verificado >= 0 ? l[c.verificado] : "");
    linhas.push({
      chave,
      pedido,
      status: st,
      statusTexto: String(l[c.status] || "").trim(),
      data: String(l[c.hora] || "").slice(0, 10),
      conclusao: c.conclusao >= 0 ? String(l[c.conclusao] || "").slice(0, 10) || null : null,
      produtoId: String(l[c.produtoId] || "").trim(),
      produto: String(l[c.produto] || "").trim(),
      modelo,
      preco: num(l[c.preco]),
      qtd: num(l[c.qtd]) || 1,
      compra: num(l[c.compra]),
      reembolso: c.reembolso >= 0 ? num(l[c.reembolso]) : 0,
      direto: /direto/i.test(String(l[c.tipo] || "")),
      taxa: c.taxaCom >= 0 ? num(l[c.taxaCom]) / 100 : null,
      comissao: num(l[c.comissao]),
      servico: c.servico >= 0 ? num(l[c.servico]) : 0,
      despesas: num(l[c.despesas]),
      afiliado: String((c.afiliado >= 0 && l[c.afiliado]) || (c.afiliadoNome >= 0 && l[c.afiliadoNome]) || "").trim(),
      campanha: c.tipoCampanha >= 0 ? String(l[c.tipoCampanha] || "").trim() : "",
      origem: c.canal >= 0 ? String(l[c.canal] || "").trim() : "",
      deduzido: c.deducao >= 0 ? /deduzid/i.test(String(l[c.deducao] || "")) : false,
    });
  }
  if (!linhas.length) return { ok: false, erro: "O arquivo não tem nenhum pedido." };
  const datas = linhas.map((x) => x.data).filter(Boolean).sort();
  return { ok: true, linhas, periodo: { de: datas[0], ate: datas[datas.length - 1] } };
}

/** Junta os envios (importacoes do relatório, qualquer ordem): por chave vale o mais novo. */
export function juntarConversoes(importacoes = []) {
  const envs = (importacoes || []).filter((i) => i.relatorio === REL_AFILIADOS && i.ok !== false && Array.isArray(i.dados?.linhas)).sort((a, b) => String(a.criado_em || "").localeCompare(String(b.criado_em || "")));
  const m = new Map();
  for (const e of envs) for (const l of e.dados.linhas) m.set(l.chave, { ...l, envio: e.criado_em });
  return [...m.values()];
}

/**
 * Quanto a comissão custa DE VERDADE (08/12/2026, pedido do Gustavo: "igual ao Extrato — o
 * valor real"). A Shopee cobra a taxa de serviço por cima da comissão (no 1º arquivo, 14%):
 * custo = base × % × fator. Pelos pedidos DIRETOS concluídos do relatório (Σ despesas ÷ Σ
 * comissão); com menos de MIN_PEDIDOS_FATOR, o padrão conferido no arquivo real (1,14).
 * → { fator, origem: "relatorio"|"padrao", n }
 */
export const TAXA_SERVICO_AFILIADO = 0.14;
export const MIN_PEDIDOS_FATOR = 5;
export function fatorRealAfiliado(conversoes = []) {
  let com = 0;
  let desp = 0;
  const peds = new Set();
  for (const x of conversoes || []) {
    if (x.status !== "concluido" || !x.direto || !(x.comissao > 0)) continue;
    com += x.comissao;
    desp += x.comissao + (x.servico || 0);
    peds.add(x.pedido);
  }
  if (peds.size < MIN_PEDIDOS_FATOR || !(com > 0)) return { fator: 1 + TAXA_SERVICO_AFILIADO, origem: "padrao", n: peds.size };
  return { fator: Math.round((desp / com) * 1000) / 1000, origem: "relatorio", n: peds.size };
}

/** Despesa de afiliado que sai do repasse, por nº do pedido na Shopee (concluído e pendente; cancelado/inválido = 0). */
export function despesasPorPedido(conversoes = []) {
  const m = new Map();
  for (const x of conversoes) {
    if (x.status !== "concluido" && x.status !== "pendente") continue;
    m.set(x.pedido, r2((m.get(x.pedido) || 0) + x.despesas));
  }
  return m;
}

/**
 * Resultado real dos afiliados. pedidos = linhas enriquecidas (já com o afiliado descontado);
 * liga cada conversão ao pedido pela `ordem_compra`. → { resumo, porAnuncio, porAfiliado, pendentes, semPedido }
 */
export function resultadoAfiliadosReal({ conversoes = [], pedidos = [], de = null, ate = null, nomeProduto = null }) {
  const porOrdem = new Map();
  for (const p of pedidos || []) {
    if (!p.ordem_compra) continue;
    const k = String(p.ordem_compra).trim();
    if (!porOrdem.has(k)) porOrdem.set(k, []);
    porOrdem.get(k).push(p);
  }
  const dentro = (x) => (!de || x.data >= de) && (!ate || x.data <= ate);
  const conv = conversoes.filter(dentro);
  const ped = new Map(); // pedido → { status, despesas, compra, direto, afiliado, origem, data }
  for (const x of conv) {
    const a = ped.get(x.pedido) || { pedido: x.pedido, data: x.data, status: x.status, despesas: 0, compra: 0, direto: false, afiliado: x.afiliado, origem: x.origem, produtos: [] };
    a.despesas += x.despesas;
    a.compra += x.compra;
    a.direto = a.direto || x.direto;
    if (x.status === "concluido") a.status = "concluido";
    else if (a.status !== "concluido" && x.status === "pendente") a.status = "pendente";
    a.produtos.push(x.produto);
    ped.set(x.pedido, a);
  }
  const anuncio = new Map();
  const afil = new Map();
  const soma = { concluidos: 0, pendentes: 0, cancelados: 0, compra: 0, despesas: 0, lucroAntes: 0, lucroDepois: 0, diretos: 0, indiretos: 0, pendDespesas: 0, pendCompra: 0, semPedido: 0 };
  const pendentes = [];
  for (const a of ped.values()) {
    if (a.status === "cancelado" || a.status === "invalido") {
      soma.cancelados++;
      continue;
    }
    if (a.status === "pendente") {
      soma.pendentes++;
      soma.pendDespesas += a.despesas;
      soma.pendCompra += a.compra;
      pendentes.push(a);
      continue;
    }
    soma.concluidos++;
    soma.compra += a.compra;
    soma.despesas += a.despesas;
    if (a.direto) soma.diretos++;
    else soma.indiretos++;
    const ls = (porOrdem.get(a.pedido) || []).filter((p) => p.valido);
    if (!ls.length) soma.semPedido++;
    const lucroDepois = ls.reduce((t, p) => t + (Number(p.lucro) || 0), 0);
    const lucroAntes = lucroDepois + ls.reduce((t, p) => t + (Number(p.afiliado) || 0), 0);
    soma.lucroAntes += lucroAntes;
    soma.lucroDepois += lucroDepois;
    // Por anúncio (pelo item do pedido da Olist; sem pedido = o nome do produto na Shopee).
    const itensDoPed = ls.length ? ls : [{ id_item: null, item: null, pago: a.compra, lucro: null }];
    const pagoT = itensDoPed.reduce((t, p) => t + (Number(p.pago) || 0), 0) || 1;
    for (const p of itensDoPed) {
      const k = p.item?.produtoId ? `p:${p.item.produtoId}` : p.id_item || `shopee:${a.produtos[0]}`;
      const nome = p.item ? (p.item.produtoId && nomeProduto ? nomeProduto(p.item.produtoId) || p.item.nome : p.item.nome) : a.produtos[0];
      const fr = (Number(p.pago) || 0) / pagoT;
      const x = anuncio.get(k) || { chave: k, nome, pedidos: new Set(), unidades: 0, compra: 0, despesas: 0, lucroAntes: 0, lucroDepois: 0, semLucro: false };
      x.pedidos.add(a.pedido);
      x.unidades += Number(p.q) || 0;
      x.compra += a.compra * fr;
      x.despesas += a.despesas * fr;
      if (!p.item) x.semLucro = true;
      {
        x.lucroDepois += Number(p.lucro) || 0;
        x.lucroAntes += (Number(p.lucro) || 0) + (Number(p.afiliado) || 0);
      }
      anuncio.set(k, x);
    }
    const f = afil.get(a.afiliado || "—") || { afiliado: a.afiliado || "—", pedidos: 0, compra: 0, despesas: 0, origens: {} };
    f.pedidos++;
    f.compra += a.compra;
    f.despesas += a.despesas;
    if (a.origem) f.origens[a.origem] = (f.origens[a.origem] || 0) + 1;
    afil.set(f.afiliado, f);
  }
  const arred = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, typeof v === "number" ? r2(v) : v]));
  return {
    resumo: { ...arred(soma), pctCompra: soma.compra > 0 ? soma.despesas / soma.compra : null },
    porAnuncio: [...anuncio.values()].map((x) => ({ ...arred(x), pedidos: x.pedidos.size })).sort((a, b) => b.pedidos - a.pedidos || b.compra - a.compra),
    porAfiliado: [...afil.values()].map(arred).sort((a, b) => b.pedidos - a.pedidos || b.compra - a.compra),
    pendentes: pendentes.map(arred).sort((a, b) => a.data.localeCompare(b.data)),
  };
}

// ---------- O teste de 15 dias pelo relatório (29/11/2026) ----------
// Afiliado que não vende = não tem afiliado (não traz ganho). Com o relatório cobrindo
// o fim do teste, o app responde sozinho: conta os pedidos de afiliado (concluídos +
// pendentes) e o lucro deles (já sem a comissão) no teste × nos dias antes.
const somarDiasT = (iso, n) => {
  const d = new Date(`${iso}T12:00:00`);
  d.setDate(d.getDate() + n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const dataDe = (ts) => {
  if (!ts) return null;
  try {
    return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date(ts));
  } catch {
    return String(ts).slice(0, 10);
  }
};

/** Até que dia o relatório de afiliados cobre: o maior entre o último pedido e a véspera do envio. */
export function coberturaAfiliados(importacoes = []) {
  let ate = null;
  for (const i of importacoes || []) {
    if (i.relatorio !== REL_AFILIADOS || i.ok === false) continue;
    const c = [i.periodo_ate ? String(i.periodo_ate).slice(0, 10) : null, i.criado_em ? somarDiasT(dataDe(i.criado_em), -1) : null].filter(Boolean).sort().pop();
    if (c && (!ate || c > ate)) ate = c;
  }
  return ate;
}

// Uma linha de pedido é do alvo do teste? alvo = null (loja toda) | { tipo produto|kit|grupo, id }.
function linhaDoAlvo(p, alvo) {
  if (!alvo) return true;
  if (alvo.tipo === "kit") return p.id_item === `k:${alvo.id}`;
  if (alvo.tipo === "grupo") return p.grupo?.id === alvo.id;
  return p.item?.produtoId === alvo.id || p.id_item === `p:${alvo.id}`;
}

/** Pedidos de afiliado (concluídos + pendentes) e o lucro deles entre de e ate. */
export function contaAfiliadosNoPeriodo({ conversoes = [], pedidos = [], de, ate, alvo = null }) {
  const porOrdem = new Map();
  for (const p of pedidos || []) {
    if (!p.ordem_compra || !p.valido) continue;
    const k = String(p.ordem_compra).trim();
    if (!porOrdem.has(k)) porOrdem.set(k, []);
    porOrdem.get(k).push(p);
  }
  const vistos = new Set();
  let lucro = 0;
  let compra = 0;
  for (const c of conversoes) {
    if ((c.status !== "concluido" && c.status !== "pendente") || c.data < de || c.data > ate || vistos.has(c.pedido)) continue;
    const ls = porOrdem.get(c.pedido) || [];
    const doAlvo = ls.filter((p) => linhaDoAlvo(p, alvo));
    if (alvo && !doAlvo.length) continue; // sem o pedido da Olist não dá pra saber o produto: o teste do anúncio não conta
    vistos.add(c.pedido);
    compra += conversoes.filter((x) => x.pedido === c.pedido).reduce((t, x) => t + x.compra, 0);
    lucro += (alvo ? doAlvo : ls).reduce((t, p) => t + (Number(p.lucro) || 0), 0);
  }
  return { pedidos: vistos.size, lucro: r2(lucro), compra: r2(compra) };
}

/** Informação automática pro estadoTeste (lib/comissaoLoja.js). null = relatório nunca enviado. */
export function autoTesteAfiliados({ importacoes = [], pedidos = [] }) {
  const conversoes = juntarConversoes(importacoes);
  const ate = coberturaAfiliados(importacoes);
  if (!ate) return null;
  return (alvo) => ({ ateRel: ate, conta: (de, a) => contaAfiliadosNoPeriodo({ conversoes, pedidos, de, ate: a, alvo }) });
}

/** "item|produto|<id>|<canal>" → { tipo, id }; "loja|<canal>" → null. */
export function alvoDoTeste(chave) {
  const p = String(chave || "").split("|");
  return p[0] === "item" ? { tipo: p[1], id: p[2] } : null;
}

// ---------- Que período exportar no próximo envio (30/11/2026) ----------
// Repetir dias não soma (por pedido vale o envio mais novo), então o período só
// precisa começar no pedido PENDENTE mais antigo (pra ele virar concluído/cancelado)
// ou, sem pendente, no dia seguinte ao último envio. Termina ontem.
export const DIAS_PRIMEIRO_ENVIO_AF = 30;
export function periodoAfiliados(importacoes = [], hoje) {
  const ontem = somarDiasT(hoje, -1);
  const envs = (importacoes || []).filter((i) => i.relatorio === REL_AFILIADOS && i.ok !== false);
  if (!envs.length) return { nunca: true, de: somarDiasT(hoje, -DIAS_PRIMEIRO_ENVIO_AF), ate: ontem, pendentes: 0 };
  const conv = juntarConversoes(importacoes);
  const pend = conv.filter((x) => x.status === "pendente" && x.data).map((x) => x.data).sort();
  const cobre = coberturaAfiliados(importacoes);
  const depois = cobre ? somarDiasT(cobre, 1) : ontem;
  const de = [pend[0], depois].filter(Boolean).sort()[0];
  const coberto = !!cobre && cobre >= ontem;
  return { nunca: false, de: de > ontem ? ontem : de, ate: ontem, pendentes: new Set(conv.filter((x) => x.status === "pendente").map((x) => x.pedido)).size, pendenteDesde: pend[0] || null, cobre, coberto, emDia: coberto };
}
export function textoPeriodoAfiliados(p) {
  const dm = (iso) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}` : "");
  if (!p) return "";
  if (p.nunca) return `1º envio: exporte os últimos ${DIAS_PRIMEIRO_ENVIO_AF} dias (${dm(p.de)} a ${dm(p.ate)}).`;
  // Coberto até ontem = em dia (30/11/2026: com pendente ficava amarelo mesmo depois de enviar).
  if (p.coberto && !p.pendentes) return `✓ Em dia (até ${dm(p.cobre)}, nenhum pedido pendente). Próximo envio: o atalho "Ontem".`;
  if (p.coberto) return `✓ Em dia (até ${dm(p.cobre)}). ${p.pendentes} pedido${p.pendentes > 1 ? "s" : ""} de afiliado ainda pendente${p.pendentes > 1 ? "s" : ""} (o mais antigo de ${dm(p.pendenteDesde)}) — normal, a Shopee conclui depois da entrega. No próximo envio, exporte de ${dm(p.pendenteDesde)} até ontem.`;
  const pq = p.pendenteDesde && p.pendenteDesde <= p.de ? ` — começa no pedido pendente mais antigo (${p.pendentes} ainda pendente${p.pendentes > 1 ? "s" : ""}), pra ele atualizar` : "";
  return `Próximo envio: exporte de ${dm(p.de)} a ${dm(p.ate)}${pq}. Repetir dias não soma 2×.`;
}

// ---------- Quem já vende pra você (01/12/2026, pedido do Gustavo) ----------
// Pelo relatório de conversão: cada afiliado (nome de usuário) com pedidos, unidades,
// valor, lucro depois da comissão (pedidos da Olist pela ordem_compra), produtos, origem,
// última venda e tendência (30 dias × 30 antes). "Vale convidar" (08/12/2026, Gustavo:
// "3 é pouco; considerar a margem, não um R$ fixo") = ≥ CONVIDAR_PEDIDOS pedidos concluídos
// na janela, ≥ 1 nos últimos 30 dias, margem média DEPOIS da comissão (lucro ÷ pago dos
// pedidos dele) ≥ a margem mínima da loja, e ainda não é parceiro. Ordem: mais lucro primeiro.
export const CONVIDAR_PEDIDOS = 5;
export const CONVIDAR_DIAS = 90;
export const normArroba = (s) => norm(String(s || "").replace(/^@+/, "")).replace(/\s+/g, "");

/**
 * conversoes = juntarConversoes(...); pedidos = linhas enriquecidas; parceiros = tabela afiliados.
 * dias = janela (null = tudo). → [{ afiliado, concluidos, pendentes, unidades, compra, despesas,
 *   lucroDepois, semLucro, diretos, indiretos, produtos [{ id, nome, unidades }], origens [{ nome, n }],
 *   ultima, recente, antes, tendencia "subindo"|"caindo"|"igual"|null, parceiro, vale }]
 */
export function afiliadosQueVendem({ conversoes = [], pedidos = [], parceiros = [], hoje, dias = CONVIDAR_DIAS, nomeDe = null, margemMin = 0.15 }) {
  const de = dias && hoje ? somarDiasT(hoje, -(dias - 1)) : null;
  const d30 = hoje ? somarDiasT(hoje, -29) : null;
  const d60 = hoje ? somarDiasT(hoje, -59) : null;
  const porOrdem = new Map();
  for (const p of pedidos || []) {
    if (!p.ordem_compra || !p.valido) continue;
    const k = String(p.ordem_compra).trim();
    if (!porOrdem.has(k)) porOrdem.set(k, []);
    porOrdem.get(k).push(p);
  }
  const parc = new Map((parceiros || []).map((p) => [normArroba(p.nome), p]));
  // Pedido → estado (um pedido com várias linhas conta uma vez).
  const ped = new Map();
  for (const x of conversoes || []) {
    if (!x.afiliado) continue;
    const a = ped.get(x.pedido) || { pedido: x.pedido, afiliado: x.afiliado, data: x.data, status: x.status, compra: 0, despesas: 0, direto: false, origem: x.origem, linhas: [] };
    if (x.status === "concluido") a.status = "concluido";
    else if (a.status !== "concluido" && x.status === "pendente") a.status = "pendente";
    a.compra += x.compra;
    a.despesas += x.despesas;
    a.direto = a.direto || x.direto;
    a.linhas.push(x);
    ped.set(x.pedido, a);
  }
  const afs = new Map();
  for (const a of ped.values()) {
    if (a.status !== "concluido" && a.status !== "pendente") continue;
    const f = afs.get(a.afiliado) || { afiliado: a.afiliado, concluidos: 0, pendentes: 0, unidades: 0, compra: 0, despesas: 0, lucroDepois: 0, pagoLigado: 0, semLucro: false, diretos: 0, indiretos: 0, produtos: new Map(), origens: new Map(), ultima: null, recente: 0, antes: 0 };
    // Tendência: pedidos (concluídos + pendentes) nos últimos 30 dias × os 30 antes.
    if (d30 && a.data >= d30) f.recente++;
    else if (d60 && a.data >= d60) f.antes++;
    if (!f.ultima || a.data > f.ultima) f.ultima = a.data;
    afs.set(a.afiliado, f);
    if (de && a.data < de) continue;
    if (a.status === "pendente") {
      f.pendentes++;
      continue;
    }
    f.concluidos++;
    f.compra += a.compra;
    f.despesas += a.despesas;
    if (a.direto) f.diretos++;
    else f.indiretos++;
    if (a.origem) f.origens.set(a.origem, (f.origens.get(a.origem) || 0) + 1);
    const ls = porOrdem.get(a.pedido) || [];
    if (!ls.length) f.semLucro = true;
    f.lucroDepois += ls.reduce((t, p) => t + (Number(p.lucro) || 0), 0);
    f.pagoLigado += ls.reduce((t, p) => t + (Number(p.pago) || 0), 0);
    if (ls.length)
      for (const p of ls) {
        const id = p.id_item || p.item?.id || `shopee:${a.linhas[0]?.produto}`;
        const nome = (nomeDe && nomeDe(p)) || p.item?.nome || a.linhas[0]?.produto || "—";
        const x = f.produtos.get(id) || { id, nome, unidades: 0 };
        x.unidades += Number(p.q) || 0;
        f.produtos.set(id, x);
      }
    else
      for (const l of a.linhas) {
        const id = `shopee:${l.produto}`;
        const x = f.produtos.get(id) || { id, nome: l.produto || "—", unidades: 0 };
        x.unidades += Number(l.qtd) || 0;
        f.produtos.set(id, x);
      }
    f.unidades += ls.length ? ls.reduce((t, p) => t + (Number(p.q) || 0), 0) : a.linhas.reduce((t, l) => t + (Number(l.qtd) || 0), 0);
  }
  return [...afs.values()]
    .filter((f) => f.concluidos || f.pendentes)
    .map((f) => {
      const parceiro = parc.get(normArroba(f.afiliado)) || null;
      const margem = f.pagoLigado > 0 ? f.lucroDepois / f.pagoLigado : null;
      const tendencia = f.recente + f.antes < 2 ? null : f.recente > f.antes * 1.2 ? "subindo" : f.recente < f.antes * 0.8 ? "caindo" : "igual";
      return {
        ...f,
        compra: r2(f.compra),
        despesas: r2(f.despesas),
        lucroDepois: r2(f.lucroDepois),
        produtos: [...f.produtos.values()].sort((a, b) => b.unidades - a.unidades),
        origens: [...f.origens.entries()].map(([nome, n]) => ({ nome, n })).sort((a, b) => b.n - a.n),
        tendencia,
        parceiro,
        margem: margem == null ? null : Math.round(margem * 1000) / 1000,
        margemMin,
        vale: !parceiro && f.concluidos >= CONVIDAR_PEDIDOS && f.recente > 0 && f.lucroDepois > 0 && margem != null && margem >= margemMin - 1e-9,
      };
    })
    .sort((a, b) => Number(b.vale) - Number(a.vale) || b.lucroDepois - a.lucroDepois || b.concluidos - a.concluidos);
}

/** Aviso único do Início: afiliados que valem convidar e venderam nos últimos 30 dias. */
export function avisoConvidarAfiliados(lista, { ignorados = [] } = {}) {
  const vale = (lista || []).filter((f) => f.vale && f.recente > 0 && !ignorados.includes(normArroba(f.afiliado)));
  if (!vale.length) return null;
  const nomes = vale.slice(0, 3).map((f) => `@${String(f.afiliado).replace(/^@+/, "")} (${f.concluidos} pedidos)`).join(", ");
  return {
    id: `af|convidar|${vale.map((f) => normArroba(f.afiliado)).sort().join(",")}`,
    grupo: "oportunidade",
    ordem: 4,
    tom: "good",
    titulo: vale.length === 1 ? `Afiliado: @${String(vale[0].afiliado).replace(/^@+/, "")} vende bem pra você — vale convidar?` : `Afiliados: ${vale.length} vendem bem pra você — vale convidar?`,
    texto: `${nomes}${vale.length > 3 ? ` e mais ${vale.length - 3}` : ""} nos últimos ${CONVIDAR_DIAS} dias, com margem depois da comissão acima da sua margem mínima. Convide como parceiro e mande uma amostra.`,
    ir: { aba: "crescimento", pedido: { sub: "afiliados", afSub: "parceiros" } },
    rotulo: "Ver quem vende",
  };
}

// Relatório de afiliados velho (08/12/2026, pedido do Gustavo): o teste de 15 dias da
// comissão e o resultado dependem dele — mais de 7 dias sem enviar = aviso no Início.
// Só para quem já enviou o relatório alguma vez (quem não usa afiliado não é cobrado).
export const DIAS_RELATORIO_AFILIADOS = 7;
export function avisoRelatorioAfiliados(importacoes, hoje) {
  const ate = coberturaAfiliados(importacoes);
  if (!ate || !hoje) return null;
  const dias = Math.round((new Date(`${hoje}T12:00:00`) - new Date(`${ate}T12:00:00`)) / 86400000);
  if (dias <= DIAS_RELATORIO_AFILIADOS) return null;
  return {
    id: "af|relatorio",
    grupo: "rotina",
    ordem: 5,
    tom: "warn",
    titulo: `Afiliados: o relatório de conversão está ${dias} dias atrasado`,
    texto: `O último cobre até ${ate.slice(8, 10)}/${ate.slice(5, 7)}. Sem ele o teste de 15 dias da comissão fica parado e o lucro dos pedidos de afiliado sai pela estimativa. Shopee → Central de Marketing → Afiliados do Vendedor → Relatórios → Conversão de Pedidos → Exportar.`,
    ir: { aba: "importar" },
    rotulo: "Atualizar dados",
  };
}
