// Depois da temporada — "Plano de janeiro" (13/12/2026, aprovado pela prévia). PURA.
// Quando um produto "só na época de…" está perto do fim da data dele (até 15 dias antes)
// ou acabou de passar (até 30 dias depois), mostra quanto do lucro vem dessa época, o que
// deve sobrar sem ela, o Ads de época ainda ligado e as próximas datas do calendário pra
// lançar produto. SÓ LÊ — os botões levam pras telas que gravam.
import { datasEscolhiveis, infoSazonal, nomeDaData, ocorrencias, quandoVendeDe, diasEntreIso } from "./calendario.js";
import { lucroDaLinha } from "./resumoLoja.js";
import { periodoLigado } from "./ads.js";

const num = (v) => Number(v) || 0;
export const JANELA_ANTES = 15;
export const JANELA_DEPOIS = 30;
// 75 dias (13/12/2026, Gustavo): lançar ~45 dias antes + ~15 pra bolar o produto = 60; o
// aviso aparece um pouco antes disso, sem lotar a tela com data longe.
export const PROXIMAS_DIAS = 75;
const somarDias = (iso, n) => {
  const d = new Date(`${iso}T12:00:00`);
  d.setDate(d.getDate() + n);
  return d.toISOString().slice(0, 10);
};

/**
 * → null (fora da janela) ou { evento: { chave, nome, data, passou, dias }, produtosEpoca [{ id, nome }],
 *   lucro30, lucroEpoca30, pctEpoca, semEpoca30, adsLigados [{ chave, nome, canal, orcamento }],
 *   proximas [{ chave, nome, data, dias, produtos (classificados pra ela) }], passos [{ quando, tipo, texto, ir }] }
 */
