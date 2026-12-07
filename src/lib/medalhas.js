// Metas com medalhas (07/12/2026, aprovado pela prévia "Metas da loja"). PURO.
// Base = média do faturado dos 3 últimos meses FECHADOS (mín. 2). Níveis: Bronze = a
// média, Prata +10%, Ouro +20%, Diamante +35% (de R$ 50 em 50). Recorde = passar o
// melhor mês da loja (selo). A meta do mês é gerada no dia 1º (ou na 1ª visita do mês)
// e fica PARADA até o fim do mês (retrato em preferencias_loja `metas:medalhas`).
// A medalha só vale com o "Sobrou pra você" ≥ 0. Meta de lucro = média do "Sobrou" dos
// mesmos meses + 10%; enquanto essa média for ≤ 0, a meta é "sair do vermelho" (≥ 0).
// Faturado e Sobrou = a MESMA conta do "Estou ganhando?" (cascataDoPeriodo).

export const NIVEIS_MEDALHA = [
  { k: "bronze", n: "Bronze", pct: 0, cor: "#b87333" },
  { k: "prata", n: "Prata", pct: 0.1, cor: "#9aa3ad" },
  { k: "ouro", n: "Ouro", pct: 0.2, cor: "#d4a017" },
  { k: "diamante", n: "Diamante", pct: 0.35, cor: "#3fa7d6" },
];
export const COR_RECORDE = "#8b4fd1";
export const MESES_BASE = 3;
export const MIN_MESES = 2;
export const RETA_DIAS = 5; // últimos dias do mês: aviso da próxima medalha
export const RETA_PERTO = 0.25; // "perto" = falta até 25% da meta da próxima
export const LUCRO_EXTRA = 0.1;
export const CHAVE_MEDALHAS = "metas:medalhas";

const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const r2 = (v) => Math.round(num(v) * 100) / 100;
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const dataDe = (s) => new Date(`${s}T12:00:00`);
export function somarDiasM(s, n) {
  const d = dataDe(s);
  d.setDate(d.getDate() + n);
  return iso(d);
}
export const diasNoMes = (mes) => new Date(Number(mes.slice(0, 4)), Number(mes.slice(5, 7)), 0).getDate();
export function mesesAntes(mes, n) {
  const out = [];
  let a = Number(mes.slice(0, 4));
  let m = Number(mes.slice(5, 7));
  for (let i = 0; i < n; i++) {
    m--;
    if (m === 0) {
      m = 12;
      a--;
    }
    out.push(`${a}-${String(m).padStart(2, "0")}`);
  }
  return out;
}
const dow = (s) => dataDe(s).getDay(); // dom = 0
const arred = (v) => Math.ceil(v / 50) * 50;

/** Níveis completos de um retrato (meta por k). */
export function niveisDoRetrato(ret) {
  if (!ret) return [];
  const por = new Map((ret.niveis || []).map((x) => [x.k, num(x.meta)]));
  return NIVEIS_MEDALHA.map((nv) => ({ ...nv, meta: por.get(nv.k) ?? arred(num(ret.base) * (1 + nv.pct)) }));
}

/**
 * Meta do mês pelas medalhas. meses = [{ mes, pago, liquido, depoisAds }] (meses FECHADOS;
 * os outros são ignorados). null = menos de 2 meses com venda.
 */
export function metaDasMedalhas({ mes, meses }) {
  const fechados = (meses || []).filter((m) => m.mes < mes && num(m.pago) > 0).sort((a, b) => b.mes.localeCompare(a.mes));
  const base3 = fechados.slice(0, MESES_BASE);
  if (base3.length < MIN_MESES) return null;
  const base = r2(base3.reduce((t, m) => t + num(m.pago), 0) / base3.length);
  const lucros = base3.map((m) => m.liquido).filter((v) => v != null && Number.isFinite(Number(v)));
  const mediaLucro = lucros.length ? r2(lucros.reduce((t, v) => t + num(v), 0) / lucros.length) : null;
  const lucroMeta = mediaLucro == null ? 0 : mediaLucro <= 0 ? 0 : arred(mediaLucro * (1 + LUCRO_EXTRA));
  const somaPago = base3.reduce((t, m) => t + num(m.pago), 0);
  const somaDepois = base3.reduce((t, m) => t + num(m.depoisAds ?? m.pago), 0);
  return {
    mes,
    base,
    meses: base3.map((m) => ({ mes: m.mes, pago: r2(m.pago) })),
    niveis: NIVEIS_MEDALHA.map((nv) => ({ k: nv.k, meta: arred(base * (1 + nv.pct)) })),
    recorde: r2(Math.max(0, ...fechados.map((m) => num(m.pago)))),
    mediaLucro,
    lucroMeta,
    margem: somaPago > 0 ? Math.round((somaDepois / somaPago) * 10000) / 10000 : 0,
  };
}

