// Hora de mais uma impressora? (05/12/2026, pedido do Gustavo — aprovado na conversa)
//
// Conta ÚNICA, PURA. Lê só os pedidos importados e a farm:
//  - Hoje: horas de impressão que as vendas de 14 dias pedem × horas da farm (usoDaFarm).
//  - Ritmo: horas pedidas por semana nas 4 últimas semanas completas × as 4 antes →
//    crescimento por semana → quando a farm lota (100%).
//  - Custa ficar sem: demanda acima da capacidade (até 1 impressora a mais) × lucro por hora
//    de impressora da loja (lucroPorHoraLoja) = R$/mês deixando de vender. Hoje e em 3 meses.
//  - Se paga em: preço da impressora ÷ esse lucro a mais por mês.
//  - Temporada: se ≥ 50% das horas de 14 dias são de produto "só na época" na temporada, é pico
//    — antes de comprar, mais horas por dia ou estoque pronto antes do pico.
// Só informa: nada é comprado nem muda sozinho.
import { lucroPorHoraLoja, usoDaFarm } from "./filamentoHora.js";

const num = (v) => {
  const x = Number(v);
  return Number.isFinite(x) ? x : 0;
};
const somarDias = (iso, n) => {
  const d = new Date(`${iso}T12:00:00`);
  d.setDate(d.getDate() + n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const segundaDe = (iso) => {
  const d = new Date(`${iso}T12:00:00`);
  return somarDias(iso, -((d.getDay() + 6) % 7));
};

export const REGRAS_CAPACIDADE = {
  avisoUso: 0.9, // farm a 90% = aviso
  lotaEmDias: 30, // ou vai lotar em até 30 dias…
  pagaEmMeses: 6, // …e a impressora se paga em até 6 meses
  crescimentoMax: 0.15, // crescimento por semana usado na previsão (teto, pra não exagerar)
  temporadaParte: 0.5, // ≥ 50% das horas pedidas são de produto de época na temporada = pico
  horizonteSemanas: 13, // "em 3 meses"
};

/** Horas de impressão pedidas pelos pedidos entre de e ate (por produto: horas/peça × peças). */
function horasPedidas(pedidos, produtos, de, ate, filtroPid = null) {
  const porId = new Map((produtos || []).map((p) => [p.id, p]));
  const hPeca = (pid) => {
    const p = porId.get(pid);
    if (!p || p.producao_detalhe?.sem3d) return 0;
    const min = num(p.tempo_impressao_horas) > 0 ? num(p.tempo_impressao_horas) * 60 : num(p.producao_detalhe?.tempo);
    return min > 0 ? min / 60 / Math.max(1, num(p.pecas_por_impressao) || 1) : 0;
  };
  let h = 0;
  for (const l of pedidos || []) {
    if (!l.valido || !l.item) continue;
    const d = String(l.data).slice(0, 10);
    if (d < de || d > ate) continue;
    const it = l.item;
    const add = (pid, n) => {
      if (!filtroPid || filtroPid(pid)) h += hPeca(pid) * n;
    };
    if (it.id.startsWith("k:")) for (const c of it.componentes || []) add(c.produtoId, num(c.quantidade) * num(l.q));
    else add(it.id.startsWith("p:") ? it.id.slice(2) : it.produtoId, num(it.pecas || it.quantidade || 1) * num(l.q));
  }
  return h;
}

/**
 * → null (sem impressora) | { uso, pedidasDia, capDia, horasDia, ativas, crescimentoSemana, semanasAtras, lotaEm,
 *    lucroHora, perdeHojeMes, perde3mMes, preco, pagaEm, temporada, aviso }
 */
export function capacidadeDaFarm({ pedidos = [], produtos = [], impressoras = [], farmConfig = null, hoje, preco = null, ehEpoca = () => false, regras = REGRAS_CAPACIDADE }) {
  const u = usoDaFarm({ pedidos, produtos, impressoras, farmConfig, hoje });
  if (!u) return null;
  // Ritmo: 4 últimas semanas completas × 4 antes.
  const seg = segundaDe(hoje);
  const fim4 = somarDias(seg, -1);
  const ini4 = somarDias(seg, -28);
  const ini8 = somarDias(seg, -56);
  const h4 = horasPedidas(pedidos, produtos, ini4, fim4) / 4;
  const h8 = horasPedidas(pedidos, produtos, ini8, somarDias(ini4, -1)) / 4;
  let crescimentoSemana = null;
  if (h8 > 0 && h4 > 0) crescimentoSemana = Math.pow(h4 / h8, 1 / 4) - 1;
  const g = crescimentoSemana != null ? Math.min(regras.crescimentoMax, crescimentoSemana) : 0;
  let lotaEm = null;
  if (u.uso >= 1) lotaEm = hoje;
  else if (g > 0.005 && u.uso > 0) lotaEm = somarDias(hoje, Math.ceil((Math.log(1 / u.uso) / Math.log(1 + g)) * 7));
  const lh = lucroPorHoraLoja({ pedidos, produtos, hoje });
  const lucroHora = lh?.porHora > 0 ? lh.porHora : null;
  const excedente = (demandaDia) => Math.min(u.horasDia, Math.max(0, demandaDia - u.capDia));
  const perdeHojeMes = lucroHora ? excedente(u.pedidasDia) * 30 * lucroHora : 0;
  const demanda3m = u.pedidasDia * Math.pow(1 + Math.max(0, g), regras.horizonteSemanas);
  const perde3mMes = lucroHora ? excedente(demanda3m) * 30 * lucroHora : 0;
  const ganhoMes = Math.max(perdeHojeMes, perde3mMes);
  const precoN = num(preco) > 0 ? num(preco) : null;
  const pagaEm = precoN && ganhoMes > 0 ? precoN / ganhoMes : null;
  // Temporada
  const d14 = somarDias(hoje, -14);
  const hTot = horasPedidas(pedidos, produtos, d14, hoje);
  const hEpoca = horasPedidas(pedidos, produtos, d14, hoje, ehEpoca);
  const temporada = hTot > 0 && hEpoca / hTot >= regras.temporadaParte;
  const diasAteLotar = lotaEm ? Math.round((new Date(`${lotaEm}T12:00:00`) - new Date(`${hoje}T12:00:00`)) / 864e5) : null;
  const aviso = u.uso >= regras.avisoUso || (diasAteLotar != null && diasAteLotar <= regras.lotaEmDias && pagaEm != null && pagaEm <= regras.pagaEmMeses);
  return { ...u, crescimentoSemana, horasSemana: h4, horasSemanaAntes: h8, lotaEm, diasAteLotar, lucroHora, perdeHojeMes, perde3mMes, preco: precoN, pagaEm, temporada, aviso };
}

/** Aviso do Início (Atenção) — só quando vale olhar. */
export function avisoCapacidade(c, hoje) {
  if (!c?.aviso) return null;
  const pct = Math.round(c.uso * 100);
  const r = (v) => `R$ ${Math.round(v).toLocaleString("pt-BR")}`;
  const quando = c.uso >= 1 ? "já passou da capacidade" : c.lotaEm ? `lota por volta de ${c.lotaEm.slice(8, 10)}/${c.lotaEm.slice(5, 7)}` : `está ${pct}% ocupada`;
  const paga = c.pagaEm != null ? ` Uma impressora nova se pagaria em ~${Math.max(1, Math.round(c.pagaEm))} ${Math.round(c.pagaEm) <= 1 ? "mês" : "meses"}.` : "";
  return {
    id: `farm-capacidade|${hoje.slice(0, 7)}|${c.temporada ? "temporada" : "ano"}`,
    grupo: "rotina",
    ordem: 3,
    tom: "warn",
    titulo: c.temporada ? `Farm lotando no pico da temporada (${pct}%)` : `Hora de avaliar mais uma impressora? (farm ${pct}% ocupada)`,
    texto: c.temporada
      ? `A farm ${quando}, mas a maior parte das horas é de produto de época. Antes de comprar, considere mais horas por dia ou deixar estoque pronto antes do pico.`
      : `A farm ${quando}${c.perde3mMes > 0 ? `; no ritmo de hoje, em 3 meses ficariam ~${r(c.perde3mMes)}/mês sem imprimir` : ""}.${paga}`,
    ir: { aba: "farm", pedido: { capacidade: true } },
    rotulo: "Ver na Minha farm",
  };
}
