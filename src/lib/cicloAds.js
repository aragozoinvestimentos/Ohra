// Ciclo do Ads (29/11/2026, aprovado pelo Gustavo — método do Luan: desligar os Ads
// por volta do dia 20 e religar no dia 1º). Conta ÚNICA, PURA.
// Guardado em preferencias_loja `ads:ciclo` = {
//   ativo, desde (dia em que ligou), pausarDia (20), religarDia (1),
//   meses: { "AAAA-MM": { pausar: "AAAA-MM-DD", religar: "AAAA-MM-DD" } },   ← datas trocadas naquele mês
//   rodadas: { "AAAA-MM": { pausados: { <periodoId>: { data, chave, nome } }, religados: { <periodoId>: data } } } }
// A pausa em si é o MESMO ajuste "pausa"/"volta" do período (lib/adsAcoes.js), com o
// motivo MOTIVO_CICLO: os dias pausados não contam nas contas e, nessa pausa, o Ads
// não dá aviso (ads.js → situação "pausado-ciclo"). GMV Max da Loja nunca entra.

export const CHAVE_CICLO = "ads:ciclo";
export const MOTIVO_CICLO = "ciclo do Ads";
export const CICLO_PADRAO = { ativo: false, pausarDia: 20, religarDia: 1 };

const num = (v) => Number(v) || 0;
const pad = (n) => String(n).padStart(2, "0");
const diasNoMes = (mes) => {
  const [a, m] = mes.split("-").map(Number);
  return new Date(a, m, 0).getDate();
};
export const mesDepois = (mes) => {
  let [a, m] = mes.split("-").map(Number);
  m += 1;
  if (m > 12) {
    m = 1;
    a += 1;
  }
  return `${a}-${pad(m)}`;
};
export const mesAntesCiclo = (mes) => {
  let [a, m] = mes.split("-").map(Number);
  m -= 1;
  if (m < 1) {
    m = 12;
    a -= 1;
  }
  return `${a}-${pad(m)}`;
};
export const somarDiasCiclo = (iso, n) => {
  const d = new Date(`${iso}T12:00:00`);
  d.setDate(d.getDate() + n);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};
const diaNoMes = (mes, dia) => `${mes}-${pad(Math.min(Math.max(1, num(dia) || 1), diasNoMes(mes)))}`;

export function configCiclo(pref) {
  return { ...CICLO_PADRAO, ...(pref || {}), meses: pref?.meses || {}, rodadas: pref?.rodadas || {} };
}

/** Datas do ciclo que começa no mês `mes`: pausa nesse mês, religa no mês seguinte. */
export function datasDoCiclo(cfg, mes) {
  const o = cfg?.meses?.[mes] || {};
  return { mes, pausar: o.pausar || diaNoMes(mes, cfg.pausarDia), religar: o.religar || diaNoMes(mesDepois(mes), cfg.religarDia), trocado: !!(o.pausar || o.religar) };
}

/** A pausa do período é do ciclo? (o último ajuste "pausa" ainda aberto tem o motivo do ciclo) */
export function pausaDoCiclo(periodo) {
  let aberta = null;
  for (const a of Array.isArray(periodo?.ajustes) ? periodo.ajustes : []) {
    if (a?.tipo === "pausa" && !aberta) aberta = a;
    else if (a?.tipo === "volta" && aberta) aberta = null;
  }
  return !!aberta && String(aberta.motivo || "").includes(MOTIVO_CICLO);
}

/**
 * Onde o ciclo está hoje. linhas = linhasAds.linhas (cada uma com periodos e periodoLigado).
 * → { ativo, fase: "desligado"|"ligado"|"pausar"|"pausado"|"religar", mes, pausar, religar,
 *     aPausar: [{ linha, periodo }], pausados: [{ id, chave, nome, data, religado }], faltaReligar }
 */
