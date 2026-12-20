// Ads — conta ÚNICA de "vale usar Ads neste produto? aumento, mantenho,
// reduzo ou pauso?" (out/2026, schema v44). Funções puras: recebem os
// registros semanais do item (rampa_registros ou afiliado_registros fora de
// rampa), os períodos de Ads (ads_periodos) e o lucro no preço; devolvem UMA
// situação com o motivo escrito. Quem mostra: Crescimento → Ads, cartão de Ads
// do Detalhe da Rampa e o Início. Ads é custo de venda, não entra no preço.
//
// Método (combinado com o Gustavo, vídeo "Ads não é milagre, é método"):
// 1) 7 dias de aprendizado sem mexer em meta nem orçamento;
// 2) depois, decisão AO VIVO (plano de 14/10/2026): pelo andamento (CSV do
//    Shopee Ads) ou pela semana registrada, 3 dias depois de cada
//    ajuste. Retorno = ROAS ÷ ROAS de equilíbrio (= lucro que cada R$ 1 de Ads
//    trouxe — Ads é investimento). Gastou ≥ 80% do orçamento: < 1× → 3 saídas
//    (muitos cliques sem venda → arrumar o anúncio; já no mínimo de R$ 10/dia
//    → subir a meta ou pausar; senão → reduzir); 1–1,2× → manter; 1,2–2× →
//    +20%; ≥ 2× → +30% (máximo — 16/10/2026, "não dá estouro de uma vez").
//    Gastou pouco → baixar a meta;
// 3) Ads da loja ≤ teto (tabela progressiva de 30 dias).
// Método do Luan (16/10/2026, schema v57): produto novo = LANCE AUTOMÁTICO
// (tipo 'auto', sem meta) e orçamento baixo; dia 3 sem venda = parar e
// arrumar o anúncio (vale pra todo período); dia 7 = virar meta de ROAS com o
// ROAS que bateu. Pausar pra revisar mantém o período (ajustes {tipo:'pausa'|
// 'volta'}); GMV Max da Loja = período item_tipo 'loja' (avaliarAdsLoja).
import { porSemana, vendasParaDecisao } from "./rampa.js";

const num = (v) => {
  const x = Number(String(v ?? "").replace(",", "."));
  return isFinite(x) ? x : 0;
};
const somarDiasIso = (iso, n) => {
  const d = new Date(`${iso}T12:00:00`);
  d.setDate(d.getDate() + n);
  return d.toISOString().slice(0, 10);
};
const diasEntre = (a, b) => Math.round((new Date(`${b}T12:00:00`) - new Date(`${a}T12:00:00`)) / 86400000);
const um = (v) => Number(v).toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const moeda = (v) => `R$ ${Number(v).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const dm = (iso) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}` : "");

export const REGRAS_ADS = {
  aprendizadoDias: 7, // Shopee: até 7 dias de aprendizado (GMV Max)
  aumento: 0.2, // 1º degrau da escada de aumento (retorno 1,2–2×)
  aumentoMax: 0.3, // retorno ≥ 2× → +30% no máximo (sem +50%/dobrar)
  diaConferencia: 3, // dia 3: sem venda via Ads = parar e arrumar o anúncio
  diaFracoPct: 0.3, // 1º dia com gasto < 30% do orçamento não conta nos 3 dias
  pausaLembrarDias: 3, // pausado pra revisar há 3 dias → lembrar de despausar
  prejuizoRetorno: 0.5, // ROAS < metade do equilíbrio a partir do dia 3 = Ads no prejuízo (decisão imediata)
  prejuizoGastoMin: 15, // …com pelo menos R$ 15 gastos (ou 1,5 dia de orçamento)
  pausaLongaDias: 21, // pausado há 21 dias → a Shopee começa a perder o aprendizado
  // Queda com o Ads ligado (17/10/2026): últimos 3 dias × os 14 anteriores.
  estabelecidoVendas: 10, // ≥ 10 vendas via Ads na base (ou ≥ 1/dia) = "já vende bem"
  estabelecidoRitmo: 1,
  quedaBaseDias: 14, // base de comparação: o ritmo dos 14 dias antes
  quedaPct: 0.4, // vendas/dia caíram ≥ 40% = sinal (dia 3) …
  quedaAcaoDias: 7, // … e se seguir assim por 7 dias (ROAS < equilíbrio) = agir
  paradaVendas: 3, // gastou o equivalente a 3 vendas (pelo custo por venda dele) sem vender = parou de vez
  lojaGastoMinDia: 1, // campanha da loja gastando < R$ 1/dia por 7 dias = meta alta demais
  lojaMetaFator: 2, // SEM USO desde 05/11/2026 (meta fixa da loja = lojaMeta)
  lojaMeta: 30, // GMV Max da Loja: meta 30 e orçamento ilimitado (método do Luan, 05/11/2026)
  // Campeões × reservas (05/11/2026): campeão = curva A (lucro 90 dias) E ≥ 1 venda paga/dia
  // (14 dias) E ≥ 3× a média dos outros anúncios que vendem → Ads individual; o resto =
  // reserva → GMV Max da Loja.
  campeaoRitmo: 1,
  campeaoVezes: 3,
  aumentoMeta: 0.2, // cenário bom: +20% no orçamento E na meta (Luan)
  metaAmarelo: 0.15, // abaixo da meta: nova meta = o que bateu + 15% (nunca acima da antiga), orçamento pela metade
  baixarMeta: 0.1, // bateu a meta mas não gastou: baixe 10% (nunca abaixo do mínimo)
  fimMesQueda: 0.4, // fim de mês (25 → penúltimo dia): só segura se as vendas não caíram mais que 40%
  decisaoDias: 7, // depois de cada ajuste: decide de novo em 7 dias (21/10/2026, Gustavo: "20% na semana — 3 dias não é nada")
  metaFator: 1.3, // meta sugerida = equilíbrio × 1,3
  metaAltaFator: 2, // meta > 2× o equilíbrio = alta pra começar
  escada: { manterAte: 1.3, dobroAte: [2, 3] }, // SEM USO na decisão desde 05/11/2026 (Medidor ainda mostra as faixas)
  minVendasAumento: 7, // SEM USO desde 30/11/2026 (trocado pelo retornoSubir)
  retornoSubir: 1.3, // aumentar só com retorno ≥ 1,3× (cada R$ 1 de Ads volta R$ 1,30 de lucro, pedidos pagos) — 30/11/2026
  cliquesConversao: 30, // cliques no período pra julgar a conversão
  conversaoMin: 0.01, // vendas ÷ cliques abaixo disso = problema é o anúncio
  constanciaDias: 3, // média de 3 dias × os 3 anteriores
  constanciaQueda: 0.3, // caiu > 30% com retorno ≥ 1,2× → sugerir aumento
  constanciaAlta: 0.5, // subiu ≥ 50% e a farm não acompanha → segurar
  andamentoAvisoDias: 3, // Início: andamento mais velho que isso → lembrar
  tetoLoja: 0.15, // Ads da semana ≤ 15% do faturamento da semana (loja)
  roasInviavel: 8, // equilíbrio acima disso = Ads não se paga neste preço
  cliquesSemVenda: 50,
  gastoCheio: 0.8, // gastou ≥ 80% do orçamento da semana = a Shopee achou onde gastar
  gastoBaixo: 0.5, // gastou < 50% = meta alta demais, a Shopee está segurando
  folgaEscala: 2, // ROAS ≥ 2× a meta = dá pra escalar mais
  diasTentarDeNovo: 30,
  organicoAlto: 0.6,
  vendeSozinho: 5, // vendas orgânicas por semana pra "não precisa de Ads"
  minDiario: 15, // mínimo diário de Ads da Shopee (R$ 15 desde 05/11/2026 — o que ela pede ao criar)
  // Ads sazonal (produto "só na época de…", out/2026) — fases contadas a partir
  // da data-limite (no alvo) e da data: Aquecer → Ajustar → Alavancar → Corte.
  aquecerDias: 45, // Aquecer começa 45 dias antes da data-limite
  ajustarDias: 21, // Ajustar começa 21 dias antes da data-limite
  corteDias: 9, // Corte: pausa 9 dias antes da data (17/12/2026, Gustavo: comprou até o dia 16 chega até o 23 — no Natal o cliente quer em mãos no 24)
  avisoCorteDias: 2, // avisa N dias antes da pausa (Início e Telegram)
  alavancarAumento: 0.3, // no Alavancar o aumento pode ser de até 30%
  alavancarAprendizado: 3, // e decide a cada 3 dias (pelo andamento)
  andamentoMaxDias: 4, // andamento mais velho que isso: atualize antes de decidir
  // Teto de Ads da loja (out/2026): progressivo pelo faturamento dos últimos
  // 30 dias — cada % vale só pro pedaço da faixa (como imposto de renda) — e
  // NUNCA mais que travaLucro × o lucro dos últimos 30 dias.
  faixasTeto: [
    { ate: 1000, fixo: 150 }, // até R$ 1.000: valor FIXO (decisão do Gustavo: loja começando, R$ 150/mês mesmo vendendo pouco)
    { ate: 3000, pct: 0.12 },
    { ate: 5000, pct: 0.1 },
    { ate: 10000, pct: 0.08 },
    { ate: 30000, pct: 0.07 },
    { ate: 60000, pct: 0.06 },
    { ate: 100000, pct: 0.05 },
    { ate: 150000, pct: 0.04 },
    { ate: null, pct: 0.03 },
  ],
  travaLucro: 0.5,
};

// Fase da loja pelo faturamento (só rótulo): até 5 mil Alavancado, até 60 mil Mediano.
export function faseDaLoja(faturamento) {
  return faturamento <= 5000 ? "Alavancado" : faturamento <= 60000 ? "Mediano" : "Conservador";
}
// Teto do mês pelas faixas (cada % sobre o pedaço dentro da faixa; faixa com
// `fixo` vale aquele valor em R$ inteiro, mesmo sem faturar).
export function tetoPorFaixas(faturamento, faixas = REGRAS_ADS.faixasTeto) {
  let total = 0;
  let de = 0;
  for (const f of faixas) {
    const ate = f.ate == null ? Infinity : num(f.ate);
    if (f.fixo != null) total += num(f.fixo);
    else if (faturamento > de) total += (Math.min(faturamento, ate) - de) * num(f.pct);
    de = ate;
    if (faturamento <= de) break;
  }
  return Math.round(total * 100) / 100;
}
// Valor fixo mínimo (a faixa com `fixo`, se houver) — a trava do lucro não corta abaixo dele.
const fixoDasFaixas = (faixas) => (faixas || []).filter((f) => f.fixo != null).reduce((t, f) => t + num(f.fixo), 0);
// Teto de Ads da loja: { faturamento, lucro, gasto (30 dias), fase, pelaTabela, pelaTrava, teto, pct, acimaTeto, passaria(extraNoMes) }.
export function tetoDaLoja({ faturamento = 0, lucro = 0, gasto = 0, regras = REGRAS_ADS }) {
  const pelaTabela = tetoPorFaixas(faturamento, regras.faixasTeto || REGRAS_ADS.faixasTeto);
  const pelaTrava = Math.max(0, num(regras.travaLucro) * lucro);
  const fixo = fixoDasFaixas(regras.faixasTeto || REGRAS_ADS.faixasTeto);
  const teto = Math.max(fixo, Math.min(pelaTabela, pelaTrava));
  return {
    faturamento,
    lucro,
    gasto,
    fase: faseDaLoja(faturamento),
    pelaTabela,
    pelaTrava,
    teto,
    limitadoPelaTrava: pelaTrava < pelaTabela - 0.005 && teto > fixo + 0.005,
    pct: faturamento > 0 ? gasto / faturamento : null,
    acimaTeto: faturamento > 0 && gasto > teto + 0.005,
    passaria: (extraMes) => faturamento > 0 && gasto + extraMes > teto,
  };
}

// Teto do MÊS (06/11/2026, pedido do Gustavo: "do dia 1º ao último dia do mês;
// virou o mês, zera"). Gasto = Ads do dia 1º até hoje. Faturamento que escolhe a
// faixa = o MAIOR entre o mês anterior inteiro e o mês atual (projetado pro mês
// inteiro a partir do 7º dia — antes disso, o que já faturou); o lucro da trava
// vem da mesma base. Ninguém fica sem verba no dia 1º.
export function tetoDoMes({ hoje, atual = {}, anterior = {}, regras = REGRAS_ADS }) {
  const mes = String(hoje).slice(0, 7);
  const [a, m] = mes.split("-").map(Number);
  const diasNoMes = new Date(Date.UTC(a, m, 0)).getUTCDate();
  const dia = Number(String(hoje).slice(8, 10)) || 1;
  const fatMes = num(atual.faturamento);
  const lucroMes = num(atual.lucro);
  const proj = dia >= 7 ? diasNoMes / dia : 1;
  const fatProj = fatMes * proj;
  const usaAnterior = num(anterior.faturamento) > fatProj;
  const base = usaAnterior
    ? { faturamento: num(anterior.faturamento), lucro: num(anterior.lucro), origem: "anterior" }
    : { faturamento: fatProj, lucro: lucroMes * proj, origem: dia >= 7 ? "projetado" : "mes" };
  const t = tetoDaLoja({ faturamento: base.faturamento, lucro: base.lucro, gasto: num(atual.gasto), regras });
  const diasRestantes = diasNoMes - dia + 1; // hoje incluso
  return {
    ...t,
    mes,
    de: `${mes}-01`,
    diasNoMes,
    diasRestantes,
    base: base.origem,
    fatMes,
    lucroMes,
    fatAnterior: num(anterior.faturamento),
    pct: fatMes > 0 ? num(atual.gasto) / fatMes : null,
    // ritmo: o gasto de hoje em diante no mesmo passo chega a quanto no fim do mês?
    noRitmo: dia > 0 ? (num(atual.gasto) / dia) * diasNoMes : null,
    // um aumento de X/dia vale pros dias que faltam do mês (não 30), em cima do ritmo de hoje
    passaria: (extraPorDia) => num(atual.gasto) + (num(atual.gasto) / dia) * (diasRestantes - 1) + num(extraPorDia) * diasRestantes > t.teto,
  };
}