export function depoisDaTemporada({ produtos = [], pedidos = [], linhasAds, cal, hoje }) {
  const epoca = [];
  let evento = null;
  for (const p of produtos) {
    const q = quandoVendeDe(p);
    if (q?.tipo !== "epoca") continue;
    const info = infoSazonal(q, cal, hoje);
    if (!info) continue;
    epoca.push({ id: p.id, nome: p.nome, info });
    // fim da temporada perto: o evento em até 15 dias, ou passou há até 30
    const ant = info.anterior && diasEntreIso(info.anterior, hoje) <= JANELA_DEPOIS ? { data: info.anterior, passou: true, dias: diasEntreIso(info.anterior, hoje) } : null;
    const prox = info.diasAteEvento >= 0 && info.diasAteEvento <= JANELA_ANTES ? { data: info.evento, passou: false, dias: info.diasAteEvento } : null;
    const e = prox || ant;
    if (e && (!evento || e.data < evento.data)) evento = { chave: info.chave, nome: info.nome, ...e };
  }
  if (!evento) return null;
  const ids = new Set(epoca.filter((x) => x.info.chave === evento.chave || (x.info.proximo?.chave === evento.chave)).map((x) => x.id));
  const daEpoca = (l) => {
    const it = l.item;
    if (!it) return false;
    if (it.produtoId) return ids.has(it.produtoId);
    if (String(it.id || "").startsWith("p:")) return ids.has(it.id.slice(2));
    return (it.componentes || []).some((c) => ids.has(c.produtoId));
  };
  const de30 = somarDias(hoje, -29);
  let lucro30 = 0;
  let lucroEpoca30 = 0;
  for (const l of pedidos) {
    if (!l.valido) continue;
    const d = String(l.data).slice(0, 10);
    if (d < de30 || d > hoje) continue;
    const v = lucroDaLinha(l);
    lucro30 += v;
    if (daEpoca(l)) lucroEpoca30 += v;
  }
  const adsLigados = (linhasAds?.linhas || [])
    .filter((l) => l.sazonal && (l.periodos || []).some((p) => periodoLigado(p, hoje)))
    .map((l) => {
      const p = (l.periodos || []).find((x) => periodoLigado(x, hoje));
      return { chave: l.chave, nome: l.item?.nome || l.nome || "anúncio", canal: l.canal, orcamento: num(p?.orcamento_diario) };
    });
  // próximas datas do calendário da loja (sem a que está acabando)
  const proximas = [];
  for (const d of datasEscolhiveis(cal)) {
    if (d.chave === evento.chave) continue;
    const { prox } = ocorrencias(d.chave, cal, hoje);
    if (!prox) continue;
    const dias = diasEntreIso(hoje, prox);
    if (dias < 0 || dias > PROXIMAS_DIAS) continue;
    const prods = produtos.filter((p) => (quandoVendeDe(p)?.datas || []).includes(d.chave)).map((p) => p.nome);
    proximas.push({ chave: d.chave, nome: nomeDaData(d.chave, cal), data: prox, dias, produtos: prods });
  }
  proximas.sort((a, b) => a.data.localeCompare(b.data));
  const semEpoca30 = lucro30 - lucroEpoca30;
  const passos = [];
  if (adsLigados.length)
    passos.push({ quando: evento.passou ? "agora" : `até ${evento.data.slice(8, 10)}/${evento.data.slice(5, 7)}`, tipo: "ads", texto: `Pausar o Ads de ${evento.nome}: ${adsLigados.map((a) => a.nome).join(", ")} (R$ ${adsLigados.reduce((s, a) => s + a.orcamento, 0).toFixed(2).replace(".", ",")}/dia)`, ir: { aba: "crescimento", pedido: { sub: "ads" } } });
  passos.push({ quando: evento.passou ? "agora" : `depois de ${evento.data.slice(8, 10)}/${evento.data.slice(5, 7)}`, tipo: "preco", texto: `Entressafra: a rampa dos produtos de ${evento.nome} desce sozinha se o lucro cair — confira no Preço dinâmico`, ir: { aba: "crescimento", pedido: { sub: "rampa" } } });
  for (const px of proximas.slice(0, 3)) {
    const lancar = somarDias(px.data, -45);
    passos.push({
      quando: lancar <= hoje ? "já" : `até ${lancar.slice(8, 10)}/${lancar.slice(5, 7)}`,
      tipo: "lancar",
      texto: px.produtos.length ? `${px.nome} (${px.data.slice(8, 10)}/${px.data.slice(5, 7)}): você tem ${px.produtos.length} produto${px.produtos.length === 1 ? "" : "s"} pra ela — revise anúncio e estoque` : `${px.nome} (${px.data.slice(8, 10)}/${px.data.slice(5, 7)}): nenhum produto marcado pra essa data — lance algo ~45 dias antes`,
      ir: { aba: "cadastros", pedido: null },
    });
  }
  return {
    evento,
    produtosEpoca: epoca.filter((x) => ids.has(x.id)).map(({ id, nome }) => ({ id, nome })),
    lucro30,
    lucroEpoca30,
    pctEpoca: lucro30 > 0 ? lucroEpoca30 / lucro30 : null,
    semEpoca30,
    adsLigados,
    proximas,
    passos,
  };
}

/** Aviso do Início (um só): depois da temporada, quando a época pesa ≥ 20% do lucro ou o Ads de época está ligado. */
export function avisoDepoisTemporada(dt) {
  if (!dt) return null;
  const pesa = dt.pctEpoca != null && dt.pctEpoca >= 0.2;
  if (!pesa && !dt.adsLigados.length) return null;
  const quando = dt.evento.passou ? `${dt.evento.nome} passou` : `${dt.evento.nome} em ${dt.evento.dias} dia${dt.evento.dias === 1 ? "" : "s"}`;
  return {
    id: `temporada-fim|${dt.evento.chave}|${dt.evento.data}`,
    grupo: dt.adsLigados.length && dt.evento.passou ? "atencao" : "oportunidade",
    ordem: 4,
    tom: dt.adsLigados.length && dt.evento.passou ? "warn" : "good",
    titulo: `Depois de ${dt.evento.nome}: planeje o próximo mês`,
    texto: `${quando} — ${dt.pctEpoca != null ? `${Math.round(dt.pctEpoca * 100)}% do lucro dos últimos 30 dias veio de produto de época` : "produtos de época"}${dt.adsLigados.length ? ` · ${dt.adsLigados.length} Ads de época ligado${dt.adsLigados.length === 1 ? "" : "s"}` : ""}`,
    ir: { aba: "crescimento", pedido: { sub: "hoje" } },
    rotulo: "Ver o plano",
  };
}
