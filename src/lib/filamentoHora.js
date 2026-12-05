// PLA × PETG pelo TEMPO de impressora (05/12/2026, pedido do Gustavo — Chaveiro
// Ore e Confie: PETG mais barato por kg, mas o lote leva 9h contra 5h30 no PLA).
//
// Conta ÚNICA, PURA. Duas partes:
//  a) custo direto por peça em cada filamento: material (preço/kg ao vivo) +
//     energia/máquina pelo TEMPO daquele filamento (o tempo do fatiador muda);
//  b) as horas a mais de impressora: com a farm com folga custam só energia/máquina
//     (já em a); com a farm LOTADA (≥ 80% das horas usadas pelas vendas) cada hora a
//     mais é lucro que deixa de ser impresso — vale o lucro por hora de impressora da
//     loja (lucro dos pedidos de 30 dias ÷ horas de impressão que eles pediram).
// Só sugestão: o filamento do produto nunca muda sozinho.
//
// Tempos guardados em preferencias_loja `producao:tempos-filamento` =
//   { produtoId: { "<nome do filamento>": minutos do lote } }.
import { horasDoItem } from "./pedidos.js";
import { lucroDaLinha } from "./resumoLoja.js";

const num = (v) => {
  const x = Number(v);
  return Number.isFinite(x) ? x : 0;
};
const somarDias = (iso, n) => {
  const d = new Date(`${iso}T12:00:00`);
  d.setDate(d.getDate() + n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};


// "5h30", "5:30", "5,5", "9" (horas) → minutos; vazio/ruim = null.
export function lerTempo(txt) {
  const t = String(txt ?? "").trim().toLowerCase().replace(/\s/g, "");
  if (!t) return null;
  let m = t.match(/^(\d+)(?:h|:)(\d{1,2})?(?:min|m)?$/);
  if (m) return Number(m[1]) * 60 + Number(m[2] || 0);
  m = t.match(/^(\d+)(?:min|m)$/);
  if (m) return Number(m[1]);
  const h = Number(t.replace(",", "."));
  return Number.isFinite(h) && h > 0 ? Math.round(h * 60) : null;
}
export const mostrarTempo = (min) => {
  if (!(min > 0)) return "";
  const h = Math.floor(min / 60);
  const r = Math.round(min - h * 60);
  return r ? `${h}h${String(r).padStart(2, "0")}` : `${h}h`;
};

export const CHAVE_TEMPOS = "producao:tempos-filamento";
export const FARM_LOTADA = 0.8; // mesma régua do consultor (produção perto do limite)
export const GANHO_MIN_MES = 5; // aviso no Início só com ≥ R$ 5/mês de diferença
export const DIAS_USO = 14;
export const DIAS_LUCRO_HORA = 30;

/** Horas de impressão por peça de um produto cadastrado (null sem tempo). */
function horasPecaProduto(p) {
  if (!p || p.producao_detalhe?.sem3d) return null;
  const min = num(p.tempo_impressao_horas) > 0 ? num(p.tempo_impressao_horas) * 60 : num(p.producao_detalhe?.tempo);
  return min > 0 ? min / 60 / Math.max(1, num(p.pecas_por_impressao) || 1) : null;
}

/** Uso da farm: horas que as vendas dos últimos 14 dias pediram × horas disponíveis. */
export function usoDaFarm({ pedidos = [], produtos = [], impressoras = [], farmConfig = null, hoje, dias = DIAS_USO }) {
  const ativas = (impressoras || []).filter((i) => i.ativa !== false).length;
  const horasDia = num(farmConfig?.horas_dia_operacao) || 8;
  if (!ativas || !hoje) return null;
  const de = somarDias(hoje, -dias);
  const porProduto = new Map((produtos || []).map((p) => [p.id, p]));
  let horas = 0;
  for (const l of pedidos || []) {
    if (!l.valido || !l.item) continue;
    const d = String(l.data).slice(0, 10);
    if (d < de || d > hoje) continue;
    const it = l.item;
    const add = (pid, n) => {
      const h = horasPecaProduto(porProduto.get(pid));
      if (h) horas += h * n;
    };
    if (it.id.startsWith("k:")) for (const c of it.componentes || []) add(c.produtoId, num(c.quantidade) * num(l.q));
    else add(it.id.startsWith("p:") ? it.id.slice(2) : it.produtoId, num(it.pecas || it.quantidade || 1) * num(l.q));
  }
  const pedidasDia = horas / dias;
  const capDia = ativas * horasDia;
  return { uso: capDia > 0 ? pedidasDia / capDia : 0, pedidasDia, capDia, ativas, horasDia };
}

/** Lucro por hora de impressora da loja (pedidos pagos dos últimos 30 dias). */
export function lucroPorHoraLoja({ pedidos = [], produtos = [], hoje, dias = DIAS_LUCRO_HORA }) {
  if (!hoje) return null;
  const de = somarDias(hoje, -dias);
  let lucro = 0;
  let horas = 0;
  for (const l of pedidos || []) {
    if (!l.valido || !l.item) continue;
    const d = String(l.data).slice(0, 10);
    if (d < de || d > hoje) continue;
    const h = horasDoItem(l.item, produtos);
    if (!h) continue;
    lucro += lucroDaLinha(l);
    horas += h * num(l.q);
  }
  return horas > 0 ? { porHora: lucro / horas, lucro, horas } : null;
}

/** Peças do produto vendidas por mês (30 dias; variação × qtd, kit × peças). */
export function pecasPorMes({ pedidos = [], produtoId, hoje, dias = 30 }) {
  const de = somarDias(hoje, -dias);
  let n = 0;
  for (const l of pedidos || []) {
    if (!l.valido || !l.item) continue;
    const d = String(l.data).slice(0, 10);
    if (d < de || d > hoje) continue;
    const it = l.item;
    if (it.id.startsWith("k:")) {
      for (const c of it.componentes || []) if (c.produtoId === produtoId) n += num(c.quantidade) * num(l.q);
    } else if ((it.id.startsWith("p:") ? it.id.slice(2) : it.produtoId) === produtoId) n += num(it.pecas || it.quantidade || 1) * num(l.q);
  }
  return (n * 30) / dias;
}

/**
 * Compara os filamentos com tempo informado.
 * opcoes = [{ id, nome, materialPeca (custo de produção por peça SEM ajuste de tempo),
 *   minutos (lote), atual }]; minutosBase = tempo do lote que o custo já considera;
 * pecasLote; custoHora (energia + máquina + manutenção/h); uso (usoDaFarm.uso);
 * lucroHora (lucroPorHoraLoja.porHora); pecasMes.
 * → { linhas: [{ ...op, horasPeca, custoPeca, oportunidadePeca, totalPeca, melhor }],
 *     lotada, melhor, atual, ganhoPeca, ganhoMes, veredito }
 */
export function compararFilamentos({ opcoes = [], minutosBase, pecasLote = 1, custoHora = 0, uso = null, lucroHora = null, pecasMes = 0, lotadaEm = FARM_LOTADA }) {
  const pecas = Math.max(1, num(pecasLote) || 1);
  const lotada = uso != null && uso >= lotadaEm;
  const custoOport = lotada && lucroHora > 0 ? lucroHora : 0;
  const linhas = opcoes
    .filter((o) => num(o.minutos) > 0)
    .map((o) => {
      const horasPeca = num(o.minutos) / 60 / pecas;
      const ajusteTempo = ((num(o.minutos) - num(minutosBase)) / 60 / pecas) * num(custoHora);
      const custoPeca = num(o.materialPeca) + ajusteTempo;
      const oportunidadePeca = horasPeca * custoOport;
      return { ...o, horasPeca, custoPeca, oportunidadePeca, totalPeca: custoPeca + oportunidadePeca };
    });
  if (linhas.length < 2) return { linhas, lotada, melhor: null, atual: null, ganhoPeca: 0, ganhoMes: 0, veredito: null };
  const melhor = linhas.reduce((a, b) => (b.totalPeca < a.totalPeca - 1e-9 ? b : a));
  for (const l of linhas) l.melhor = l === melhor;
  const atual = linhas.find((l) => l.atual) || null;
  const ganhoPeca = atual ? atual.totalPeca - melhor.totalPeca : 0;
  const ganhoMes = ganhoPeca * num(pecasMes);
  const r = (v) => `R$ ${v.toFixed(2).replace(".", ",")}`;
  let veredito;
  if (!atual) veredito = `O mais em conta é ${melhor.nome} (${r(melhor.totalPeca)} por peça).`;
  else if (melhor === atual || ganhoPeca < 0.005) veredito = `Fique no ${atual.nome}: é o que sai mais em conta${lotada ? " com a farm lotada" : ""}.`;
  else
    veredito = `${melhor.nome} sai ${r(ganhoPeca)} mais em conta por peça${pecasMes > 0 ? ` — ~${r(ganhoMes)} por mês no ritmo de vendas de hoje` : ""}.`;
  const contexto = uso == null
    ? "Sem impressora cadastrada em Minha farm: as horas a mais contam só energia e máquina."
    : lotada
      ? `Sua farm está ${Math.round(uso * 100)}% ocupada pelas vendas: cada hora a mais de impressora deixa de imprimir outro produto (~${r(lucroHora || 0)} de lucro por hora).`
      : `Sua farm está ${Math.round(uso * 100)}% ocupada: tem folga, então as horas a mais custam só energia e máquina.`;
  return { linhas, lotada, melhor, atual, ganhoPeca, ganhoMes, veredito, contexto };
}

/** Aviso do Início (Oportunidade) por produto: outro filamento sai mais em conta. */
export function avisoFilamento({ produto, comp }) {
  if (!comp?.melhor || !comp.atual || comp.melhor === comp.atual || comp.ganhoMes < GANHO_MIN_MES) return null;
  const r = (v) => `R$ ${v.toFixed(2).replace(".", ",")}`;
  return {
    id: `filamento|${produto.id}|${comp.melhor.nome}|${comp.lotada ? "lotada" : "folga"}`,
    grupo: "oportunidade",
    ordem: 6,
    tom: "good",
    titulo: `${produto.nome}: imprimir em ${comp.melhor.nome} rende mais (~${r(comp.ganhoMes)}/mês)`,
    texto: `${comp.veredito} ${comp.contexto} Só sugestão — avalie antes de trocar.`,
    ir: { aba: "producao", pedido: { produtoId: produto.id, filamentos: true } },
    rotulo: "Comparar filamentos",
    valor: comp.ganhoMes,
  };
}
