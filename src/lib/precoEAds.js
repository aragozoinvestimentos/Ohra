// Preço × Ads juntos (30/11/2026, aprovado pelo Gustavo — "uma métrica não deixa a
// outra subir"). Conta ÚNICA, PURA. Só reorganiza o que o Otimizar preço
// (otimizarPreco.js) e o Ads (ads.js) já decidem:
//  1) Teto da loja = referência: `anuncioSePaga` libera o aumento do anúncio que se
//     paga (retorno ≥ 1,3×, sobrou/dia do ANÚNCIO positivo e não caindo, 7 dias
//     medidos pelos pedidos) — a loja no vermelho não trava o anúncio que lucra.
//  2) "Anda quem tem espaço" (`combinarPrecoEAds`): os dois pedem subir e a amostra
//     é boa (≥ 15 vendas pagas desde a última mudança) → os dois JUNTOS na mesma
//     noite; o preço pede voltar → o Ads espera; depois de uma subida junta que
//     piorou, volta o SUSPEITO primeiro (vendas caíram = preço; vendas mantidas e
//     Ads/dia subiu mais que o lucro = Ads); emergência = volta os dois.
//  3) Relógio único: o preço mede a partir da ÚLTIMA mudança (dele ou do Ads) —
//     feito no estadoOtimizar com `adsMudouEm`; o Ads já esperava a mudança de preço.
export const RETORNO_SEGURO = 1.3;
export const DIAS_SE_PAGA = 7;
export const AMOSTRA_JUNTOS = 15;
export const JUNTOS_TOLERANCIA_DIAS = 1; // preço e Ads mudados com até 1 dia = "juntos"
export const QUEDA_VENDAS_PRECO = 0.9; // vendas/dia < 90% do antes = o suspeito é o preço