const MESES_TETO = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
export const nomeMesTeto = (T) => (T?.mes ? MESES_TETO[Number(T.mes.slice(5, 7)) - 1] || T.mes : "");
// "faixa pelo faturamento de outubro (R$ X)" / "pelo ritmo de novembro (R$ X no mês)".
export function textoBaseTeto(T) {
  if (!T?.mes) return "";
  const ant = MESES_TETO[(Number(T.mes.slice(5, 7)) + 10) % 12];
  const r = (v) => `R$ ${Number(v || 0).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  if (T.base === "anterior") return `faixa pelo faturamento de ${ant} (${r(T.faturamento)})`;
  if (T.base === "projetado") return `faixa pelo ritmo de ${nomeMesTeto(T)} (${r(T.faturamento)} no mês)`;
  return `faixa pelo faturado em ${nomeMesTeto(T)} (${r(T.faturamento)})`;
}

// Fase do Ads sazonal hoje (infoSazonal de calendario.js; só tipo "epoca").
// → { fase: fora|aquecer|ajustar|alavancar|corte|depois, nome, evento, limite, inicio, fim, titulo, texto } ou null.
export const FASES_ADS = {
  fora: { titulo: "Fora da temporada", texto: "Ads desligado até começar o Aquecer." },
  aquecer: { titulo: "Aquecer", texto: "Ads barato (R$ 10/dia) pra plataforma aprender quem compra. Não precisa vender muito, mas o que vender tem que deixar lucro." },
  ajustar: { titulo: "Ajustar", texto: "Método normal: uma decisão por semana — lucrou e gastou o orçamento, aumenta; abaixo do mínimo, reduz ou pausa." },
  alavancar: { titulo: "Alavancar", texto: "Mesmo método, mais rápido: decide a cada 3–4 dias pelo andamento atualizado e aumenta até 30% — só se estiver lucrando." },
  corte: { titulo: "Corte", texto: "Pausar o Ads: a entrega não chega mais a tempo da data." },
  depois: { titulo: "Depois da data", texto: "Ads desligado (entressafra)." },
};
export function faseAdsSazonal(sz, hoje, regras = REGRAS_ADS) {
  if (!sz || sz.tipo !== "epoca") return null;
  const ev = sz.fase === "entressafra" || sz.fase === "aguardando" ? sz.proximo : sz;
  if (sz.fase === "entressafra" && num(sz.diasDesdeEvento) <= 30)
    return { fase: "depois", nome: sz.nome, evento: sz.anterior, inicio: somarDiasIso(sz.anterior, 1), fim: null, ...FASES_ADS.depois };
  if (!ev?.limite || !ev?.evento) return null;
  const L = ev.limite;
  const E = ev.evento;
  const ini = { aquecer: somarDiasIso(L, -num(regras.aquecerDias)), ajustar: somarDiasIso(L, -num(regras.ajustarDias)), alavancar: L, corte: somarDiasIso(E, -num(regras.corteDias)) };
  let fase = "fora";
  if (hoje > E) fase = "depois";
  else if (hoje >= ini.corte) fase = "corte";
  else if (hoje >= ini.alavancar) fase = "alavancar";
  else if (hoje >= ini.ajustar) fase = "ajustar";
  else if (hoje >= ini.aquecer) fase = "aquecer";
  const fimDe = { fora: ini.aquecer, aquecer: ini.ajustar, ajustar: ini.alavancar, alavancar: ini.corte, corte: E, depois: null };
  return { fase, nome: ev.nome || sz.nome, evento: E, limite: L, inicio: ini[fase] || null, fim: fimDe[fase], datas: ini, ...FASES_ADS[fase] };
}

export function regrasAds(cfgLoja) {
  return { ...REGRAS_ADS, ...(cfgLoja?.ads || {}) };
}

// ROAS de EQUILÍBRIO = preço ÷ lucro antes do Ads (no preço de AGORA): abaixo
// dele o Ads tira lucro. (Nas variáveis continua "empate".)
export const roasEmpate = (preco, lucro) => (lucro > 0 && preco > 0 ? preco / lucro : null);
// Meta sugerida pra começar: equilíbrio × 1,3 (1 casa, pra cima) — folga pra
// sobrar lucro sem deixar a Shopee seletiva demais (meta alta = entrega pra
// menos gente; meta baixa = mais alcance).
export const metaSugerida = (empate, regras = REGRAS_ADS) => (empate ? Math.ceil(empate * num(regras.metaFator || 1.3) * 10 - 1e-9) / 10 : null);
// Três réguas de ROAS (05/11/2026, calculadora do Luan): pela MARGEM antes do Ads
// (lucro ÷ preço). Mínimo = 1 ÷ margem (empate) · Ideal = sobra 15% depois do Ads
// = 1 ÷ (margem − 15%) · Excelente = sobra 30% = 1 ÷ (margem − 30%). Arredonda pra
// cima (2 casas). Margem ≤ 15% / ≤ 30% = ideal / excelente inatingível (null).
const teto2 = (v) => Math.ceil(v * 100 - 1e-9) / 100;
export const ROAS_MAX_SHOPEE = 30;
export function reguasRoas(preco, lucro, margemMin = null) {
  const pr = num(preco);
  const m = pr > 0 ? num(lucro) / pr : 0;
  if (!(m > 0)) return null;
  // A Shopee aceita meta de ROAS até 30 (05/11/2026): acima disso = inalcançável.
  const r = (x) => (x > 0 ? teto2(1 / x) : null);
  const cap = (v) => (v != null && v > ROAS_MAX_SHOPEE ? null : v);
  const minR = r(m);
  const ideR = r(m - 0.15);
  const excR = r(m - 0.3);
  return {
    margem: m,
    minimo: minR, // o empate fica sempre (é a conta do prejuízo)
    ideal: cap(ideR),
    excelente: cap(excR),
    // passou de 30: existe na conta, mas a Shopee não deixa pôr essa meta
    acimaMax: { minimo: minR != null && minR > ROAS_MAX_SHOPEE, ideal: ideR != null && ideR > ROAS_MAX_SHOPEE, excelente: excR != null && excR > ROAS_MAX_SHOPEE },
    lucroIdeal: pr * 0.15,
    lucroExcelente: pr * 0.3,
    // "Não indicado": margem antes do Ads abaixo da margem mínima (Metas de preço) — só aviso.
    naoIndicado: margemMin != null && m < num(margemMin) - 1e-9,
    margemMin,
  };
}
// Quanto sobra de margem (e R$ por pedido) com um ROAS: margem − 1 ÷ ROAS.
export function sobraDoAds(preco, lucro, roas) {
  const pr = num(preco);
  if (!(pr > 0) || !(num(roas) > 0)) return null;
  const s = num(lucro) / pr - 1 / num(roas);
  return { margem: s, porPedido: pr * s };
}
// A medição pegou o fim do mês (dia 25 ao penúltimo dia)? As vendas caem
// naturalmente nessa janela (Luan) — só segura reduzir/baixar meta.
export function pegaFimDeMes(de, ate) {
  if (!de || !ate) return false;
  for (let d = de; d <= ate; d = somarDiasIso(d, 1)) {
    const dia = Number(d.slice(8, 10));
    const amanha = somarDiasIso(d, 1);
    if (dia >= 25 && amanha.slice(5, 7) === d.slice(5, 7) && somarDiasIso(amanha, 1).slice(5, 7) === d.slice(5, 7)) return true;
  }
  return false;
}
// Campeão × reserva (05/11/2026): linhas = [{ chave, canalId, lucro90, ritmo14 }].
// Curva A = os que somam até 80% do lucro de 90 dias no canal (o que cruza entra).
export function classesDeAds(linhas, regras = REGRAS_ADS) {
  const out = {};
  const porCanal = new Map();
  for (const l of linhas || []) {
    if (!porCanal.has(l.canalId)) porCanal.set(l.canalId, []);
    porCanal.get(l.canalId).push(l);
  }
  for (const ls of porCanal.values()) {
    const tot = ls.reduce((t, l) => t + Math.max(0, num(l.lucro90)), 0);
    const ord = [...ls].filter((l) => num(l.lucro90) > 0).sort((a, b) => num(b.lucro90) - num(a.lucro90));
    const curvaA = new Set();
    let acc = 0;
    for (const l of ord) {
      if (tot > 0 && acc / tot >= 0.8) break;
      curvaA.add(l.chave);
      acc += num(l.lucro90);
    }
    for (const l of ls) {
      const outros = ls.filter((x) => x.chave !== l.chave && num(x.ritmo14) > 0);
      const media = outros.length ? outros.reduce((t, x) => t + num(x.ritmo14), 0) / outros.length : 0;
      const ritmo = num(l.ritmo14);
      const ehA = curvaA.has(l.chave);
      const campeao = ehA && ritmo >= num(regras.campeaoRitmo ?? 1) && ritmo >= num(regras.campeaoVezes ?? 3) * media - 1e-9;
      const motivo = campeao
        ? `curva A e ${um(ritmo)} vendas/dia (${media > 0 ? `${um(ritmo / media)}× a média dos outros` : "os outros não vendem"})`
        : !ehA
          ? "fora da curva A (lucro de 90 dias)"
          : ritmo < num(regras.campeaoRitmo ?? 1)
            ? `${um(ritmo)} venda/dia — campeão precisa de ≥ ${um(num(regras.campeaoRitmo ?? 1))}/dia`
            : `${um(ritmo)} vendas/dia, só ${um(media > 0 ? ritmo / media : 0)}× a média dos outros (precisa de ${num(regras.campeaoVezes ?? 3)}×)`;
      out[l.chave] = { classe: campeao ? "campeao" : "reserva", curvaA: ehA, ritmo, media, motivo };
    }
  }
  return out;
}
// Meta alta pra começar: mais que 2× o equilíbrio (Shopee quase não entrega).
export const metaAltaDemais = (meta, empate, regras = REGRAS_ADS) => !!(num(meta) > 0 && empate && num(meta) > empate * num(regras.metaAltaFator || 2) + 1e-9);
// Retorno do Ads = ROAS ÷ equilíbrio = lucro (antes do Ads) que cada R$ 1
// investido trouxe. Ads é investimento: retorno 2,8 = "cada R$ 1 voltou R$ 2,80 de lucro".
export const retornoAds = (roas, empate) => (roas != null && empate ? roas / empate : null);
export const textoRetorno = (ret) => (ret == null ? "" : `cada R$ 1 investido voltou ${moeda(ret)} de lucro`);
export const valorAumento = (orc, regras = REGRAS_ADS) => Math.ceil(num(orc) * (1 + regras.aumento));
// Escada do aumento pelo retorno: 1,2–2× → +20% · ≥ 2× → +30% (máximo).
export function passoDaEscada(retorno, regras = REGRAS_ADS) {
  const e = regras.escada || REGRAS_ADS.escada;
  if (retorno == null || retorno < e.manterAte) return 0;
  const base = num(regras.aumento) || 0.2;
  if (retorno < e.dobroAte[0]) return base;
  return Math.max(base, num(regras.aumentoMax) || 0.3);
}

// Pausas do período (método do Luan, 16/10/2026): "Pausei pra revisar" grava
// um ajuste {tipo:'pausa', data} e "Despausei" um {tipo:'volta', data,
// vendas (andamento na hora)}. O período continua ligado; os dias pausados
// não contam. → { pausado: {desde} | null, diasPausados, ultimaVolta }.
export function pausasDoPeriodo(periodo, hoje) {
  const aj = Array.isArray(periodo?.ajustes) ? periodo.ajustes : [];
  let desde = null;
  let motivo = null;
  let diasPausados = 0;
  let ultimaVolta = null;
  for (const a of aj) {
    if (a?.tipo === "pausa" && !desde) {
      desde = a.data;
      motivo = a.motivo || null;
    }
    else if (a?.tipo === "volta" && desde) {
      diasPausados += Math.max(0, diasEntre(desde, a.data));
      desde = null;
      ultimaVolta = a;
    }
  }
  if (desde && hoje) diasPausados += Math.max(0, diasEntre(desde, hoje));
  return { pausado: desde ? { desde, motivo, ciclo: String(motivo || "").includes("ciclo do Ads") } : null, diasPausados, ultimaVolta };
}
// Última volta ("Despausei") ou revisão ("Revisei"): daí em diante o Ads é
// conferido DE NOVO — dia 3 sem venda, prejuízo e cliques sem venda contam só
// o que aconteceu depois dela (17/10/2026, Gustavo: "já pausei, revisei e
// ativei — não deveria sugerir de novo, deveria esperar os 3 dias").
export function ultimaRevisao(periodo) {
  let ult = null;
  for (const a of Array.isArray(periodo?.ajustes) ? periodo.ajustes : []) if (a?.tipo === "volta" || a?.tipo === "revisei") ult = a;
  return ult;
}
// Acumulado do Ads ATÉ o fim do dia anterior a `data`, pelos envios do
// andamento (parcial + historico), interpolando gasto/cliques entre o envio
// de antes e o de depois; vendas = as do envio de antes (venda no meio conta
// como depois — nunca gera aviso falso de "sem venda").
// O 1º dia do período gastou menos de `diaFracoPct` (30%) do orçamento? Só dá
// pra saber com um envio do CSV que termina NO 1º dia (o acumulado dele = o dia).
export function primeiroDiaFraco(periodo, orcamento, regras = REGRAS_ADS) {
  const par = periodo?.parcial;
  if (!par || !(orcamento > 0)) return false;
  const d1 = String(periodo.inicio).slice(0, 10);
  const p = [...(Array.isArray(par.historico) ? par.historico : []), par].find((h) => h?.ate && String(h.ate).slice(0, 10) === d1);
  return !!p && num(p.gasto) < orcamento * num(regras.diaFracoPct ?? 0.3);
}

export function acumuladoAntesDe(periodo, data) {
  const par = periodo?.parcial;
  const zero = { gasto: 0, cliques: 0, vendas: 0 };
  if (!par?.ate || !data) return zero;
  const pts = [...(Array.isArray(par.historico) ? par.historico : []), par]
    .filter((h) => h?.ate)
    .map((h) => ({ ate: String(h.ate).slice(0, 10), gasto: num(h.gasto), cliques: num(h.cliques), vendas: num(h.vendas) }))
    .sort((a, b) => a.ate.localeCompare(b.ate));
  const t = somarDiasIso(data, -1);
  const p0 = [...pts].reverse().find((x) => x.ate <= t) || { ate: somarDiasIso(periodo.inicio, -1), ...zero };
  const p1 = pts.find((x) => x.ate > t);
  if (!p1) return { gasto: p0.gasto, cliques: p0.cliques, vendas: p0.vendas };
  const tot = diasEntre(p0.ate, p1.ate);
  const f = tot > 0 ? Math.max(0, Math.min(1, diasEntre(p0.ate, t) / tot)) : 0;
  return { gasto: p0.gasto + (p1.gasto - p0.gasto) * f, cliques: p0.cliques + (p1.cliques - p0.cliques) * f, vendas: p0.vendas };
}

const roasDe = (s, preco) => (num(s.ads_gasto) > 0 ? (num(s.ads_vendas) * (num(s.preco) || preco)) / num(s.ads_gasto) : null);

// Períodos do item × canal, mais novo primeiro. Ativo = sem `fim` ou fim ≥ hoje.
export function periodosDoItem(periodos, tipo, id, canalId) {
  return (periodos || [])
    .filter((p) => p.item_tipo === tipo && p.item_id === id && p.canal_id === canalId)
    .sort((a, b) => String(b.inicio).localeCompare(String(a.inicio)));
}
// Ligado = não foi encerrado (motivo_fim vazio — o "Encerrar" sempre grava um)
// e a data de fim, se houver, ainda não passou.
export const periodoLigado = (p, hoje) => !!p && !p.motivo_fim && (!p.fim || p.fim >= hoje);
export const periodoAtivo = (lista, hoje) => (lista || []).find((p) => periodoLigado(p, hoje)) || null;

// Ajustes do período (aumentou/reduziu orçamento, mudou a meta): o orçamento
// e a meta "de agora" são os do último ajuste.
// Pausa/volta/revisei não mudam orçamento nem meta (ficam fora daqui).
export function valoresAtuais(periodo) {
  const aj = (Array.isArray(periodo?.ajustes) ? periodo.ajustes : []).filter((a) => a && !["pausa", "volta", "revisei"].includes(a.tipo));
  const ultOrc = [...aj].reverse().find((a) => a.orcamento != null);
  const ultMeta = [...aj].reverse().find((a) => a.meta != null);
  const ult = aj[aj.length - 1] || {};
  return {
    orcamento: num(ultOrc?.orcamento ?? periodo?.orcamento_diario) || null,
    meta: num(ultMeta?.meta ?? periodo?.meta_roas) || null,
    ultimoAjuste: ult.data || null,
    // lance automático: vira meta quando um ajuste grava a meta (dia 7)
    automatico: periodo?.tipo === "auto" && !ultMeta,
  };
}

// Semanas (já por semana, × 7 ÷ dias) que caem num período: o registro cobre
// os dias ANTES da data dele, então conta se termina depois do início.
export function semanasNoPeriodo(semanas, periodo) {
  if (!periodo) return [];
  const fimLim = periodo.fim ? somarDiasIso(periodo.fim, 7) : null;
  return semanas.filter((s) => s.data > periodo.inicio && (!fimLim || s.data <= fimLim));
}

// Andamento do período (v48, `ads_periodos.parcial`): números ACUMULADOS
// desde o início, até `ate`, informados no meio do período (à mão ou pelo CSV
// do Shopee Ads). Cada envio substitui o anterior (os anteriores ficam em
// `parcial.historico`, pra constância). Só vale enquanto nenhuma semana
// registrada cobrir essas datas — a semana registrada prevalece. Desde o
// plano de 14/10/2026 o andamento ENTRA nas decisões (depois do aprendizado).
export function andamentoValido(periodo, semanas) {
  const par = periodo?.parcial;
  if (!par || !par.ate) return null;
  const cobertoAte = semanasNoPeriodo(semanas || [], periodo).reduce((m, s) => {
    const fim = somarDiasIso(String(s.data).slice(0, 10), -1);
    return fim > m ? fim : m;
  }, "");
  if (cobertoAte && cobertoAte >= par.ate) return null;
  const gasto = num(par.gasto);
  const vendas = num(par.vendas);
  return { ate: par.ate, em: par.em || null, gasto, cliques: num(par.cliques), vendas, custoPorVenda: vendas > 0 ? gasto / vendas : null };
}

// Constância (plano 14/10/2026): vendas via Ads por dia nos últimos ~3 dias ×
// os ~3 dias anteriores, pelos envios do andamento (parcial + parcial.historico).
// Nunca reage a um dia isolado: precisa de 3 envios com ≥ 3 dias entre eles.
// → { agora, antes (vendas/dia), variacao (−0,4 = caiu 40%), ate } ou null.
export function constanciaAds(periodo, regras = REGRAS_ADS) {
  const par = periodo?.parcial;
  if (!par?.ate) return null;
  const passo = num(regras.constanciaDias) || 3;
  const pontos = new Map();
  for (const h of [...(Array.isArray(par.historico) ? par.historico : []), par]) if (h?.ate) pontos.set(h.ate, num(h.vendas));
  const lista = [...pontos.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  const s0 = lista[lista.length - 1];
  const s1 = [...lista].reverse().find((x) => diasEntre(x[0], s0[0]) >= passo);
  const s2 = s1 ? [...lista].reverse().find((x) => diasEntre(x[0], s1[0]) >= passo) : null;
  if (!s1 || !s2) return null;
  const agora = (s0[1] - s1[1]) / diasEntre(s1[0], s0[0]);
  const antes = (s1[1] - s2[1]) / diasEntre(s2[0], s1[0]);
  if (!(antes > 0)) return null;
  return { agora, antes, variacao: agora / antes - 1, ate: s0[0] };
}

// Série do andamento (envios do CSV) a partir de `desde` (inclusive), com a
// origem zero na véspera do início do período quando `desde` é o início.
function serieAds(periodo, desde) {
  const par = periodo?.parcial;
  const pts = [...(Array.isArray(par?.historico) ? par.historico : []), ...(par?.ate ? [par] : [])]
    .filter((h) => h?.ate)
    .map((h) => ({ ate: String(h.ate).slice(0, 10), g: num(h.gasto), cl: num(h.cliques), v: num(h.vendas) }))
    .sort((a, b) => a.ate.localeCompare(b.ate));
  const origem = { ate: somarDiasIso(periodo.inicio, -1), g: 0, cl: 0, v: 0 };
  const lista = [origem, ...pts].filter((p, i, arr) => i === arr.findIndex((q) => q.ate === p.ate));
  const corte = somarDiasIso(desde, -1);
  return lista.filter((p) => p.ate >= corte);
}

// Quanto do orçamento a Shopee gastou (22/10/2026, combinado com o Gustavo:
// "pela média dos 7 dias nunca bate — os primeiros dias gastam pouco").
// 1) Só dias INTEIROS: do envio do dia do ajuste (ou do início) até o último
//    envio de ANTES de hoje — o dia do ajuste (mudado à noite) e o hoje pela
//    metade ficam de fora. 2) Últimos ~2 dias entre dois envios do CSV.
// Vale o MAIOR dos dois. Sem envios suficientes → null (usa a conta antiga).
export function usoDoOrcamento(periodo, { desde, orcamento, hoje }) {
  if (!(num(orcamento) > 0)) return null;
  let pts = serieAds(periodo, desde).filter((p) => p.ate >= somarDiasIso(desde, -1));
  // Troca de base (22/10/2026): o acumulado guardado passou de "desde o início
  // do período" pra "soma das janelas enviadas" — um envio com gasto MENOR que
  // o anterior marca uma base nova: a conta recomeça nele.
  let rebase = null;
  for (let i = 1; i < pts.length; i++)
    if (pts[i].g < pts[i - 1].g - 0.01) {
      rebase = pts[i].ate;
      pts = pts.slice(i);
      i = 0;
    }
  const pontos = pts.map((p) => ({ ate: p.ate, gasto: p.g }));
  const falha = (motivo) => ({ uso: null, motivo, pontos, rebase });
  if (pts.length < 2) return falha("poucos envios do CSV depois do ajuste");
  const taxa = (a, b) => {
    const d = diasEntre(a.ate, b.ate);
    return d > 0 ? Math.max(0, b.g - a.g) / (num(orcamento) * d) : null;
  };
  const inteiros = pts.filter((p) => p.ate < hoje);
  const ini = pts.find((p) => p.ate >= desde) || pts[0];
  const fim = inteiros[inteiros.length - 1];
  const media = fim && fim.ate > ini.ate ? taxa(ini, fim) : null;
  const diasMedia = media != null ? diasEntre(ini.ate, fim.ate) : 0;
  // Últimos dias também só com dias inteiros (o envio de hoje está pela metade).
  const base = inteiros.length >= 2 ? inteiros : pts;
  const ult = base[base.length - 1];
  const ant = [...base].reverse().find((p) => diasEntre(p.ate, ult.ate) >= 2 && p.ate >= ini.ate) || [...base].reverse().find((p) => diasEntre(p.ate, ult.ate) >= 1 && p.ate >= ini.ate);
  const ultimos = ant ? taxa(ant, ult) : null;
  if (media == null && ultimos == null) return falha("envios do CSV no mesmo dia — falta um envio de outro dia");
  const uso = Math.max(media ?? 0, ultimos ?? 0);
  return { uso, media, diasMedia, ultimos, ultimosDe: ant?.ate || null, ultimosAte: ult.ate, pelosUltimos: ultimos != null && ultimos > (media ?? 0), pontos, rebase };
}

// Queda com o Ads ligado (17/10/2026, combinado com o Gustavo): olha os
// ÚLTIMOS ~3 dias (pelos envios do CSV) contra o ritmo dos 14 dias antes.
// Anúncio novo/que vende pouco: parou de vender ou caiu no prejuízo na
// janela = resolver já. Anúncio que já vende bem (≥ 10 vendas via Ads na base
// ou ≥ 1/dia): queda ≥ 40% = sinal pra avaliar no dia 3; se seguir abaixo do
// equilíbrio por 7 dias = agir; parou de vez (gastou ≥ 3 vendas pelo custo por
// venda dele sem vender) = resolver no dia 3. Só conta depois do último
// ajuste/volta (`desde`). → null ou { tipo, … }.
export function quedaAds(periodo, { desde, preco, empate, orcamento, regras = REGRAS_ADS }) {
  const serie = serieAds(periodo, desde);
  if (serie.length < 2) return null;
  const s0 = serie[serie.length - 1];
  const s1 = [...serie].reverse().find((p) => diasEntre(p.ate, s0.ate) >= 3);
  if (!s1) return null;
  const d3 = diasEntre(s1.ate, s0.ate);
  const r3 = { dias: d3, g: s0.g - s1.g, cl: s0.cl - s1.cl, v: s0.v - s1.v, de: somarDiasIso(s1.ate, 1), ate: s0.ate };
  if (!(r3.g > 0)) return null;
  r3.roas = (r3.v * preco) / r3.g;
  const iniBase = somarDiasIso(s1.ate, -num(regras.quedaBaseDias || 14));
  const s2 = serie.find((p) => p.ate >= iniBase && diasEntre(p.ate, s1.ate) >= 3) || null;
  const base = s2 ? { dias: diasEntre(s2.ate, s1.ate), g: s1.g - s2.g, v: s1.v - s2.v } : null;
  const ritmoB = base && base.dias > 0 ? base.v / base.dias : 0;
  const estabelecido = !!base && (base.v >= num(regras.estabelecidoVendas || 10) || ritmoB >= num(regras.estabelecidoRitmo || 1));
  const minimoGasto = Math.max(num(regras.prejuizoGastoMin || 15), (orcamento || 0) * 1.5);
  if (!estabelecido) {
    if (r3.v === 0 && r3.g >= minimoGasto && s1.v > 0) return { tipo: "parou", estabelecido: false, r3, base };
    if (r3.g >= minimoGasto && empate && r3.roas < empate * num(regras.prejuizoRetorno || 0.5)) return { tipo: "prejuizo", estabelecido: false, r3, base };
    return null;
  }
  const cpv = base.v > 0 ? base.g / base.v : null;
  if (r3.v === 0 && cpv && r3.g >= cpv * num(regras.paradaVendas || 3)) return { tipo: "parou", estabelecido: true, r3, base, cpv, esperadas: r3.g / cpv };
  const ritmo3 = r3.v / d3;
  const queda = ritmoB > 0 ? 1 - ritmo3 / ritmoB : 0;
  const caiu = queda >= num(regras.quedaPct || 0.4) || (empate && r3.roas < empate);
  if (!caiu) return null;
  // Já dura 7 dias? Janela dos últimos ~7 dias abaixo do equilíbrio.
  const s7 = [...serie].reverse().find((p) => diasEntre(p.ate, s0.ate) >= num(regras.quedaAcaoDias || 7));
  const r7 = s7 && s0.g - s7.g > 0 ? { dias: diasEntre(s7.ate, s0.ate), g: s0.g - s7.g, v: s0.v - s7.v, roas: ((s0.v - s7.v) * preco) / (s0.g - s7.g) } : null;
  if (r7 && empate && r7.roas < empate) return { tipo: "queda-7", estabelecido: true, r3, r7, base, ritmo3, ritmoB, queda };
  return { tipo: "queda-3", estabelecido: true, r3, base, ritmo3, ritmoB, queda, decideEm: somarDiasIso(s1.ate, num(regras.quedaAcaoDias || 7) + 1) };
}

// Resumo de um período (pra histórico e resultado).
// Números do período: o maior entre as semanas e o andamento (CSV) — o que
// estiver mais completo. Conta ÚNICA (avaliarAds, Painel do anúncio).
// Números do período ao vivo (23/10/2026, Gustavo: "subi o arquivo hoje, tem
// que refletir já"): o andamento do CSV (acumulado até o último envio) vale
// sempre que tiver gasto ≥ ao das semanas fechadas — mesmo quando uma semana já
// cobre essas datas (a semana interpola as vendas entre os envios e podia ficar
// com 0,4 venda ou 0). Vendas e cliques = o maior dos dois. Vale pra período
// ligado e encerrado (histórico, "último período não se pagou").
export function numerosDoPeriodo(ativo, ss, preco, empate, regras = REGRAS_ADS) {
  const r = resumoPeriodo(ativo, ss, preco, empate, regras);
  const par = ativo?.parcial;
  const aN = andamentoValido(ativo, ss) || (par?.ate ? { ate: par.ate, gasto: num(par.gasto), cliques: num(par.cliques), vendas: num(par.vendas) } : null);
  if (!aN || !(aN.gasto > 0 || aN.vendas > 0) || aN.gasto < r.gasto - 0.005) return r;
  const gasto = Math.max(aN.gasto, r.gasto);
  const vendas = Math.max(aN.vendas, Math.round(r.vendas));
  const roas = gasto > 0 ? (vendas * preco) / gasto : null;
  let resultado = r.resultado;
  const cliques = Math.max(r.cliques, aN.cliques);
  if (gasto > 0) {
    if (vendas === 0 && cliques >= regras.cliquesSemVenda) resultado = { chave: "revisar", texto: "cliques sem venda — revisar o anúncio" };
    else if (empate && roas >= empate) resultado = { chave: "valeu", texto: `pagou o Ads · ${textoRetorno(retornoAds(roas, empate))}` };
    else if (empate && roas >= empate * 0.7) resultado = { chave: "aceitavel", texto: "perto do equilíbrio" };
    else resultado = { chave: "caro", texto: "não se pagou" };
  }
  return { ...r, gasto, vendas, cliques, receita: vendas * preco, roas, retorno: retornoAds(roas, empate), custoPorVenda: vendas > 0 ? gasto / vendas : null, resultado, fonte: "andamento", ate: aN.ate };
}

export function resumoPeriodo(periodo, semanas, preco, empate, regras = REGRAS_ADS) {
  const ss = semanasNoPeriodo(semanas, periodo);
  const gasto = ss.reduce((t, s) => t + num(s.ads_gasto), 0);
  const vendas = ss.reduce((t, s) => t + num(s.ads_vendas), 0);
  const cliques = ss.reduce((t, s) => t + num(s.ads_cliques), 0);
  const receita = ss.reduce((t, s) => t + num(s.ads_vendas) * (num(s.preco) || preco), 0);
  const roas = gasto > 0 ? receita / gasto : null;
  let resultado = null;
  if (gasto > 0) {
    if (vendas === 0 && cliques >= regras.cliquesSemVenda) resultado = { chave: "revisar", texto: "cliques sem venda — revisar o anúncio" };
    else if (empate && roas >= empate) resultado = { chave: "valeu", texto: `pagou o Ads · ${textoRetorno(retornoAds(roas, empate))}` };
    else if (empate && roas >= empate * 0.7) resultado = { chave: "aceitavel", texto: "perto do equilíbrio" };
    else resultado = { chave: "caro", texto: "não se pagou" };
  }
  return { semanas: ss.length, gasto, vendas, cliques, receita, roas, retorno: retornoAds(roas, empate), custoPorVenda: vendas > 0 ? gasto / vendas : null, resultado };
}

// Menor preço (passos de R$0,50, até 3× o atual) em que o Ads passa a ser
// viável (equilíbrio ≤ roasInviavel).
function precoViavel(preco, lucroEm, regras) {
  if (!lucroEm) return null;
  for (let p = Math.ceil(preco * 2) / 2; p <= preco * 3; p += 0.5) {
    const l = lucroEm(p);
    if (l > 0 && p / l <= regras.roasInviavel) return { preco: p, empate: p / l };
  }
  return null;
}

// Medida da decisão (ritmo ao vivo, plano 14/10/2026): o mais novo entre
// (a) o ANDAMENTO (acumulado desde o início, menos as semanas que terminaram
// antes do último ajuste) e (b) a última semana registrada depois do
// aprendizado/ajuste. → { fonte, ate, dias, gasto, vendas, cliques, roas } ou null.
// Último envio em que a soma do CSV mudou de base (gasto acumulado MENOR que o
// do envio anterior — 21/10/2026 o andamento passou a ser a soma das janelas
// enviadas). Antes dele, os acumulados não se comparam com os de depois.
export function rebaseDoAndamento(periodo) {
  const par = periodo?.parcial;
  const pts = [...(Array.isArray(par?.historico) ? par.historico : []), ...(par?.ate ? [par] : [])]
    .filter((h) => h?.ate)
    .map((h) => ({ ate: String(h.ate).slice(0, 10), gasto: num(h.gasto), vendas: num(h.vendas), cliques: num(h.cliques) }))
    .sort((a, b) => a.ate.localeCompare(b.ate));
  let r = null;
  for (let i = 1; i < pts.length; i++) if (pts[i].gasto < pts[i - 1].gasto - 0.01) r = pts[i];
  return r;
}

function medidaDaDecisao(ativo, ss, refDecisao, gapDias, preco) {
  const noPer = semanasNoPeriodo(ss, ativo);
  const a = andamentoValido(ativo, ss);
  // Base do CSV mudou depois do ajuste: o acumulado de agora já é recente
  // (soma das janelas) — mede por ele inteiro, sem descontar a base antiga.
  const rb = a ? rebaseDoAndamento(ativo) : null;
  if (a && rb && rb.ate > refDecisao && a.gasto > 0 && a.ate >= somarDiasIso(refDecisao, gapDias - 1))
    return { fonte: "andamento", ate: a.ate, dias: Math.max(3, diasEntre(refDecisao, a.ate)), gasto: a.gasto, vendas: a.vendas, cliques: a.cliques, roas: (a.vendas * preco) / a.gasto, rebase: rb.ate };
  if (a) {
    const antes = noPer.filter((s) => s.data <= refDecisao);
    // Desconta o que veio antes do ajuste/volta: pelas semanas registradas ou
    // pelos envios do andamento (o que for maior).
    const base = refDecisao > ativo.inicio ? acumuladoAntesDe(ativo, refDecisao) : { gasto: 0, cliques: 0, vendas: 0 };
    const soma = (k, b) => Math.max(antes.reduce((t, s) => t + num(s[k]), 0), b);
    const ini = base.gasto > 0 ? refDecisao : antes.length ? antes.reduce((m, s) => (s.data > m ? s.data : m), refDecisao) : ativo.inicio;
    const dias = diasEntre(ini, a.ate) + 1;
    const gasto = Math.max(0, a.gasto - soma("ads_gasto", base.gasto));
    const vendas = Math.max(0, a.vendas - soma("ads_vendas", base.vendas));
    const cliques = Math.max(0, Math.round(a.cliques - soma("ads_cliques", base.cliques)));
    if (dias >= 3 && gasto > 0 && a.ate >= somarDiasIso(refDecisao, gapDias - 1))
      return { fonte: "andamento", ate: a.ate, dias, gasto, vendas, cliques, roas: (vendas * preco) / gasto };
  }
  const depois = noPer.filter((s) => s.data > somarDiasIso(refDecisao, gapDias - 1) && num(s.ads_gasto) > 0);
  const ult = depois[depois.length - 1];
  if (!ult) return null;
  return { fonte: "semana", ate: somarDiasIso(String(ult.data).slice(0, 10), -1), dias: 7, gasto: num(ult.ads_gasto), vendas: num(ult.ads_vendas), cliques: num(ult.ads_cliques), roas: roasDe(ult, preco), semana: ult, depois };
}

// Redução POR NÍVEIS (21/10/2026, Gustavo: "reduz 1 nível, não vários de uma
// vez"): volta pro orçamento de antes do último aumento (histórico de ajustes
// do período); sem histórico, −20%. Nunca abaixo do mínimo da Shopee.
/**
 * Orçamento e meta que valiam ANTES da mudança do dia `data` (e os que entraram
 * nela), pelo histórico de ajustes do período (pausa/volta/revisei não contam).
 * null = a mudança foi ligar o período (não há "antes") ou não mudou orçamento/meta.
 */
export function estadoAntesDe(periodo, data) {
  const d = String(data || "").slice(0, 10);
  if (!periodo || !d || String(periodo.inicio || "").slice(0, 10) >= d) return null;
  let orc = periodo.orcamento_diario != null ? num(periodo.orcamento_diario) : null;
  let meta = periodo.meta_roas ?? null;
  let antes = null;
  for (const a of Array.isArray(periodo.ajustes) ? periodo.ajustes : []) {
    if (!a || a.tipo === "pausa" || a.tipo === "volta" || a.tipo === "revisei") continue;
    const ad = String(a.data || "").slice(0, 10);
    if (ad > d) break;
    if (ad === d && !antes) antes = { orcamento: orc, meta };
    if (a.orcamento != null) orc = num(a.orcamento);
    if (a.meta != null && a.meta !== "") meta = a.meta;
  }
  return antes ? { data: d, antes, depois: { orcamento: orc, meta } } : null;
}

export function degrauAnterior(periodo, orcamento, regras = REGRAS_ADS) {
  const min = num(regras.minDiario) || 10;
  const hist = [num(periodo?.orcamento_diario), ...(Array.isArray(periodo?.ajustes) ? periodo.ajustes : []).filter((a) => !a.tipo && a.orcamento != null).map((a) => num(a.orcamento))].filter((v) => v > 0);
  let anterior = null;
  for (let k = hist.length - 1; k >= 0; k--)
    if (hist[k] < orcamento - 0.004) {
      anterior = hist[k];
      break;
    }
  return Math.max(min, anterior ?? Math.floor(orcamento * 0.8));
}

// A avaliação. `semanas` = registros semanais do item (tipo semana, em ordem
// de data, qualquer formato com vendas/ads_*/data/periodo_inicio).
// `anuncio` = aviso de Revisar anúncio da Rampa (funil/teste), se houver.
// `capacidadeDia` = quanto a farm produz por dia deste item (null = sem dado).
export function avaliarAds({ tetoAuto = null, efeito = null, preco, lucro, lucroEm = null, semanas = [], periodos = [], anuncio = null, hoje, regras = REGRAS_ADS, tetoLoja = null, sazonal = null, capacidadeDia = null, classe = null, margemMin = null }) {
  const ss = (semanas || []).map(porSemana).sort((a, b) => String(a.data).localeCompare(String(b.data)));
  const empate = roasEmpate(preco, lucro);
  // Régua ÚNICA = o ROAS de equilíbrio, pra todos os produtos (21/10/2026,
  // opção C do Gustavo — antes, na temporada, exigia 2× o equilíbrio). As
  // fases do sazonal (Aquecer/Ajustar/Alavancar/Corte) continuam.
  const naTemporada = !!sazonal && ["aquecer", "ajustar", "alavancar"].includes(sazonal.fase);
  const minimo = empate || null;
  const alavancar = sazonal?.fase === "alavancar";
  const rAum = alavancar ? { ...regras, aumento: num(regras.alavancarAumento) || regras.aumento } : regras;
  const ativo = periodoAtivo(periodos, hoje);
  const ultimoFechado = (periodos || []).find((p) => !periodoLigado(p, hoje) && p.fim) || null;
  const reguas = reguasRoas(preco, lucro, margemMin);
  const base = { empate, minimo, sazonal, ativo, ultimoFechado, preco, lucro, reguas, classe };
  const sit = (chave, estado, titulo, texto, extra = {}) => ({ ...base, chave, estado, titulo, texto, ...extra });
  const sugerida = metaSugerida(minimo, regras);

  if (ativo) {
    const { orcamento, meta, ultimoAjuste } = valoresAtuais(ativo);
    const dias = diasEntre(ativo.inicio, hoje);
    const r = resumoPeriodo(ativo, ss, preco, empate, regras);
    const rN = numerosDoPeriodo(ativo, ss, preco, empate, regras);
    const numeros = { orcamento, meta, dias, ...rN };
    // Meta alta pra começar (> 2× o equilíbrio) num período sem ajuste: avisa
    // junto de qualquer situação, com o botão "Registrar ajuste: meta X".
    const nAjustes = Array.isArray(ativo.ajustes) ? ativo.ajustes.length : 0;
    const avisoMeta = ativo.tipo !== "teste" && ativo.tipo !== "auto" && !nAjustes && metaAltaDemais(meta, minimo, regras) ? { meta, sugerida } : null;
    // Decisão no 7º dia (22/10/2026, Gustavo: "o 7º dia quase não muda a média
    // — quero saber cedo e mudar às 22h"): no ÚLTIMO dia da espera de 7 dias a
    // recomendação já aparece, com "mude hoje entre 22h e meia-noite".
    let noiteDecisao = false;
    // ROAS ajustado (01/11/2026): aumentar o orçamento só com as vendas CONFIRMADAS
    // pelos pedidos pagos (provisório = tem pedido ainda sem pagamento; insuficiente =
    // faltam os pedidos dessas datas). Frear continua valendo (o ajustado é o máximo).
    const ajuste = ativo.parcial?.ajuste || null;
    const sitA = (chave, estado, titulo, texto, extra = {}) =>
      chave === "aumentar" && ajuste && ajuste.estado !== "confirmado"
        ? sit("aguardar-pedidos", "info", ajuste.estado === "provisorio" ? "Dá pra aumentar — espere os pedidos pagarem" : "Dá pra aumentar — importe os pedidos antes", ajuste.estado === "provisorio" ? `Pelo CSV dá pra subir o orçamento, mas ${ajuste.pendentes} pedido${ajuste.pendentes === 1 ? "" : "s"} deste anúncio ainda não ${ajuste.pendentes === 1 ? "foi pago" : "foram pagos"}. Confira de novo quando o próximo arquivo de pedidos confirmar o pagamento.` : "Os pedidos importados ainda não cobrem as datas do CSV do Ads — sem eles o app não sabe quantas vendas foram pagas de verdade (a Shopee conta não pagos e outros produtos). Importe os pedidos em Atualizar dados.", { avisoMeta, ...extra })
        : noiteDecisao && ACOES_NOITE.has(chave)
        ? sit(chave, estado, `Hoje à noite: ${titulo}`, `${texto} Último dia da semana: os 6 dias já mostram o resultado — mude na Shopee hoje entre 22h e meia-noite (o orçamento zera à 0h).`, { avisoMeta, noite: true, ...extra })
        : sit(chave, estado, titulo, texto, { avisoMeta, ...extra });
    // Teste de lançamento: orçamento fechado, regras e resultado na Rampa.
    if (ativo.tipo === "teste") {
      const total = ativo.fim ? diasEntre(ativo.inicio, ativo.fim) + 1 : regras.aprendizadoDias;
      return sit("teste", "decisao", `Teste de lançamento · dia ${Math.min(dias + 1, total)} de ${total}`, `Orçamento fechado${ativo.fim ? ` até ${dm(ativo.fim)}` : ""}: a régua do ROAS não vale durante o teste. Acompanhe e conclua na Rampa; o resultado entra no histórico daqui.`, { numeros });
    }
    if (sazonal && (sazonal.fase === "corte" || sazonal.fase === "depois") && pausasDoPeriodo(ativo, hoje).pausado)
      return sitA("pausado-temporada", "info", `Pausado — ${sazonal.nome} acabou: encerre o período`, `O Ads está pausado desde ${dm(pausasDoPeriodo(ativo, hoje).pausado.desde)}. A temporada acabou: marque "Pausei — encerrar período" pra fechar as contas. Na próxima temporada, abra um período novo.`, { numeros, pausado: pausasDoPeriodo(ativo, hoje).pausado });
    if (sazonal && (sazonal.fase === "corte" || sazonal.fase === "depois"))
      return sitA("pausar-corte", "atencao", sazonal.fase === "corte" ? "Corte: pausar o Ads" : "Depois da data: desligar o Ads", sazonal.fase === "corte" ? `A partir de ${dm(sazonal.inicio)} a entrega não chega mais a tempo de ${sazonal.nome}: pause o Ads (Encerrar período).` : `${sazonal.nome} já passou: desligue o Ads até a próxima temporada.`, { numeros });
    // ---- Método do Luan (16/10/2026): pausa, dia 3 sem venda, lance automático ----
    const { automatico } = valoresAtuais(ativo);
    const pz = pausasDoPeriodo(ativo, hoje);
    if (pz.pausado) {
      const dp = diasEntre(pz.pausado.desde, hoje);
      // Ciclo do Ads (29/11/2026): pausa programada do fim do mês — sem aviso até religar.
      if (pz.pausado.ciclo)
        return sitA("pausado-ciclo", "info", `Pausado pelo ciclo do Ads desde ${dm(pz.pausado.desde)}`, "Pausa do fim do mês: os dias pausados não contam nas contas e nenhum aviso aparece. No dia de religar, o app avisa e mostra a lista.", { numeros, pausado: pz.pausado });
      if (dp >= num(regras.pausaLongaDias || 21))
        return sitA("pausa-longa", "atencao", `Pausado há ${dp} dias — a Shopee começa a perder o aprendizado`, `Pausado desde ${dm(pz.pausado.desde)}. Despause (e marque "Despausei") ou, se não vai voltar, encerre o período.`, { numeros, pausado: pz.pausado });
      return dp >= num(regras.pausaLembrarDias || 3)
        ? sitA("despausar", "atencao", "Já revisou? Despause o Ads", `Pausado pra revisar desde ${dm(pz.pausado.desde)} (${dp} dias). Se já arrumou o anúncio, despause na Shopee e marque "Despausei" — a conferência recomeça 3 dias depois da volta.`, { numeros, pausado: pz.pausado })
        : sitA("pausado", "decisao", `Pausado pra revisar desde ${dm(pz.pausado.desde)}`, 'O período continua com as métricas. Depois de arrumar o anúncio, despause na Shopee e marque "Despausei".', { numeros, pausado: pz.pausado });
    }
    const a00 = andamentoValido(ativo, ss);
    // Dias RODANDO (sem as pausas) e números desde a última volta/revisão.
    const rev = ultimaRevisao(ativo);
    // 1º dia fraco (29/10/2026, Árvore de Natal: o Ads quase não divulgou no
    // 1º dia e ele contou como um dos 3): gastou < 30% do orçamento → a conta
    // dos 3 dias começa no dia seguinte.
    const fraco = !rev && primeiroDiaFraco(ativo, orcamento, regras);
    const refVolta = rev?.data || (fraco ? somarDiasIso(ativo.inicio, 1) : ativo.inicio);
    const diasRodando = diasEntre(ativo.inicio, hoje) - pz.diasPausados;
    const diasDesdeVolta = diasEntre(refVolta, hoje);
    // Alertas de 3 dias (sem venda / prejuízo forte) só na 1ª semana do
    // período ou da volta/revisão (21/10/2026). Depois disso vale a regra
    // semanal: sobe ou desce 1 degrau por semana, até pausar.
    const primeiraSemana = diasRodando < regras.aprendizadoDias || (!!rev && diasDesdeVolta < regras.aprendizadoDias);
    const vendasTot = Math.max(r.vendas, a00?.vendas || 0);
    const base = rev ? acumuladoAntesDe(ativo, rev.data) : { gasto: 0, cliques: 0, vendas: 0 };
    const desde = {
      gasto: Math.max(0, Math.max(r.gasto, a00?.gasto || 0) - base.gasto),
      cliques: Math.max(0, Math.round(Math.max(r.cliques, a00?.cliques || 0) - base.cliques)),
      vendas: Math.max(0, vendasTot - base.vendas),
    };
    const vendasDesdeVolta = desde.vendas;
    const dia3 = num(regras.diaConferencia || 3);
    const quandoRev = rev ? ` desde ${rev.tipo === "volta" ? "que voltou" : "a revisão"} (${dm(rev.data)})` : "";
    // Tem número cobrindo os 3 dias? (andamento até ≥ ref + 2, ou semana registrada depois)
    const temDado = (a00 && a00.ate >= somarDiasIso(refVolta, dia3 - 1)) || semanasNoPeriodo(ss, ativo).some((x) => x.data > somarDiasIso(refVolta, dia3 - 1));
    // 3º dia ainda em aberto (29/10/2026): o dia só fecha à meia-noite — sem
    // venda, avisa pra conferir à noite; a ordem de pausar só vem com o dia fechado.
    if (primeiraSemana && diasDesdeVolta === dia3 - 1 && vendasDesdeVolta === 0 && desde.gasto > 0)
      return sitA("dia3-noite", "atencao", `Dia ${dia3}${quandoRev}: confira hoje à noite`, `Ainda sem venda via Ads${fraco ? ` (o 1º dia, ${dm(ativo.inicio)}, quase não divulgou e não conta)` : ""}. O dia só fecha à meia-noite: se até umas 22h não vender, pause e revise ${anuncio?.porOnde || "a capa, o título, o preço e a descrição"}. Amanhã, com o CSV de hoje, o app confirma.`, { numeros });
    if (primeiraSemana && diasDesdeVolta >= dia3 && vendasDesdeVolta === 0) {
      if (temDado)
        return sitA("sem-venda-dia3", "resolver", `${diasDesdeVolta} dias pagando Ads sem venda${quandoRev} — pare e arrume o anúncio`, `O Ads só traz gente até o anúncio; se em ${diasDesdeVolta} dias ninguém comprou, mais dinheiro não resolve. Pause e revise ${anuncio?.porOnde || "a capa, o título, o preço e a descrição"} antes de gastar mais.`, { numeros, semVenda: { dias: diasDesdeVolta, gasto: desde.gasto, cliques: desde.cliques, podeEsperar: true, desdeRevisao: !!rev } });
      if (diasRodando < regras.aprendizadoDias || rev)
        return sitA("conferir-dia3", "atencao", `${rev ? `${diasDesdeVolta} dias${quandoRev}` : `Dia ${diasRodando + 1}`}: atualize o andamento`, `Pra saber se o Ads já vendeu: envie o CSV do Shopee Ads (Atualizar dados) ou o número à mão em "Atualizar andamento". Sem venda em 3 dias = parar e arrumar o anúncio.`, { numeros });
    }
    // Ads no PREJUÍZO (16/10/2026, Gustavo: "anúncio no prejuízo precisa
    // aparecer — a decisão é imediata"): a partir do 3º dia (desde o início ou
    // a última volta), gastou de verdade e o ROAS não chega à METADE do
    // equilíbrio → resolver JÁ, sem esperar os 7 dias de aprendizado nem os 3
    // depois do ajuste. Mesmas saídas do dia 3 sem venda.
    {
      const gastoTot = desde.gasto;
      const vendasDes = desde.vendas;
      const roasTot = gastoTot > 0 ? (vendasDes * preco) / gastoTot : null;
      const retTot = retornoAds(roasTot, empate);
      const gastoMin = Math.max(num(regras.prejuizoGastoMin || 15), (orcamento || 0) * 1.5);
      // Com venda nos 7 dias de aprendizado do início (19/10/2026, Gustavo:
      // "vendeu, espera os 7 dias pra fechar o ROAS"): não pede pra parar —
      // decide no 7º dia. Sem venda, o aviso do dia 3 já cobriu.
      const esperaAprendizado = !rev && vendasDes > 0 && diasRodando < regras.aprendizadoDias;
      if (primeiraSemana && !esperaAprendizado && diasDesdeVolta >= dia3 && gastoTot >= gastoMin && empate && retTot != null && retTot < num(regras.prejuizoRetorno || 0.5))
        return sitA(
          "ads-prejuizo",
          "resolver",
          `Ads no prejuízo — ${moeda(gastoTot)} gastos, ${vendasDes} venda${vendasDes === 1 ? "" : "s"} via Ads${quandoRev}`,
          `ROAS ${um(roasTot)} contra um equilíbrio de ${um(empate)}: cada R$ 1 de Ads voltou ${moeda(roasTot)} em vendas — o Ads está tirando lucro. Pause e revise ${anuncio?.porOnde || "a capa, o título, o preço e a descrição"} antes de gastar mais (não precisa esperar os 7 dias).`,
          { numeros, semVenda: { dias: diasDesdeVolta, gasto: gastoTot, cliques: desde.cliques, podeEsperar: true, prejuizo: true, desdeRevisao: !!rev } }
        );
    }
    // Lance automático: aprende 7 dias (dias rodando), depois vira meta de ROAS.
    if (automatico) {
      if (diasRodando === regras.aprendizadoDias - 1) noiteDecisao = true;
      else if (diasRodando < regras.aprendizadoDias)
        return sitA("auto-aprendendo", "decisao", `Lance automático · dia ${diasRodando + 1} de ${regras.aprendizadoDias}`, `Produto novo no automático: não mexa até o 7º dia. ${vendasTot > 0 ? `Já vendeu ${vendasTot} via Ads ✓.` : "O app confere no dia 3 se vendeu."}`, { numeros, decideEm: somarDiasIso(ativo.inicio, regras.aprendizadoDias + pz.diasPausados) });
      const gastoA = Math.max(r.gasto, a00?.gasto || 0);
      if (!(gastoA > 0)) return sitA("aguardando", "info", "Aguardando números do automático", 'Use "Atualizar andamento" (CSV do Shopee Ads) pra o app dizer a meta de ROAS.', { numeros });
      const roasA = (vendasTot * preco) / gastoA;
      // A meta nova = o ROAS que a SHOPEE mostra (conta não pagos — é o número que o
      // robô dela persegue); se paga ou não = pelo ajustado (só pagos).
      const vShopee = Math.max(num(ativo.parcialShopee?.vendas), vendasTot);
      const roasS = (vShopee * preco) / gastoA;
      if (minimo && roasA >= minimo) {
        // Meta = o ROAS REAL (só pagos) — 15/12/2026, Gustavo: o da Shopee conta
        // não pagos/cancelados e sai mais alto; meta acima do que bate trava a
        // entrega (Kit Presépio). Sem +20% de antecipação: sobe depois, com prova.
        const novaMeta = Math.max(Math.floor(Math.min(roasS, roasA) * 10) / 10, Math.ceil(minimo * 10) / 10);
        return sitA("virar-meta", "oportunidade", `Hoje é o 7º dia: trocar pra meta de ROAS ${um(novaMeta)}`, `Fim dos ${regras.aprendizadoDias} dias no automático: ROAS real (só pedidos pagos) ${um(roasA)}${Math.abs(roasS - roasA) >= 0.05 ? ` — a Shopee mostra ${um(roasS)}, porque conta também não pagos` : ""} — ${textoRetorno(retornoAds(roasA, empate))}. Na Shopee: editar a campanha → GMV Max – Meta de ROAS → ${um(novaMeta)} (o que bate de verdade, sem subir: meta acima disso trava a entrega), mantendo o orçamento. Se em 7 dias bater a meta e gastar o orçamento, o app manda subir 20%. Ou encerre, se preferir seguir no orgânico.`, { numeros, novaMeta, roasAuto: roasA, roasShopee: roasS, seteDias: true });
      }
      return sitA("abaixo-minimo", "atencao", "Hoje é o 7º dia: não se pagou — pause e revise", `No automático o ROAS ficou ${um(roasA)} (só pagos), abaixo do mínimo ${um(minimo)}: o Ads deu prejuízo. Pelo método do Luan, não continue investindo — pause e revise o anúncio, o preço e a oferta antes de ligar de novo.`, { numeros, roasAuto: roasA, roasShopee: roasS, seteDias: true });
    }
    // Ritmo: 7 dias de aprendizado no começo do período; depois de cada ajuste
    // (ou volta/revisão), decide de novo em 7 dias (decisaoDias, 21/10/2026 —
    // antes 3). Alavancar (sazonal) continua decidindo a cada 3 dias.
    const mudPreco = ativo.mudancaPreco && ativo.mudancaPreco <= hoje ? ativo.mudancaPreco : null;
    const refAj = [ultimoAjuste, rev?.data, mudPreco].filter((d) => d && d > ativo.inicio).sort().pop();
    const refDecisao = refAj || ativo.inicio;
    const peloPreco = !!mudPreco && refAj === mudPreco;
    const depoisDeAjuste = refDecisao !== ativo.inicio;
    const gapDias = depoisDeAjuste ? (alavancar ? num(regras.alavancarAprendizado) || 3 : num(regras.decisaoDias) || 3) : regras.aprendizadoDias;
    const diasDesde = diasEntre(refDecisao, hoje);
    const a0 = andamentoValido(ativo, ss);
    // Cliques sem venda: depois de uma volta/revisão, só os cliques novos e só
    // a partir do 3º dia.
    if (desde.vendas === 0 && desde.cliques >= regras.cliquesSemVenda && (diasDesdeVolta >= dia3 || (!rev && !primeiraSemana)))
      return sitA("pausar-revisar", "resolver", "Pausar e revisar o anúncio", `${desde.cliques} cliques pagos${quandoRev} e nenhuma venda: o Ads está trazendo gente, mas a página não convence. Pause e revise ${anuncio?.porOnde || "foto, descrição, medidas e preço"} antes de gastar mais.`, { numeros });
    // A meta travou a entrega (15/12/2026, Kit Presépio: saiu do automático pra
    // meta 6,7 e a Shopee passou a gastar ~R$ 2 de R$ 15/dia). Subiu a meta (ou
    // saiu do automático) e, em 3 dias INTEIROS depois da mudança, a Shopee
    // gastou menos de 30% do orçamento/dia (pelos envios do CSV) → não espera o
    // 7º dia: volta pela média REAL (só pagos) que o Ads batia antes da mudança,
    // nunca abaixo do mínimo nem acima da meta de antes.
    if (depoisDeAjuste && !peloPreco && refAj === ultimoAjuste && orcamento > 0) {
      const ea = estadoAntesDe(ativo, refAj);
      const metaAntes = ea?.antes?.meta != null && ea.antes.meta !== "" ? num(ea.antes.meta) : null;
      const metaDepois = ea?.depois?.meta != null && ea.depois.meta !== "" ? num(ea.depois.meta) : null;
      const subiuMeta = !!ea && metaDepois > 0 && (metaAntes == null || metaDepois > metaAntes + 0.05);
      const u = subiuMeta ? usoDoOrcamento(ativo, { desde: refAj, orcamento, hoje }) : null;
      const fimInt = u?.pontos ? [...u.pontos].reverse().find((x) => x.ate < hoje)?.ate : null;
      if (u && u.uso != null && u.uso < num(regras.travouUso ?? 0.3) && fimInt && diasEntre(refAj, fimInt) >= num(regras.travouDias ?? 3)) {
        const a1 = acumuladoAntesDe(ativo, refAj);
        const a0 = acumuladoAntesDe(ativo, somarDiasIso(refAj, -14));
        const g = a1.gasto - a0.gasto;
        const v = a1.vendas - a0.vendas;
        const roasReal = g > 0 && v > 0 ? (v * preco) / g : null;
        const piso = minimo ? Math.ceil(minimo * 10) / 10 : 0;
        let alvo = roasReal != null ? Math.floor(roasReal * 10) / 10 : metaAntes;
        if (metaAntes != null && alvo != null) alvo = Math.min(alvo, metaAntes);
        if (alvo != null) alvo = Math.max(alvo, piso);
        const deAuto = metaAntes == null;
        const porque = roasReal != null ? `a média real que o Ads batia nos 14 dias antes (só pedidos pagos) era ${um(roasReal)}` : deAuto ? "não há média de antes pra usar" : `a meta de antes era ${um(metaAntes)}`;
        const destino = alvo != null && alvo < metaDepois - 0.05 ? `Baixe a meta de ${um(metaDepois)} pra ${um(alvo)}` : deAuto ? "Volte pro lance automático" : `Volte a meta pra ${um(metaAntes)}`;
        return sitA(
          "meta-travou",
          "atencao",
          `A meta travou a entrega — ${destino.charAt(0).toLowerCase()}${destino.slice(1)}`,
          `Em ${dm(refAj)} a meta ${deAuto ? "saiu do automático pra" : `subiu de ${um(metaAntes)} pra`} ${um(metaDepois)} e, nos dias inteiros depois, a Shopee gastou só ${Math.round(u.uso * 100)}% do orçamento de ${moeda(orcamento)}/dia: com a meta alta ela não acha leilão que dê esse retorno e quase não mostra o anúncio. Não precisa esperar o 7º dia — ${porque}. ${destino}${alvo != null && alvo >= piso && piso ? ` (nunca abaixo do mínimo ${um(minimo)})` : ""}, mantenha o orçamento e mude entre 22h e meia-noite.`,
          { numeros, novaMeta: alvo != null && alvo < metaDepois - 0.05 ? alvo : null, voltarAuto: deAuto && !(alvo != null && alvo < metaDepois - 0.05), travou: { data: refAj, uso: u.uso, roasReal, metaAntes, metaDepois } }
        );
      }
    }
    // Espera de 7 dias: o último dia já decide (à noite). A de 3 dias do
    // Alavancar continua inteira.
    if (gapDias >= 7 && diasDesde === gapDias - 1) noiteDecisao = true;
    else if (diasDesde < gapDias)
      return sitA(
        "aprendendo",
        "decisao",
        depoisDeAjuste ? peloPreco ? `Preço mudou · dia ${diasDesde + 1} de ${gapDias}` : `Depois do ajuste · dia ${diasDesde + 1} de ${gapDias}` : `Aprendendo · dia ${diasDesde + 1} de ${gapDias}`,
        depoisDeAjuste
          ? peloPreco
            ? `O preço mudou em ${dm(refDecisao)} (rampa): espere até ${dm(somarDiasIso(refDecisao, gapDias))} pra mexer no Ads — uma mudança por vez, senão não dá pra saber o que deu efeito.`
            : `Você mudou orçamento/meta em ${dm(refDecisao)}: espere até ${dm(somarDiasIso(refDecisao, gapDias))} pra decidir de novo (a Shopee se ajusta uns dias).`
          : `A plataforma ainda está aprendendo: não mexa na meta nem no orçamento até ${dm(somarDiasIso(refDecisao, gapDias))}. Envie o CSV do Shopee Ads normalmente.`,
        { numeros, decideEm: somarDiasIso(refDecisao, gapDias) }
      );
    // "Surtiu efeito?" (01/11/2026): resultado mediano depois da última mudança
    // → confirma em 14 dias antes de mexer de novo; piorou/prejuízo depois de
    // mexer no Ads → voltar 1 degrau (a conta é a do efeito.js).
    if (efeito?.estado === "confirmando" && efeito.confirmaEm > hoje)
      return sitA("confirmando", "decisao", efeito.titulo, efeito.texto, { numeros, decideEm: efeito.confirmaEm, efeito });
    // "Piorou depois de mexer no Ads" (12/12/2026) decide mais abaixo, DEPOIS da
    // pergunta "o Ads se paga?": se não se paga, pausar/revisar vem primeiro.
    // Queda de 7 dias abaixo do equilíbrio (17/10/2026) saiu em 05/11/2026: a decisão de
    // cada 7 dias (método do Luan) já trata — só pagos abaixo do mínimo = pause e revise.
    if (!empate || empate > regras.roasInviavel)
      return sitA("inviavel-ativo", "atencao", "Ads não se paga neste preço", empate ? `O ROAS de equilíbrio é ${um(empate)}: cada R$ 1 de Ads precisa trazer ${moeda(empate)} em vendas. Pause, a não ser que esteja comprando as primeiras vendas de propósito.` : "Sem lucro neste preço: cada venda via Ads aumenta o prejuízo. Pause.", { numeros });
    // Alavancar (sazonal): exige andamento recente (3–4 dias).
    if (alavancar) {
      if (!a0 || diasEntre(a0.ate, hoje) > num(regras.andamentoMaxDias || 4))
        return sitA("atualizar-andamento", "atencao", "Atualizar o andamento do Ads", `Fase Alavancar (${sazonal.nome}): a decisão é a cada 3–4 dias pelo andamento. ${a0 ? `O último é de ${dm(a0.ate)}.` : "Ainda não tem andamento."} Use "Atualizar andamento" no topo do Ads (gasto, cliques e vendas via Ads desde o início do período).`, { numeros });
    }
    // No 7º dia (decisão à noite) bastam os 6 dias fechados (CSV até ontem).
    const m = medidaDaDecisao(ativo, ss, refDecisao, noiteDecisao ? gapDias - 1 : gapDias, preco);
    if (!m) return sitA("aguardando", "info", depoisDeAjuste ? "Aguardando números depois do ajuste" : "Aguardando números depois do aprendizado", 'Envie o CSV do Shopee Ads em Atualizar dados pra avaliar.', { numeros });
    const roas = m.roas;
    const retorno = retornoAds(roas, minimo);
    const lucroReal = retornoAds(roas, empate);
    const usoBruto = orcamento ? m.gasto / (orcamento * m.dias) : null;
    const usoD = usoDoOrcamento(ativo, { desde: refDecisao, orcamento, hoje });
    const usoOrc = usoD?.uso != null ? usoD.uso : usoBruto;
    // "gastou 96% do orçamento nos últimos 2 dias (média 78%)"
    const usoTxt = (u) =>
      usoD?.uso == null
        ? `${Math.round(u * 100)}% do orçamento (média simples — ${usoD?.motivo || "sem envios do CSV"}; não deu pra medir os últimos dias)`
        : usoD.pelosUltimos
          ? `${Math.round(u * 100)}% do orçamento ${diasEntre(usoD.ultimosDe, usoD.ultimosAte) === 1 ? "no último dia" : `nos últimos ${diasEntre(usoD.ultimosDe, usoD.ultimosAte)} dias`}${usoD.media != null ? ` (média dos dias inteiros ${Math.round(usoD.media * 100)}%)` : ""}`
          : `${Math.round(u * 100)}% do orçamento${usoD.media != null ? ` (dias inteiros, ${usoD.diasMedia} dias)` : ""}`;
    const ult = m.semana || null;
    const organico = ult && vendasParaDecisao(ult) > 0 ? Math.max(0, vendasParaDecisao(ult) - num(ult.ads_vendas)) / vendasParaDecisao(ult) : null;
    const quando = m.fonte === "andamento" ? `no andamento até ${dm(m.ate)}` : "na última semana";
    const const3 = m.fonte === "andamento" ? constanciaAds(ativo, regras) : null;
    const semana = { ...numeros, roasSemana: roas, gastoSemana: m.gasto, usoOrc, usoOrcamento: usoD, organico, medida: m, retorno, lucroPorReal: lucroReal, constancia: const3, andamento: m.fonte === "andamento" ? a0 : null };
    const retTxt = lucroReal != null ? ` (${textoRetorno(lucroReal)})` : "";
    const depois = (m.depois || semanasNoPeriodo(ss, ativo).filter((s) => s.data > somarDiasIso(refDecisao, gapDias - 1) && num(s.ads_gasto) > 0)).slice(-2);
    const abaixo2 = depois.length === 2 && depois.every((s) => (roasDe(s, preco) ?? 0) < minimo) && (roas ?? 0) < minimo;
    const ehCampeao = classe?.classe === "campeao";
    if (abaixo2)
      return sitA("pausar", "resolver", "Desative o Ads", `ROAS (só pagos) abaixo do mínimo ${um(minimo)} em 2 medições seguidas: o Ads está dando prejuízo. Desative${ehCampeao || !classe ? "" : " — produto reserva fica só na GMV Max da Loja (meta 30)"}${ehCampeao ? " e deixe ele na GMV Max da Loja até arrumar o anúncio ou o preço" : ""}.`, { numeros: semana, caso: { chave: "vermelho" } });

    // ---- Decisão de cada 7 dias (método do Luan, 05/11/2026) ----
    // Duas perguntas, dois números: "bateu a meta?" pelo ROAS que a SHOPEE
    // mostra (conta não pagos — é o que o robô dela persegue); "o Ads se paga?"
    // pelo ROAS só dos pedidos pagos, contra o mínimo (equilíbrio).
    const mS = medidaDaDecisao({ ...ativo, parcial: ativo.parcialShopee || ativo.parcial }, ss, refDecisao, noiteDecisao ? gapDias - 1 : gapDias, preco);
    const roasShopee = mS?.roas != null ? Math.max(mS.roas, roas ?? 0) : roas;
    const min = num(regras.minDiario) || 15;
    const orcN = (v) => Math.max(min, Math.ceil(num(v)));
    const metaN = (v) => Math.round(num(v) * 10) / 10;
    const deIni = somarDiasIso(m.ate, -(Math.max(1, m.dias) - 1));
    const fimMes = pegaFimDeMes(deIni, m.ate);
    const quedaForte = const3 && const3.variacao <= -num(regras.fimMesQueda || 0.4);
    const sobraS = sobraDoAds(preco, lucro, roasShopee);
    const sobraA = sobraDoAds(preco, lucro, roas);
    const ctx = { roasShopee, roasAjustado: roas, meta, orcamento, usoOrc, sobraShopee: sobraS, sobraAjustado: sobraA, fimMes };
    const semanaC = { ...semana, roasShopee, sobraShopee: sobraS, sobraAjustado: sobraA };
    // Vermelho: só pagos abaixo do mínimo → pause e revise (Luan: não continue investindo).
    if (roas == null || roas < minimo) {
      const conv = m.cliques > 0 ? m.vendas / m.cliques : null;
      const porConv = m.cliques >= num(regras.cliquesConversao || 30) && conv != null && conv < num(regras.conversaoMin || 0.01);
      return sitA(
        porConv ? "arrumar-anuncio" : "abaixo-minimo",
        "atencao",
        porConv ? "Abaixo do mínimo e muitos cliques sem venda: pause e arrume o anúncio" : "Abaixo do mínimo: pause e revise",
        `ROAS ${um(roas)} só pagos ${quando}, abaixo do mínimo ${um(minimo)}${sobraA ? ` (prejuízo de ${moeda(-sobraA.porPedido)} por pedido)` : ""}.${porConv ? ` ${m.cliques} cliques e ${m.vendas} venda${m.vendas === 1 ? "" : "s"}: a página não convence.` : ""} Pelo método do Luan, não continue investindo: pause e revise ${anuncio?.porOnde || "o anúncio, o preço e a oferta"}. Se a próxima medição também ficar abaixo, o app pede pra desativar.`,
        { numeros: semanaC, caso: { chave: "vermelho", ...ctx } }
      );
    }
    // "Surtiu efeito?" (12/12/2026, Gustavo: uma decisão só por anúncio): o Ads se paga
    // e a última mudança NO ADS piorou o que sobra por dia → voltar EXATAMENTE ao que
    // era antes dela (orçamento e meta, pra cima ou pra baixo). Vale mais que a régua
    // de uma semana, porque é o que aconteceu de verdade em 7–14 dias.
    if (efeito?.estado === "final" && efeito.mudanca?.tipo === "ads" && (efeito.veredito === "piorou" || efeito.veredito === "prejuizo")) {
      const ab = estadoAntesDe(ativo, efeito.mudanca.data);
      if (ab) {
        const oA = ab.antes.orcamento != null ? Math.max(min, num(ab.antes.orcamento)) : null;
        const mA = ab.antes.meta != null && ab.antes.meta !== "" ? num(ab.antes.meta) : null;
        const mudaO = oA != null && Math.abs(oA - num(orcamento)) > 0.004;
        const mudaM = mA != null && meta != null && Math.abs(mA - num(meta)) > 0.049;
        if (mudaO || mudaM) {
          const partes = [mudaO ? `orçamento de ${moeda(orcamento)} pra ${moeda(oA)}/dia` : null, mudaM ? `meta de ${um(meta)} pra ${um(mA)}` : null].filter(Boolean);
          const titulo = `Voltar ao que era: ${[mudaO ? `orçamento ${moeda(oA)}/dia` : null, mudaM ? `meta ${um(mA)}` : null].filter(Boolean).join(" e ")}`;
          return sitA(
            "voltar-efeito",
            efeito.veredito === "prejuizo" ? "resolver" : "atencao",
            titulo,
            `Em ${dm(ab.data)} você mudou o Ads e o que sobra por dia caiu: ${moeda(efeito.depois?.sobrouDia ?? 0)}/dia depois × ${moeda(efeito.antes?.sobrouDia ?? 0)}/dia antes. O Ads se paga (só pagos ${um(roas)} ≥ mínimo ${um(minimo)})${retTxt}, então o problema foi a mudança: volte ${partes.join(" e ")} (era assim até ${dm(ab.data)}) e espere ${num(regras.decisaoDias) || 7} dias.`,
            { numeros: semanaC, novoOrcamento: mudaO ? oA : null, novaMeta: mudaM ? mA : null, efeito, caso: { chave: "voltar", ...ctx, novoOrcamento: mudaO ? oA : null, novaMeta: mudaM ? mA : null } }
          );
        }
      }
    }
    const bateu = !meta || (roasShopee ?? 0) >= num(meta) - 1e-9;
    const gastou = usoOrc == null || usoOrc >= regras.gastoCheio;
    // Fim de mês: segura reduzir/baixar meta, a não ser que as vendas caíram muito.
    if (!(bateu && gastou) && fimMes && !quedaForte)
      return sitA("fim-mes", "info", "A medição pegou o fim do mês — espere a próxima", `Do dia 25 ao penúltimo dia do mês as vendas caem naturalmente: ROAS da Shopee ${um(roasShopee)} × meta ${um(meta)}${retTxt}. O Ads se paga (só pagos ${um(roas)} ≥ mínimo ${um(minimo)}), então nada de reduzir agora — decida na próxima medição.`, { numeros: semanaC, caso: { chave: bateu ? "baixar-meta" : gastou ? "amarelo" : "teto", ...ctx, segurado: true } });
    if (!naTemporada && organico != null && organico >= regras.organicoAlto && depois.length >= 2)
      return sitA("reduzir-aos-poucos", "info", "Reduzir aos poucos", `${Math.round(organico * 100)}% das vendas já são orgânicas: o Ads cumpriu o papel. Corte ~20% por semana e veja se as vendas se mantêm.`, { numeros: semanaC });
    if (const3 && const3.variacao >= num(regras.constanciaAlta || 0.5) && capacidadeDia != null && const3.agora > capacidadeDia)
      return sitA("segurar-producao", "atencao", "Segurar: a produção não acompanha", `As vendas via Ads subiram ${Math.round(const3.variacao * 100)}% nos últimos 3 dias (${um(const3.agora)}/dia) e a farm faz ~${capacidadeDia} por dia deste item. Mantenha o orçamento até a produção dar conta.${retTxt}`, { numeros: semanaC });
    // 1) Bateu e gastou tudo → +20% no orçamento E na meta.
    if (bateu && gastou) {
      // 30/11/2026 (Gustavo): o que vale é o lucro, não a contagem de vendas — 2 vendas
      // de lucro alto podem pagar o Ads da semana. Sobe com retorno ≥ 1,3× (pedidos pagos).
      const rSub = num(regras.retornoSubir) || 1.3;
      if (!alavancar && (lucroReal == null || lucroReal < rSub - 1e-9))
        return sitA("manter", "ok", "Manter (o Ads se paga, mas com pouca folga)", `Bateu a meta (Shopee ${um(roasShopee)} × ${um(meta)}) e gastou ${usoTxt(usoOrc ?? 1)}, mas o retorno pelos pedidos pagos é ${lucroReal != null ? `${um(lucroReal)}×` : "—"} — pra subir precisa de pelo menos ${um(rSub)}× (cada R$ 1 de Ads voltando R$ ${um(rSub)} de lucro). Abaixo disso, uma semana ruim já leva o Ads pro prejuízo.${retTxt}`, { numeros: semanaC, caso: { chave: "aumentar", ...ctx, segurado: true } });
      const p = alavancar ? Math.max(num(regras.aumentoMeta) || 0.2, num(rAum.aumento) || 0.2) : num(regras.aumentoMeta) || 0.2;
      const novo = orcN(num(orcamento) * (1 + p));
      const novaMeta = meta ? Math.ceil(num(meta) * (1 + (num(regras.aumentoMeta) || 0.2)) * 10 - 1e-9) / 10 : null;
      // Teto da loja = REFERÊNCIA (30/11/2026): anúncio que comprovadamente se paga
      // (retorno ≥ 1,3×, sobrou/dia do anúncio positivo e não caindo, 7 dias medidos
      // pelos pedidos) passa sozinho. Só barra quem ainda não provou.
      const passaTeto = tetoLoja && (tetoLoja.diasRestantes != null ? tetoLoja.passaria(novo - orcamento) : tetoLoja.passaria((novo - orcamento) * 30));
      const sePaga = passaTeto && tetoAuto ? tetoAuto(lucroReal) : null;
      if (passaTeto && sePaga?.ok)
        return sitA(
          "aumentar",
          "oportunidade",
          `Aumentar: orçamento ${moeda(novo)}/dia${novaMeta ? ` e meta ${um(novaMeta)}` : ""}`,
          `Bateu a meta (Shopee ${um(roasShopee)}${meta ? ` × meta ${um(meta)}` : ""}) e gastou ${usoTxt(usoOrc ?? 1)}${retTxt}. Passa do teto de Ads da loja (${moeda(tetoLoja.teto)} no mês), mas este anúncio se paga — sobrou ${moeda(sePaga.sobrouDia)}/dia depois do Ads nos últimos 7 dias: o teto é referência, não trava. Mude o orçamento de ${moeda(orcamento)} pra ${moeda(novo)}/dia${novaMeta ? ` e a meta de ${um(meta)} pra ${um(novaMeta)}` : ""} (+${Math.round(p * 100)}%) e espere ${num(regras.decisaoDias) || 7} dias.`,
          { numeros: semanaC, novoOrcamento: novo, novaMeta, passo: p, tetoAuto: sePaga, caso: { chave: "aumentar", ...ctx, novoOrcamento: novo, novaMeta } }
        );
      if (passaTeto)
        return sitA("teto", "info", "Bom resultado, mas no teto da loja", `Bateu a meta e gastou o orçamento${retTxt}, mas aumentar passaria do teto de Ads da loja (${moeda(tetoLoja.teto)} no mês, fase ${tetoLoja.fase}). Mantenha ${moeda(orcamento)}/dia.`, { numeros: semanaC, caso: { chave: "aumentar", ...ctx, segurado: true } });
      return sitA(
        "aumentar",
        "oportunidade",
        `Aumentar: orçamento ${moeda(novo)}/dia${novaMeta ? ` e meta ${um(novaMeta)}` : ""}`,
        `Bateu a meta (Shopee ${um(roasShopee)}${meta ? ` × meta ${um(meta)}` : ""}) e gastou ${usoTxt(usoOrc ?? 1)}${retTxt}. Mude o orçamento de ${moeda(orcamento)} pra ${moeda(novo)}/dia${novaMeta ? ` e a meta de ${um(meta)} pra ${um(novaMeta)}` : ""} (+${Math.round(p * 100)}%) e espere ${alavancar ? 3 : num(regras.decisaoDias) || 7} dias.`,
        { numeros: semanaC, novoOrcamento: novo, novaMeta, passo: p, caso: { chave: "aumentar", ...ctx, novoOrcamento: novo, novaMeta } }
      );
    }
    // 2) Bateu, mas não gastou → baixe a meta 10% (nunca abaixo do mínimo).
    if (bateu && !gastou) {
      const alvo = metaN(num(meta) * (1 - (num(regras.baixarMeta) || 0.1)));
      if (!meta || alvo < Math.ceil(minimo * 10) / 10 - 1e-9 || alvo >= num(meta) - 0.05)
        return sitA("pouca-procura", "info", "Não baixe a meta: deixe como está", `Bateu a meta (Shopee ${um(roasShopee)}) mas gastou só ${usoTxt(usoOrc)}. Baixar 10% levaria a meta pra ${um(alvo)}, abaixo do mínimo ${um(minimo)} — aí o Ads passaria a dar prejuízo. Mantenha e acompanhe.${retTxt}`, { numeros: semanaC, caso: { chave: "baixar-meta", ...ctx, segurado: true } });
      return sitA("meta-alta", "info", `Baixe a meta de ${um(meta)} pra ${um(alvo)}`, `Bateu a meta (Shopee ${um(roasShopee)}) mas gastou só ${usoTxt(usoOrc)}: a meta está segurando a entrega. Baixe 10% (de ${um(meta)} pra ${um(alvo)}, mais alcance) e mantenha o orçamento ${moeda(orcamento)}/dia.${retTxt}`, { numeros: semanaC, novaMeta: alvo, caso: { chave: "baixar-meta", ...ctx, novaMeta: alvo } });
    }
    // 3) Não bateu, mas gastou tudo (amarelo) → meta = o que bateu + 15% (nunca acima da antiga), orçamento pela metade.
    if (!bateu && gastou) {
      const alvo = Math.min(num(meta), Math.max(Math.ceil(minimo * 10) / 10, Math.ceil(num(roasShopee) * (1 + (num(regras.metaAmarelo) || 0.15)) * 10 - 1e-9) / 10));
      const novo = orcN(num(orcamento) / 2);
      const mudaOrc = novo < num(orcamento) - 0.004;
      const mudaMeta = alvo < num(meta) - 0.05;
      if (!mudaOrc && !mudaMeta)
        return sitA("manter", "ok", `Manter: orçamento ${moeda(orcamento)}/dia e meta ${um(meta)}`, `Abaixo da meta (Shopee ${um(roasShopee)} × ${um(meta)}), mas o orçamento já está no mínimo da Shopee (${moeda(min)}/dia) e a meta não tem pra onde ir (o que bateu + 15% = ${um(Math.ceil(num(roasShopee) * 1.15 * 10 - 1e-9) / 10)}, não fica abaixo de ${um(meta)}). O Ads se paga (só pagos ${um(roas)} ≥ mínimo ${um(minimo)}): não mude nada e acompanhe.${retTxt}`, { numeros: semanaC, caso: { chave: "amarelo", ...ctx, segurado: true } });
      return sitA(
        "amarelo",
        "atencao",
        `Abaixo da meta: ${mudaMeta ? `meta ${um(alvo)}` : ""}${mudaMeta && mudaOrc ? " e " : ""}${mudaOrc ? `orçamento ${moeda(novo)}/dia` : ""}`,
        `A Shopee bateu ${um(roasShopee)} com meta ${um(meta)} gastando ${usoTxt(usoOrc ?? 1)}. Pelo método do Luan: ${mudaMeta ? `meta de ${um(meta)} pra ${um(alvo)} (o que bateu + 15%)` : `meta fica ${um(meta)}`}${mudaOrc ? ` e orçamento de ${moeda(orcamento)} pra ${moeda(novo)}/dia (pela metade)` : ` e orçamento fica ${moeda(orcamento)} (mínimo da Shopee)`} — menos verba força a Shopee a achar quem compra.${retTxt}`,
        { numeros: semanaC, novaMeta: mudaMeta ? alvo : null, novoOrcamento: mudaOrc ? novo : null, caso: { chave: "amarelo", ...ctx, novaMeta: mudaMeta ? alvo : null, novoOrcamento: mudaOrc ? novo : null } }
      );
    }
    // 4) Não bateu e não gastou (achou o teto) → meta = o que bateu, orçamento = o que gastou.
    {
      const alvo = Math.max(Math.ceil(minimo * 10) / 10, Math.floor(num(roasShopee) * 10) / 10);
      const gastoDia = m.dias > 0 ? m.gasto / m.dias : null;
      const novo = gastoDia ? orcN(gastoDia) : num(orcamento);
      const mudaOrc = novo < num(orcamento) - 0.004;
      const mudaMeta = meta && alvo < num(meta) - 0.05;
      if (!mudaOrc && !mudaMeta)
        return sitA("manter", "ok", "Manter", `Abaixo da meta e sem gastar o orçamento, mas não há pra onde ajustar (mínimo da Shopee ${moeda(min)}/dia, meta no mínimo). Acompanhe.${retTxt}`, { numeros: semanaC, caso: { chave: "teto", ...ctx, segurado: true } });
      return sitA(
        "teto-anuncio",
        "info",
        `Achou o teto: ${mudaMeta ? `meta ${um(alvo)}` : ""}${mudaMeta && mudaOrc ? " e " : ""}${mudaOrc ? `orçamento ${moeda(novo)}/dia` : ""}`,
        `A Shopee bateu ${um(roasShopee)} (meta ${um(meta)}) e gastou só ${usoTxt(usoOrc)}: o anúncio chegou no limite dele. ${mudaMeta ? `Meta de ${um(meta)} pra ${um(alvo)} (o que bateu)` : `Meta fica ${um(meta)}`}${mudaOrc ? ` e orçamento de ${moeda(orcamento)} pra ${moeda(novo)}/dia (o que ela gastou por dia)` : ""}, pra voltar a bater a meta e seguir subindo aos poucos.${retTxt}`,
        { numeros: semanaC, novaMeta: mudaMeta ? alvo : null, novoOrcamento: mudaOrc ? novo : null, caso: { chave: "teto", ...ctx, novaMeta: mudaMeta ? alvo : null, novoOrcamento: mudaOrc ? novo : null } }
      );
    }
  }

  // ---- Sem Ads ligado ----
  if (sazonal && (sazonal.fase === "corte" || sazonal.fase === "depois"))
    return sit("fora-janela", "info", sazonal.fase === "corte" ? "Corte: não ligar o Ads" : "Depois da data", sazonal.fase === "corte" ? `A entrega não chega mais a tempo de ${sazonal.nome}. Ads só na próxima temporada.` : `${sazonal.nome} já passou: Ads desligado até a próxima temporada.`);
  if (sazonal && sazonal.fase === "fora")
    return sit("fora-temporada", "info", "Fora da temporada", `Produto de ${sazonal.nome}: Ads a partir de ${dm(sazonal.datas.aquecer)} (Aquecer — R$ ${regras.minDiario}/dia pra plataforma aprender).`);
  if (!empate || empate > regras.roasInviavel) {
    const v = precoViavel(preco, lucroEm, regras);
    return sit("nao-viavel", "info", "Ads não compensa neste preço", `${empate ? `ROAS de equilíbrio ${um(empate)} (lucro ${moeda(lucro)} por venda)` : "Sem lucro neste preço"}: o Ads não se paga.${v ? ` Passa a ser viável a partir de ${moeda(v.preco)} (equilíbrio ${um(v.empate)}).` : ""} Cresça no orgânico.`, { viavel: v });
  }
  if (anuncio) return sit("arrumar", "atencao", "Arrume o anúncio antes", `${anuncio.titulo || "O anúncio precisa de revisão"}: o Ads só amplifica o que já converte. Comece por: ${anuncio.porOnde || "foto, título e descrição"}.`);
  if (ultimoFechado && diasEntre(ultimoFechado.fim, hoje) < regras.diasTentarDeNovo) {
    const r = numerosDoPeriodo(ultimoFechado, ss, preco, empate, regras);
    if (r.resultado && r.resultado.chave !== "valeu")
      return sit("aguardar", "info", "Último período não se pagou", `${dm(ultimoFechado.inicio)}–${dm(ultimoFechado.fim)}: ROAS ${r.roas != null ? um(r.roas) : "—"} (${r.resultado.texto}). Tente de novo a partir de ${dm(somarDiasIso(ultimoFechado.fim, regras.diasTentarDeNovo))} ou antes, se mudar preço, fotos ou avaliações.`, { ultimo: r });
  }
  // Reserva fica na GMV Max da Loja também na temporada (17/12/2026): ligar Ads de época só pro campeão.
  if (naTemporada && classe?.classe !== "reserva")
    return sit("ligar-sazonal", "oportunidade", `${sazonal.titulo}: ligar o Ads`, `${sazonal.nome}: ${sazonal.texto} Comece no lance automático com ${moeda(regras.minDiario)}/dia (ROAS mínimo ${um(minimo)}${reguas?.ideal ? ` · ideal ${um(reguas.ideal)}` : ""}).`);
  const ult2 = ss.slice(-2);
  const organicas = ult2.length ? ult2.reduce((t, s) => t + Math.max(0, vendasParaDecisao(s) - num(s.ads_vendas)), 0) / ult2.length : 0;
  if (organicas >= regras.vendeSozinho)
    return sit("sem-necessidade", "ok", "Vende sozinho", `${um(organicas)} vendas orgânicas por semana: Ads é opcional. Se quiser acelerar, comece no lance automático com ${moeda(regras.minDiario)}/dia (ROAS mínimo ${um(minimo)}${reguas?.ideal ? ` · ideal ${um(reguas.ideal)}` : ""}).`);
  if (classe?.classe === "reserva")
    return sit("reserva", "info", "Reserva: fica na GMV Max da Loja", `${classe.motivo}: pelo método do Luan, produto reserva vende pela campanha da loja (meta ${um(num(regras.lojaMeta) || 30)}, orçamento ilimitado). Ads próprio só se você quiser forçar (+ Novo período).${reguas?.naoIndicado ? ` Margem ${Math.round(reguas.margem * 100)}% abaixo da sua margem mínima: Ads não indicado.` : ""}`);
  if (reguas?.naoIndicado)
    return sit("nao-indicado", "info", "Ads não indicado (margem baixa)", `Margem antes do Ads de ${Math.round(reguas.margem * 100)}% (${moeda(lucro)} por venda), abaixo da sua margem mínima de ${Math.round(num(reguas.margemMin) * 100)}%: pra sobrar algo o Ads teria que ter ROAS acima de ${um(minimo)}. Pode ligar se quiser, mas o risco de ficar no zero a zero é grande.`);
  return sit("pode", "oportunidade", classe?.classe === "campeao" ? "Campeão: pode impulsionar" : "Pode impulsionar", `${classe?.classe === "campeao" ? `${classe.motivo}. ` : ""}${ss.length ? "" : "Sem vendas registradas ainda. "}Comece no lance automático com ${moeda(regras.minDiario)}/dia; no 7º dia vira meta de ROAS (mínimo ${um(minimo)}${reguas?.ideal ? ` · ideal ${um(reguas.ideal)}` : ""}).`);
}

// Produção (Minha farm): peças por dia que a farm faz de UM produto (todas as
// impressoras ativas × horas/dia ÷ tempo por peça). Só informa.
export function pecasPorDia(produto, impressoras, farmConfig) {
  if (!produto || produto.producao_detalhe?.sem3d) return null; // só artesanal: não usa impressora
  const min = num(produto.tempo_impressao_horas) > 0 ? num(produto.tempo_impressao_horas) * 60 : num(produto.producao_detalhe?.tempo);
  const porPeca = min > 0 ? min / Math.max(1, num(produto.pecas_por_impressao) || 1) : 0;
  const ativas = (impressoras || []).filter((i) => i.ativa !== false).length || 1;
  const horas = num(farmConfig?.horas_dia_operacao) || 8;
  return porPeca > 0 ? Math.floor((ativas * horas * 60) / porPeca) : null;
}
// Quantos deste item (produto, variação ou kit) a farm faz por dia.
// Melhor horário pra mexer no orçamento/meta (22/10/2026, Gustavo): o orçamento
// diário zera à meia-noite — mudar entre 22h e 0h vale pro dia seguinte sem
// reabrir o anúncio no pico (18h–22h) nem misturar o dia que fecha a medição.
export const HORARIO_ADS = "Melhor horário pra mudar na Shopee: entre 22h e meia-noite (o orçamento do dia zera à 0h — a mudança vale pro dia seguinte).";

// Situações que pedem mexer na Shopee — no 7º dia ganham o "hoje à noite".
const ACOES_NOITE = new Set(["meta-travou", "aumentar", "reduzir", "subir-meta", "meta-alta", "virar-meta", "pausar", "queda-ads", "arrumar-anuncio", "amarelo", "teto-anuncio", "abaixo-minimo", "voltar-efeito"]);

export function capacidadeDoItem(item, produtos, impressoras, farmConfig) {
  if (!item) return null;
  if (item.id.startsWith("k:")) {
    const caps = (item.componentes || []).filter((c) => !produtos.find((p) => p.id === c.produtoId)?.producao_detalhe?.sem3d).map((c) => {
      const cap = pecasPorDia(produtos.find((p) => p.id === c.produtoId), impressoras, farmConfig);
      return cap != null ? cap / Math.max(1, num(c.quantidade) || 1) : null;
    });
    return caps.length && caps.every((c) => c != null) ? Math.floor(Math.min(...caps)) : null;
  }
  const pid = item.id.startsWith("p:") ? item.id.slice(2) : item.produtoId;
  const cap = pecasPorDia(produtos.find((p) => p.id === pid), impressoras, farmConfig);
  const pecas = Math.max(1, num(item.pecas) || 1);
  return cap != null ? Math.floor(cap / pecas) : null;
}

// Início (plano 14/10/2026): UM aviso "Atualizar o andamento do Ads — último
// envio há N dias" quando o envio MAIS ANTIGO entre os itens com Ads ligado
// (fora o teste de lançamento) tem mais de `andamentoAvisoDias` (3) dias.
// Item sem nenhum envio conta desde o início do período.
export function andamentoAtrasado(periodos, hoje, regras = REGRAS_ADS) {
  let pior = null;
  for (const p of periodos || []) {
    if (!periodoLigado(p, hoje) || p.tipo === "teste" || pausasDoPeriodo(p, hoje).pausado) continue;
    const ref = p.parcial?.ate || p.inicio;
    if (!ref) continue;
    const dias = diasEntre(ref, hoje) - (p.parcial?.ate ? 1 : 0);
    if (!pior || dias > pior.dias) pior = { dias, periodo: p, semEnvio: !p.parcial?.ate };
  }
  return pior && pior.dias > num(regras.andamentoAvisoDias || 3) ? pior : null;
}

// Ads numa janela [de, ate] (teto da loja, Ads na semana, Vendas do mês,
// TACoS — 16/10/2026, "ao vivo"): por período, o MAIOR entre as semanas
// registradas que caem na janela e o ANDAMENTO (CSV/à mão) — só a parte
// dentro da janela: tira as semanas do período que terminaram antes; sem elas
// e começando antes da janela, conta proporcional aos dias. `semanas` =
// registros do item. → { gasto, vendas (via Ads), fonte 'csv'|'semanas'|null, ate }.
export function adsNaJanela(periodos, semanas, de, ate) {
  const noJanela = (semanas || []).filter((s) => {
    const fim = somarDiasIso(String(s.data).slice(0, 10), -1);
    return fim >= de && fim <= ate;
  });
  const sem = { gasto: noJanela.reduce((t, s) => t + num(s.ads_gasto), 0), vendas: noJanela.reduce((t, s) => t + num(s.ads_vendas), 0) };
  const csv = { gasto: 0, vendas: 0, ate: null };
  // Dois períodos do mesmo item com o MESMO andamento (o CSV acumulado foi
  // gravado nos dois) contam uma vez.
  const vistos = new Set();
  for (const p of periodos || []) {
    const par = p?.parcial;
    if (!par?.ate || !(num(par.gasto) > 0) || par.ate < de || p.inicio > ate) continue;
    const sig = `${p.item_tipo}|${p.item_id}|${p.canal_id}|${par.ate}|${num(par.gasto)}`;
    if (vistos.has(sig)) continue;
    vistos.add(sig);
    const antes = semanasNoPeriodo(semanas || [], p).filter((s) => somarDiasIso(String(s.data).slice(0, 10), -1) < de);
    let g = num(par.gasto);
    let v = num(par.vendas);
    if (antes.length) {
      g = Math.max(0, g - antes.reduce((t, s) => t + num(s.ads_gasto), 0));
      v = Math.max(0, v - antes.reduce((t, s) => t + num(s.ads_vendas), 0));
    } else if (p.inicio < de) {
      const total = diasEntre(p.inicio, par.ate) + 1;
      const dentro = Math.max(0, diasEntre(de, par.ate) + 1);
      g = total > 0 ? (g * dentro) / total : 0;
      v = total > 0 ? (v * dentro) / total : 0;
    }
    csv.gasto += g;
    csv.vendas += v;
    if (!csv.ate || par.ate > csv.ate) csv.ate = par.ate;
  }
  const r2 = (x) => Math.round(x * 100) / 100;
  if (csv.gasto >= sem.gasto && csv.gasto > 0) return { gasto: r2(csv.gasto), vendas: r2(csv.vendas), fonte: "csv", ate: csv.ate };
  if (sem.gasto > 0) return { gasto: r2(sem.gasto), vendas: r2(sem.vendas), fonte: "semanas", ate: null };
  return { gasto: 0, vendas: 0, fonte: null, ate: null };
}
export const gastoAdsNaJanela = (periodos, semanas, de, ate) => adsNaJanela(periodos, semanas, de, ate).gasto;

// ---- GMV Max da Loja (16/10/2026, schema v57: item_tipo 'loja') ----
// Campanha da loja inteira (produtos "reserva"): meta alta, orçamento
// ilimitado. O app só acompanha se vende e se vale a pena: ROAS (vendas em
// R$ ÷ gasto, pelo andamento — parcial.receita) × EQUILÍBRIO DA LOJA
// (faturamento ÷ lucro antes do Ads dos últimos 30 dias). Proporcional: vale
// igual pra loja pequena ou grande.
export function avaliarAdsLoja({ periodos = [], equilibrio, hoje, regras = REGRAS_ADS }) {
  const ativo = periodoAtivo(periodos, hoje);
  const base = { ativo, empate: equilibrio || null, minimo: equilibrio || null, loja: true };
  const sit = (chave, estado, titulo, texto, extra = {}) => ({ ...base, chave, estado, titulo, texto, ...extra });
  const metaAlta = num(regras.lojaMeta) || 30;
  if (!ativo)
    return sit("loja-desligada", "info", "Desligada", `Campanha da loja (GMV Max da Loja) pros produtos sem Ads próprio: meta ${um(metaAlta)} e orçamento ilimitado (método do Luan: os produtos reserva vendem por aqui) — a Shopee só gasta quando acha venda boa.`, { metaSugerida: metaAlta });
  const { meta } = valoresAtuais(ativo);
  const pz = pausasDoPeriodo(ativo, hoje);
  const dias = diasEntre(ativo.inicio, hoje) - pz.diasPausados;
  const par = ativo.parcial?.ate ? ativo.parcial : null;
  const gasto = num(par?.gasto);
  const receita = num(par?.receita);
  const roas = gasto > 0 ? receita / gasto : null;
  const retorno = retornoAds(roas, equilibrio);
  const numeros = { dias, gasto, receita, vendas: num(par?.vendas), cliques: num(par?.cliques), roas, retorno, ate: par?.ate || null, meta };
  if (pz.pausado && diasEntre(pz.pausado.desde, hoje) >= num(regras.pausaLongaDias || 21))
    return sit("pausa-longa", "atencao", `Pausada há ${diasEntre(pz.pausado.desde, hoje)} dias — a Shopee começa a perder o aprendizado`, 'Despause (e marque "Despausei") ou, se não vai voltar, encerre o período.', { numeros, pausado: pz.pausado });
  if (pz.pausado) return sit("pausado", "decisao", `Pausada desde ${dm(pz.pausado.desde)}`, 'Quando religar na Shopee, marque "Despausei".', { numeros, pausado: pz.pausado });
  if (dias < regras.aprendizadoDias)
    return sit("aprendendo", "decisao", `Aprendendo · dia ${dias + 1} de ${regras.aprendizadoDias}`, `Não mexa na meta até ${dm(somarDiasIso(ativo.inicio, regras.aprendizadoDias + pz.diasPausados))}.`, { numeros, decideEm: somarDiasIso(ativo.inicio, regras.aprendizadoDias + pz.diasPausados) });
  if (!par) return sit("aguardando", "atencao", "Atualizar o andamento da campanha da loja", 'Informe gasto e vendas (R$) da campanha da loja desde o início em "Atualizar andamento" (CSV do Shopee Ads ou à mão).', { numeros });
  const diasPar = Math.max(1, diasEntre(ativo.inicio, par.ate) + 1);
  if (diasPar >= 7 && gasto / diasPar < num(regras.lojaGastoMinDia || 1)) {
    const novaMeta = meta ? Math.max(equilibrio || 0, Math.round(meta * 0.9 * 10) / 10) : null;
    return sit("loja-nao-gasta", "info", novaMeta ? `Quase não gasta — baixe a meta pra ${um(novaMeta)}` : "Quase não gasta", `Gastou ${moeda(gasto)} em ${diasPar} dias: a meta está alta demais e a Shopee quase não entrega. Baixe ~10% (nunca abaixo do equilíbrio da loja ${um(equilibrio)}).`, { numeros, novaMeta });
  }
  if (!equilibrio) return sit("manter", "ok", "Acompanhando", `ROAS ${um(roas)} — sem vendas importadas pra calcular o equilíbrio da loja.`, { numeros });
  if (roas == null || roas < equilibrio) {
    if (diasPar >= 14) {
      const novaMeta = meta ? Math.ceil(Math.max(meta * 1.2, equilibrio * 1.3) * 10) / 10 : Math.ceil(equilibrio * 1.3 * 10) / 10;
      return sit("loja-abaixo", "atencao", `Abaixo do equilíbrio — suba a meta pra ${um(novaMeta)} ou pause`, `ROAS ${um(roas)} em ${diasPar} dias, abaixo do equilíbrio da loja (${um(equilibrio)}): a campanha está tirando lucro.`, { numeros, novaMeta });
    }
    return sit("manter", "info", "Abaixo do equilíbrio — acompanhe", `ROAS ${um(roas)} em ${diasPar} dias, abaixo do equilíbrio da loja (${um(equilibrio)}). Com 2 semanas abaixo, o app sugere subir a meta ou pausar.`, { numeros });
  }
  return sit("loja-vale", "ok", "Vale a pena", `ROAS ${um(roas)} · equilíbrio da loja ${um(equilibrio)} · ${textoRetorno(retorno)}.`, { numeros });
}

// De onde vem o gasto de um período (✎ corrigir no Ads, 21/10/2026): o app usa
// o MAIOR entre o andamento do CSV e a soma das semanas do período — e uma
// semana registrada À MÃO antes (Registrar semana antigo) com Ads errado segura
// o número lá em cima mesmo reenviando o CSV. Mostra as duas partes.
export function origemDoGasto(periodo, semanas) {
  if (!periodo) return { csv: null, semanas: 0, mao: [], somaMao: 0, fora: [] };
  const ss = semanasNoPeriodo(semanas || [], periodo);
  const temAds = (s) => !s.auto && s.id && (num(s.ads_gasto) > 0 || num(s.ads_vendas) > 0 || num(s.ads_cliques) > 0);
  const mao = ss.filter(temAds);
  // Semanas à mão com Ads FORA deste período (data antes do início, ou de
  // outro período): não entram no número do período, mas ainda contam no Ads
  // da semana, no teto e em Vendas do mês (adsNaJanela olha as datas).
  const dentro = new Set(mao.map((s) => s.id));
  const fora = (semanas || []).filter((s) => temAds(s) && !dentro.has(s.id));
  const par = periodo.parcial;
  const r2 = (x) => Math.round(x * 100) / 100;
  return {
    csv: par?.ate ? { gasto: r2(num(par.gasto)), vendas: num(par.vendas), cliques: num(par.cliques), ate: String(par.ate).slice(0, 10) } : null,
    semanas: r2(ss.reduce((t, s) => t + num(s.ads_gasto), 0)),
    mao,
    somaMao: r2(mao.reduce((t, s) => t + num(s.ads_gasto), 0)),
    fora,
  };
}

// ---------- ROAS ajustado (01/11/2026, aprovado pelo Gustavo) ----------
// O CSV do Shopee Ads conta como "venda via Ads" pedido NÃO pago, cancelado e
// compra de OUTRO produto depois do clique. O app guarda o número da Shopee
// (parcialShopee / vendasShopee) e, pras contas e decisões, usa:
//   vendas via Ads = o menor entre os "Itens Vendidos Diretos" do CSV (só o
//   produto do anúncio; relatório antigo sem a coluna = o total) e as unidades
//   PAGAS do anúncio nos pedidos importados no mesmo período.
// Os arquivos não ligam pedido a pedido (a Olist não diz se veio do Ads), então
// é o MÁXIMO que o Ads pode ter vendido: seguro pra frear; pra acelerar, vale a
// etiqueta (confirmado · provisório · dados insuficientes).
// pagas(de, ate) → { un, pago, lucro } (pedidos válidos do anúncio)
// pendentes(de, ate) → unidades de pedidos ainda NÃO pagos do anúncio
// cobre(de, ate) → os pedidos importados cobrem essas datas
export const FOLGA_PAGAMENTO_DIAS = 2;
export function periodoAjustado(p, { pagas, pendentes = () => 0, cobre, mudancas = [] }) {
  const par = p?.parcial;
  if (!par?.ate || !p?.inicio || !pagas || !cobre) return p;
  const ini = String(p.inicio).slice(0, 10);
  const daShopee = (h) => (h.diretas != null ? num(h.diretas) : num(h.vendas));
  const capar = (h) => {
    if (!h?.ate) return h;
    const ate = String(h.ate).slice(0, 10);
    if (!cobre(ini, ate)) return { ...h, vendasShopee: num(h.vendas) };
    // pedido ainda não pago nos últimos dias pode pagar: entra no teto (não pune)
    const pend = pendentes(somarDiasIso(ate, -FOLGA_PAGAMENTO_DIAS), ate);
    return { ...h, vendas: Math.min(daShopee(h), pagas(ini, ate).un + pend), vendasShopee: num(h.vendas) };
  };
  const ate = String(par.ate).slice(0, 10);
  const cob = cobre(ini, ate);
  const pg = cob ? pagas(ini, ate) : null;
  const pend = cob ? pendentes(somarDiasIso(ate, -FOLGA_PAGAMENTO_DIAS), ate) : 0;
  const novo = capar(par);
  const estado = !cob ? "insuficiente" : pend > 0 ? "provisorio" : "confirmado";
  // Preço mudou pela rampa dentro do período (A/C, 31/10/2026): vendas pagas
  // antes × depois da mudança. A última mudança até hoje vira referência da
  // decisão (B) mesmo depois do último CSV.
  const muds = (mudancas || []).map((d) => String(d).slice(0, 10)).filter((d) => d > ini).sort();
  const mud = muds[muds.length - 1] || null;
  let mudanca = null;
  if (mud && pg && mud <= ate) mudanca = { data: mud, antes: pagas(ini, somarDiasIso(mud, -1)), depois: pagas(mud, ate) };
  else if (mud) mudanca = { data: mud, antes: null, depois: null };
  return {
    ...p,
    mudancaPreco: mud,
    parcialShopee: p.parcialShopee || par,
    parcial: {
      ...novo,
      historico: Array.isArray(par.historico) ? par.historico.map(capar) : par.historico,
      ajuste: {
        estado,
        shopee: num(par.vendas),
        diretas: par.diretas != null ? num(par.diretas) : null,
        pagas: pg ? pg.un : null,
        // pedidos pagos que também aparecem no relatório de afiliados (cliente clicou nos dois)
        deAfiliado: pg && pg.afiliado > 0 ? Math.min(pg.afiliado, pg.un) : 0,
        pendentes: pend,
        pagoReal: pg ? pg.pago : null,
        lucroReal: pg ? pg.lucro : null,
        receitaShopee: par.receita != null ? num(par.receita) : null,
        mudanca,
      },
    },
  };
}

// Texto curto da diferença (Painel do anúncio, cartão do período).
export function textoAjusteAds(aj, roasShopee) {
  if (!aj) return null;
  if (aj.estado === "insuficiente") return "ROAS ajustado indisponível — importe os pedidos dessas datas (vale o número da Shopee por enquanto).";
  const base = `Shopee diz ${aj.shopee} venda${aj.shopee === 1 ? "" : "s"}${roasShopee != null ? ` (ROAS ${String(Math.round(roasShopee * 10) / 10).replace(".", ",")})` : ""}`;
  const partes = [];
  if (aj.diretas != null && aj.diretas < aj.shopee) partes.push(`${aj.diretas} do próprio produto`);
  partes.push(`${aj.pagas} paga${aj.pagas === 1 ? "" : "s"} deste anúncio no período`);
  return `${base} — conta não pagos, cancelados e outros produtos depois do clique · ${partes.join(" · ")}${aj.estado === "provisorio" ? ` · ${aj.pendentes} pedido${aj.pendentes === 1 ? "" : "s"} ainda sem pagamento (provisório)` : ""}`;
}

// C (31/10/2026): "Preço mudou em dd/mm (rampa): vendas antes R$ X · depois R$ Y".
export function textoMudancaPreco(aj) {
  const m = aj?.mudanca;
  if (!m?.data) return null;
  const [, mm, dd] = m.data.split("-");
  const med = (t) => (t && num(t.un) > 0 ? `R$ ${(num(t.pago) / num(t.un)).toFixed(2).replace(".", ",")} (${num(t.un)} paga${num(t.un) === 1 ? "" : "s"})` : "sem venda paga");
  if (!m.depois) return `Preço mudou em ${dd}/${mm} (rampa) — o Ads espera 7 dias pra decidir de novo.`;
  const conta = num(m.depois.un) >= MIN_PAGAS_REAL ? "o retorno já usa só as vendas depois da mudança" : `o retorno usa o período todo até ter ${MIN_PAGAS_REAL} vendas pagas depois dela`;
  return `Preço mudou em ${dd}/${mm} (rampa): vendas antes ${med(m.antes)} · depois ${med(m.depois)} — ${conta}.`;
}

// Preço e lucro REAIS por venda pras contas do Ads (01/11/2026): a média dos
// pedidos PAGOS do anúncio no período de Ads (o que o cliente pagou de verdade,
// com promo, cupom e o degrau da rampa de cada dia — subiu o degrau, as vendas
// novas já entram com o preço novo). Retorno = lucro dessas vendas ÷ gasto; o
// equilíbrio = preço médio ÷ lucro médio. Com menos de MIN_PAGAS_REAL vendas
// pagas (ou sem os pedidos) valem o preço e o lucro de hoje.
export const MIN_PAGAS_REAL = 3;
export function economiaRealAds(periodos, hoje, { preco, lucro }) {
  const lista = periodos || [];
  const p = periodoAtivo(lista, hoje) || [...lista].filter((x) => x?.parcial?.ajuste).sort((a, b) => String(b.inicio).localeCompare(String(a.inicio)))[0] || null;
  const aj = p?.parcial?.ajuste;
  if (!aj || aj.estado === "insuficiente" || !(num(aj.pagas) >= MIN_PAGAS_REAL) || !(num(aj.pagoReal) > 0)) return { precoAds: preco, lucroAds: lucro, economiaReal: null };
  // Depois de uma mudança de preço da rampa vale só o que vendeu desde ela
  // (com MIN_PAGAS_REAL pagas); até lá, o período todo.
  const dep = aj.mudanca?.depois;
  const usaDepois = dep && num(dep.un) >= MIN_PAGAS_REAL && num(dep.pago) > 0;
  const un = usaDepois ? num(dep.un) : num(aj.pagas);
  const precoReal = (usaDepois ? num(dep.pago) : num(aj.pagoReal)) / un;
  const lucroReal = (usaDepois ? num(dep.lucro) : num(aj.lucroReal)) / un;
  return { precoAds: precoReal, lucroAds: lucroReal, economiaReal: { pagas: un, preco: precoReal, lucro: lucroReal, precoHoje: preco, lucroHoje: lucro, desde: usaDepois ? aj.mudanca.data : String(p.inicio).slice(0, 10), ate: p.parcial.ate, desdeMudanca: !!usaDepois } };
}

// "Crescer de propósito" (01/11/2026, aprovado pelo Gustavo): EXCEÇÃO por
// anúncio — aceitar o Ads abaixo do equilíbrio por um tempo pra ganhar vendas,
// avaliações e posição. Guardado em preferencias_loja `ads:crescer` =
// { chave da linha: { desde, ate (desde + 14), limiteSemana (R$ de prejuízo
// aceito por semana), motivo } }. Enquanto vale: os avisos de reduzir/pausar
// viram "crescendo de propósito"; passou do limite da semana = Resolver; no
// 7º dia, aviso pra conferir. Vence sozinho em 14 dias (o "Surtiu efeito?"
// mostra o resultado). perdaSemana = −(lucro bruto − Ads) dos últimos 7 dias.
export const CRESCER_DIAS = 14;
const FREIOS_CRESCER = new Set(["reduzir", "pausar", "subir-meta", "queda-ads", "queda-ads-sinal", "inviavel-ativo", "voltar-efeito", "ads-prejuizo", "parou-ads", "confirmando"]);
export function estadoCrescer(cfg, hoje, perdaSemana = null) {
  if (!cfg?.desde) return null;
  const ate = cfg.ate || somarDiasIso(cfg.desde, CRESCER_DIAS);
  const dia = diasEntre(cfg.desde, hoje) + 1;
  const limite = num(cfg.limiteSemana);
  const passou = perdaSemana != null && limite > 0 && perdaSemana > limite;
  return { ...cfg, ate, dia, ativo: hoje <= ate, vencido: hoje > ate, limite, perdaSemana, passou, conferir: hoje <= ate && dia >= 7 };
}
export function aplicarCrescer(av, cr) {
  if (!av || !cr?.ativo || !av.ativo) return av;
  const perda = cr.perdaSemana != null ? (cr.perdaSemana > 0 ? `prejuízo de ${moeda(cr.perdaSemana)} nos últimos 7 dias` : `sem prejuízo nos últimos 7 dias`) : "prejuízo dos 7 dias ainda sem dado";
  if (cr.passou)
    return { ...av, chave: "crescer-limite", estado: "resolver", titulo: `Crescer de propósito passou do limite — ${moeda(cr.perdaSemana)} em 7 dias`, texto: `Você aceitou até ${moeda(cr.limite)} de prejuízo por semana${cr.motivo ? ` (${cr.motivo})` : ""}, e foi ${moeda(cr.perdaSemana)}. Volte 1 degrau no orçamento, suba a meta ou pause.${av.chave && FREIOS_CRESCER.has(av.chave) ? ` O app diz: ${av.titulo}.` : ""}`, crescer: cr, original: av };
  if (!FREIOS_CRESCER.has(av.chave)) return { ...av, crescer: cr };
  return { ...av, chave: "crescer", estado: "decisao", titulo: `Crescendo de propósito até ${dm(cr.ate)} · dia ${cr.dia} de ${CRESCER_DIAS}`, texto: `Sem o crescer de propósito o app diria: "${av.titulo}". Você escolheu aceitar até ${moeda(cr.limite)} de prejuízo por semana${cr.motivo ? ` (${cr.motivo})` : ""} — ${perda}.${cr.conferir ? " Já passou de 7 dias: confira o resultado no Painel do anúncio." : ""}`, crescer: cr, original: av };
}