export function estadoCiclo(cfg, hoje, linhas = [], periodoLigado = () => true) {
  const c = configCiclo(cfg);
  if (!c.ativo) return { ativo: false, fase: "desligado" };
  const mesHoje = hoje.slice(0, 7);
  const dHoje = datasDoCiclo(c, mesHoje);
  const ant = mesAntesCiclo(mesHoje);
  const dAnt = datasDoCiclo(c, ant);
  const rodAnt = c.rodadas[ant];
  const pendAnt = rodAnt && Object.keys(rodAnt.pausados || {}).some((id) => !rodAnt.religados?.[id]);
  // Ciclo do mês passado ainda não religado → ele manda (pausado até o dia de religar; depois, religar).
  // Ligou o ciclo depois do dia de pausar deste mês: começa no mês seguinte (não pede pra pausar já).
  const valeEsteMes = !c.desde || dHoje.pausar >= c.desde;
  const d = pendAnt ? dAnt : hoje >= dHoje.pausar && valeEsteMes ? dHoje : null;
  if (!d) return { ativo: true, fase: "ligado", proximo: valeEsteMes ? dHoje : datasDoCiclo(c, mesDepois(mesHoje)) };
  const rod = c.rodadas[d.mes] || { pausados: {}, religados: {} };
  // Linhas com período ligado (fora teste de lançamento) — as que entram no ciclo.
  const ligadas = [];
  for (const l of linhas || []) {
    for (const p of l.periodos || []) {
      if (!p?.id || p.tipo === "teste" || !periodoLigado(p, hoje)) continue;
      ligadas.push({ linha: l, periodo: p });
    }
  }
  const pausados = Object.entries(rod.pausados || {}).map(([id, x]) => ({ id, ...x, religado: rod.religados?.[id] || null }));
  const idsPausados = new Set(pausados.map((p) => p.id));
  const aPausar = hoje < d.religar ? ligadas.filter((x) => !idsPausados.has(x.periodo.id) && !pausaDoCiclo(x.periodo)) : [];
  const faltaReligar = pausados.filter((p) => !p.religado);
  let fase;
  if (hoje >= d.religar) fase = faltaReligar.length ? "religar" : "ligado";
  else fase = aPausar.length ? "pausar" : "pausado";
  return { ativo: true, fase, mes: d.mes, pausar: d.pausar, religar: d.religar, trocado: d.trocado, aPausar, pausados, faltaReligar, ligadas };
}

/**
 * Relatório de um ciclo: por dia, com o Ads ligado (dia 1º até a véspera da pausa)
 * × pausado (da pausa até a véspera de religar). medir(de, ate) → { pedidos, vendas, lucro, ads }.
 */
export function relatorioCiclo(cfg, mes, hoje, medir) {
  const c = configCiclo(cfg);
  const d = datasDoCiclo(c, mes);
  const rod = c.rodadas[mes];
  if (!rod || !Object.keys(rod.pausados || {}).length) return null;
  const datasPausa = Object.values(rod.pausados).map((p) => p.data).filter(Boolean).sort();
  const datasVolta = Object.values(rod.religados || {}).filter(Boolean).sort();
  const pausouEm = datasPausa[0] || d.pausar;
  const religouEm = datasVolta[datasVolta.length - 1] || null;
  const fimPausa = somarDiasCiclo(religouEm || d.religar, -1);
  const ontem = somarDiasCiclo(hoje, -1);
  const trecho = (de, ate) => {
    const a = ate < ontem ? ate : ontem;
    if (a < de) return null;
    const dias = Math.round((new Date(`${a}T12:00:00`) - new Date(`${de}T12:00:00`)) / 864e5) + 1;
    const m = medir(de, a) || {};
    const por = (v) => num(v) / dias;
    return { de, ate: a, dias, pedidos: por(m.pedidos), vendas: por(m.vendas), lucro: por(m.lucro), ads: por(m.ads), sobrou: por(num(m.lucro) - num(m.ads)) };
  };
  return { mes, pausouEm, religouEm, anuncios: Object.keys(rod.pausados).length, ligado: trecho(`${mes}-01`, somarDiasCiclo(pausouEm, -1)), pausado: trecho(pausouEm, fimPausa), fechado: !!religouEm };
}

/** Rodadas com pausa, mais nova primeiro. */
export const mesesComCiclo = (cfg) =>
  Object.keys(configCiclo(cfg).rodadas)
    .filter((m) => Object.keys(cfg.rodadas[m]?.pausados || {}).length)
    .sort((a, b) => b.localeCompare(a));