const num = (v) => Number(v) || 0;
const somarDias = (iso, n) => {
  const d = new Date(`${iso}T12:00:00`);
  d.setDate(d.getDate() + n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const dias = (a, b) => Math.round((new Date(`${b}T12:00:00`) - new Date(`${a}T12:00:00`)) / 864e5);
const brl = (v) => (Number(v) || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const um = (v) => (v == null ? "—" : (Math.round(v * 10) / 10).toLocaleString("pt-BR"));

/**
 * O anúncio se paga com o Ads? medir(de, ate) → { un, lucro, ads, adsDesconhecido };
 * ultimoDia = último dia coberto pelos pedidos importados. → { ok, motivo, sobrouDia, antesDia, retorno }
 */
export function anuncioSePaga({ retorno, medir, ultimoDia, minimo = RETORNO_SEGURO }) {
  if (retorno == null || retorno < minimo - 1e-9) return { ok: false, motivo: `retorno ${um(retorno)}× abaixo de ${um(minimo)}×`, retorno };
  if (!ultimoDia || !medir) return { ok: false, motivo: "pedidos importados não cobrem os últimos dias", retorno };
  const a = medir(somarDias(ultimoDia, -(DIAS_SE_PAGA - 1)), ultimoDia) || {};
  const b = medir(somarDias(ultimoDia, -(2 * DIAS_SE_PAGA - 1)), somarDias(ultimoDia, -DIAS_SE_PAGA)) || {};
  if (a.adsDesconhecido) return { ok: false, motivo: "falta o CSV do Ads desses dias", retorno };
  const sobrouDia = (num(a.lucro) - num(a.ads)) / DIAS_SE_PAGA;
  const antesDia = (num(b.lucro) - num(b.ads)) / DIAS_SE_PAGA;
  if (!(sobrouDia > 0)) return { ok: false, motivo: "depois do Ads não sobrou nada nos últimos 7 dias", retorno, sobrouDia, antesDia };
  // "Não caindo": até 10% abaixo dos 7 dias antes ainda conta (variação normal).
  if (antesDia > 0 && sobrouDia < antesDia * 0.9) return { ok: false, motivo: `o que sobra está caindo (${brl(sobrouDia)}/dia × ${brl(antesDia)}/dia antes)`, retorno, sobrouDia, antesDia };
  return { ok: true, retorno, sobrouDia, antesDia };
}

/** Orçamento e meta de antes do último ajuste que SUBIU o Ads (pra voltar o Ads). */
export function adsAntesDoUltimoAumento(periodo) {
  const ajs = (Array.isArray(periodo?.ajustes) ? periodo.ajustes : []).filter((a) => a && a.tipo !== "pausa" && a.tipo !== "volta" && a.tipo !== "revisei");
  let orc = num(periodo?.orcamento_diario);
  let meta = periodo?.meta_roas ?? null;
  let antes = null;
  for (const a of ajs) {
    const no = a.orcamento != null ? num(a.orcamento) : orc;
    const nm = a.meta != null && a.meta !== "" ? a.meta : meta;
    if (no > orc + 0.004) antes = { data: String(a.data || "").slice(0, 10), orcamento: orc, meta, para: no, metaPara: nm };
    orc = no;
    meta = nm;
  }
  return antes;
}

/** Última data em que o Ads foi REDUZIDO (o "voltar o Ads" depois de uma subida junta). */
function ultimaReducao(periodo) {
  let orc = num(periodo?.orcamento_diario);
  let d = null;
  for (const a of Array.isArray(periodo?.ajustes) ? periodo.ajustes : []) {
    if (!a || a.tipo === "pausa" || a.tipo === "volta" || a.tipo === "revisei") continue;
    const no = a.orcamento != null ? num(a.orcamento) : orc;
    if (no < orc - 0.004) d = String(a.data || "").slice(0, 10);
    orc = no;
  }
  return d;
}

/** Suspeito de uma piora depois de mexer nos dois: "preco" (as vendas caíram) | "ads". */
export function suspeitoDaPiora(med) {
  const vr = med?.vendasRazao;
  if (vr != null && vr < QUEDA_VENDAS_PRECO) return "preco";
  return "ads";
}

/**
 * Junta as duas decisões de UM anúncio. estado = estadoOtimizar (ou null);
 * av = avaliarAds; periodo = período de Ads ligado (av.ativo). → { av, estado, juntos, juntosEm, suspeito }
 */
export function combinarPrecoEAds({ av, estado, periodo = null }) {
  const out = { av, estado, juntos: null, juntosEm: null, suspeito: null };
  if (!av || !estado) return out;
  // A subida junta mais recente: o passo "subir" do preço e um aumento do Ads com até 1 dia.
  const precoEm = estado.med?.data || null;
  const aum = adsAntesDoUltimoAumento(periodo);
  const juntosEm = precoEm && aum?.data && Math.abs(dias(precoEm, aum.data)) <= JUNTOS_TOLERANCIA_DIAS ? (aum.data > precoEm ? aum.data : precoEm) : null;
  out.juntosEm = juntosEm;
  const precoSobe = estado.acao === "subir" && ["subir", "pronto"].includes(estado.chave);
  const amostra = estado.chave === "pronto" ? num(estado.inicial?.v14) : num(estado.med?.vendas);
  // 1) Os dois pedem subir + amostra boa → JUNTOS.
  if (precoSobe && av.chave === "aumentar" && amostra >= AMOSTRA_JUNTOS) {
    out.juntos = { novoPreco: estado.novo, passo: estado.passo, novoOrcamento: av.novoOrcamento ?? null, novaMeta: av.novaMeta ?? null, amostra };
    return out;
  }
  // 2) O preço pede voltar e o Ads pede subir → o Ads espera o preço.
  if (["voltar", "voltar-ja"].includes(estado.chave) && !juntosEm && av.chave === "aumentar") {
    out.av = { ...av, chave: "esperar-preco", estado: "decisao", titulo: "Espere o preço: ele pede pra voltar", texto: `O Ads está bom (${av.titulo.replace(/^Hoje à noite: /, "").toLowerCase()}), mas o Otimizar preço pede pra voltar um degrau. Acerte o preço primeiro; o Ads volta a ser avaliado junto, no mesmo dia.`, original: av };
    return out;
  }
  // 3) Depois de uma subida JUNTA que piorou: volta o suspeito primeiro.
  if (juntosEm && ["voltar", "voltar-ja"].includes(estado.chave)) {
    const reduziu = ultimaReducao(periodo);
    const adsJaVoltou = reduziu && reduziu >= juntosEm;
    const emerg = estado.chave === "voltar-ja";
    const sus = emerg ? "os dois" : suspeitoDaPiora(estado.med);
    out.suspeito = sus;
    const voltarAds = aum && !adsJaVoltou && (emerg || sus === "ads");
    if (voltarAds) {
      out.av = {
        ...av,
        chave: "voltar-efeito",
        estado: emerg ? "resolver" : "atencao",
        titulo: emerg ? `Voltar o Ads também: ${brl(aum.orcamento)}/dia` : `Voltar o Ads primeiro: ${brl(aum.orcamento)}/dia`,
        texto: emerg
          ? `Preço e Ads subiram juntos em ${dmTxt(juntosEm)} e o anúncio piorou muito (emergência). Volte os dois: o orçamento pra ${brl(aum.orcamento)}/dia${aum.meta ? ` e a meta pra ${um(aum.meta)}` : ""}.`
          : `Preço e Ads subiram juntos em ${dmTxt(juntosEm)} e o que sobra caiu, mas as vendas se mantiveram — o suspeito é o Ads (gastou mais sem trazer o lucro junto). Volte o orçamento pra ${brl(aum.orcamento)}/dia${aum.meta ? ` e a meta pra ${um(aum.meta)}` : ""}; o preço fica e o app mede de novo em 3 dias.`,
        novoOrcamento: aum.orcamento,
        novaMeta: aum.meta,
        juntos: true,
        original: av,
      };
    }
    // O preço espera o Ads voltar (a não ser na emergência ou se o suspeito é ele).
    if (!emerg && sus === "ads" && !adsJaVoltou)
      out.estado = { ...estado, chave: "aguardar", tipo: "decisao", acao: null, titulo: "Volte o Ads primeiro — o preço espera", texto: `As vendas se mantiveram depois da subida junta (${dmTxt(juntosEm)}): o suspeito é o Ads. Volte o Ads; o preço é medido de novo em 3 dias.`, original: estado };
  }
  return out;
}

const dmTxt = (iso) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}` : "");

/** Ads reduzido depois de uma subida junta (pra o preço medir de novo em 3 dias). */
export function adsVoltouDepoisDeJuntos(periodo, precoEm) {
  if (!precoEm) return null;
  const aum = adsAntesDoUltimoAumento(periodo);
  if (!aum?.data || Math.abs(dias(precoEm, aum.data)) > JUNTOS_TOLERANCIA_DIAS) return null;
  const r = ultimaReducao(periodo);
  return r && r >= aum.data ? r : null;
}