/**
 * Peso de cada dia da semana pelas vendas das últimas `semanas` semanas antes de hoje
 * (média = 1; entre 0,5 e 1,6). Sem venda = todos 1.
 */
export function pesosDoDia(vendasDia, hoje, semanas = 8) {
  const soma = [0, 0, 0, 0, 0, 0, 0];
  for (let i = 1; i <= semanas * 7; i++) {
    const d = somarDiasM(hoje, -i);
    soma[dow(d)] += num(vendasDia.get(d));
  }
  const media = soma.reduce((t, v) => t + v, 0) / 7;
  if (!(media > 0)) return [1, 1, 1, 1, 1, 1, 1];
  return soma.map((v) => Math.min(1.6, Math.max(0.5, v / media)));
}

const maiorSequencia = (lista) => {
  let atual = 0;
  let melhor = 0;
  for (const ok of lista) {
    atual = ok ? atual + 1 : 0;
    melhor = Math.max(melhor, atual);
  }
  return { atual, melhor };
};

/**
 * Andamento do mês. vendasDia = Map 'AAAA-MM-DD' → faturado do dia. liquido = "Sobrou pra
 * você" do mês até hoje (null = sem conta). fixas = contas fixas do mês (pra estimar a sobra).
 */
export function andamentoMedalhas({ retrato, hoje, vendasDia, pesos, liquido = null, fixas = 0 }) {
  if (!retrato) return null;
  const mes = retrato.mes;
  const dias = diasNoMes(mes);
  const dataD = (d) => `${mes}-${String(d).padStart(2, "0")}`;
  const hojeD = hoje.slice(0, 7) === mes ? Number(hoje.slice(8, 10)) : hoje > `${mes}-${dias}` ? dias + 1 : 0;
  const v = (d) => num(vendasDia.get(dataD(d)));
  const peso = (d) => num(pesos?.[dow(dataD(d))]) || 1;
  let feito = 0;
  let fechados = 0;
  for (let d = 1; d <= Math.min(hojeD, dias); d++) {
    feito += v(d);
    if (d < hojeD) fechados += v(d);
  }
  feito = r2(feito);
  fechados = r2(fechados);
  const niveis = niveisDoRetrato(retrato);
  const atingidos = niveis.filter((nv) => feito >= nv.meta);
  const prox = niveis.find((nv) => feito < nv.meta) || null;
  const ant = atingidos[atingidos.length - 1] || null;
  const alvo = prox || niveis[niveis.length - 1];
  let pesoMes = 0;
  let pesoRest = 0;
  for (let d = 1; d <= dias; d++) {
    pesoMes += peso(d);
    if (d >= hojeD) pesoRest += peso(d);
  }
  const diasRest = Math.max(0, dias - Math.max(hojeD, 1) + 1);
  // meta de um dia pra fechar o nível: o que falta (sem contar hoje) repartido pelo peso
  const diaMeta = (nv, d) => (pesoRest > 0 ? (Math.max(0, nv.meta - fechados) / pesoRest) * peso(d) : 0);
  const fatiaDia = (nv, d) => (nv.meta / pesoMes) * peso(d); // a parte "natural" do dia na meta

  // semana (seg a dom), só os dias deste mês
  const hojeData = hojeD >= 1 && hojeD <= dias ? dataD(hojeD) : null;
  const semDias = [];
  if (hojeData) {
    const ini = somarDiasM(hojeData, -((dow(hojeData) + 6) % 7));
    for (let i = 0; i < 7; i++) semDias.push(somarDiasM(ini, i));
  }
  const noMes = (s) => s.slice(0, 7) === mes;
  const diaNum = (s) => Number(s.slice(8, 10));
  const semMetaDe = (nv) => semDias.filter(noMes).reduce((t, s) => t + fatiaDia(nv, diaNum(s)), 0);
  const semFeito = semDias.filter((s) => noMes(s) && s <= hojeData).reduce((t, s) => t + v(diaNum(s)), 0);
  const vHoje = hojeData ? v(hojeD) : 0;
  const semNiv = niveis.find((nv) => semFeito < semMetaDe(nv)) || null; // null = Diamante da semana batido
  const semAlvo = semNiv || niveis[niveis.length - 1];
  const semNivAnt = semNiv ? niveis[niveis.indexOf(semNiv) - 1] || null : niveis[niveis.length - 1];
  const semMeta = semMetaDe(semAlvo);
  const restSem = semDias.filter((s) => noMes(s) && s >= hojeData).reduce((t, s) => t + peso(diaNum(s)), 0);
  const diaSem = (d) => (restSem > 0 ? (Math.max(0, semMeta - (semFeito - vHoje)) / restSem) * peso(d) : 0);
  const semana = hojeData
    ? {
        ini: semDias[0],
        fim: semDias[6],
        niv: semNiv,
        nivAnt: semNivAnt,
        meta: r2(semMeta),
        feito: r2(semFeito),
        dias: semDias.map((s) => {
          if (!noMes(s)) return { data: s, fora: true };
          const d = diaNum(s);
          const meta = s >= hojeData ? diaSem(d) : fatiaDia(semAlvo, d);
          const val = v(d);
          return { data: s, dia: d, meta: r2(meta), v: r2(val), estado: s > hojeData ? "fut" : s === hojeData ? "hoje" : val >= meta ? "bat" : "nao" };
        }),
      }
    : null;
  const hojeMeta = hojeData ? r2(Math.max(diaMeta(alvo, hojeD), diaSem(hojeD))) : null;

  // calendário e sequência: dia bateu a parte dele do Bronze (a média)
  const bronze = niveis[0];
  const calendario = [];
  const okDias = [];
  for (let d = 1; d <= dias; d++) {
    const s = dataD(d);
    if (d < hojeD) {
      const ok = v(d) >= fatiaDia(bronze, d);
      okDias.push(ok);
      calendario.push({ data: s, dia: d, estado: ok ? "bat" : "nao", v: r2(v(d)) });
    } else calendario.push({ data: s, dia: d, estado: d === hojeD ? "hoje" : "fut", v: d === hojeD ? r2(v(d)) : null });
  }
  const sequencia = maiorSequencia(okDias);

  const ritmo = hojeD > 1 && hojeD <= dias ? r2((fechados / (hojeD - 1)) * dias) : hojeD > dias ? feito : null;
  const margem = num(retrato.margem);
  const porNivel = niveis.map((nv) => {
    const falta = r2(Math.max(0, nv.meta - feito));
    const semanaFalta = hojeData ? r2(semDias.filter((s) => noMes(s) && s >= hojeData).reduce((t, s) => t + diaMeta(nv, diaNum(s)), 0)) : 0;
    return { ...nv, falta, porDia: diasRest > 0 && falta > 0 ? r2(falta / diasRest) : 0, semana: falta > 0 ? semanaFalta : 0, sobra: r2(nv.meta * margem - num(fixas)), batida: feito >= nv.meta };
  });
  const recorde = num(retrato.recorde);
  const lucroMeta = num(retrato.lucroMeta);
  const lucro = liquido == null ? null : { valor: r2(liquido), meta: lucroMeta, sairDoVermelho: !(retrato.mediaLucro > 0), ok: liquido >= lucroMeta, valida: liquido >= 0 };
  let reta = null;
  if (prox && hojeD >= 1 && hojeD <= dias && dias - hojeD + 1 <= RETA_DIAS) {
    const falta = prox.meta - feito;
    if (falta <= prox.meta * RETA_PERTO) reta = { niv: prox, falta: r2(falta), porDia: r2(falta / Math.max(1, dias - hojeD + 1)) };
  }
  return {
    mes,
    dias,
    hojeD,
    feito,
    fechados,
    niveis: porNivel,
    prox,
    ant,
    alvo,
    prog: alvo.meta > 0 ? Math.min(1, feito / alvo.meta) : 0,
    ritmo,
    ritmoNivel: ritmo == null ? null : [...niveis].reverse().find((nv) => ritmo >= nv.meta) || null,
    semana,
    hojeMeta,
    vHoje: r2(vHoje),
    calendario,
    sequencia,
    recorde,
    bateuRecorde: recorde > 0 && feito > recorde,
    lucro,
    reta,
  };
}

/** Medalha de um mês fechado. meses = [{ mes, pago, liquido }]; retratos = { mes: retrato }. */
export function historicoMedalhas({ retratos, meses, mesAtual }) {
  const por = new Map((meses || []).map((m) => [m.mes, m]));
  return Object.keys(retratos || {})
    .filter((m) => /^\d{4}-\d{2}$/.test(m) && m < mesAtual)
    .sort((a, b) => b.localeCompare(a))
    .map((m) => {
      const ret = retratos[m];
      const r = por.get(m);
      const pago = num(r?.pago);
      const niveis = niveisDoRetrato(ret);
      const med = [...niveis].reverse().find((nv) => pago >= nv.meta) || null;
      const liquido = r?.liquido ?? null;
      return { mes: m, pago: r2(pago), liquido, medalha: med, valida: liquido == null || liquido >= 0, recorde: num(ret.recorde) > 0 && pago > num(ret.recorde), bronze: niveis[0]?.meta || 0 };
    });
}
