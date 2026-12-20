import { contagemPendente, segundaDe } from "./revenda.js";
// Início — SÓ LÊ. Nenhuma regra de decisão nova: cada pendência vem da aba que
// decide (alertaDe/estrategia.js, estadoRampa/diagnosticoAnuncio/alvo mudou,
// linhasAnunciar, sugestoesAfiliado, pareceAtracaoDe,
// resumoCaixa) e só é agrupada/ordenada aqui. O botão leva pra aba que decide.

import { pendenciasDeTarefas } from "./tarefas.js";
import { estadoSugestaoAfiliado } from "./estados.js";
import { andamentoAtrasado, periodoLigado, valoresAtuais } from "./ads.js";
import { efeitoVisivel } from "./efeito.js";
import { precisaRecarregar } from "./saldoAds.js";

const brl = (v) => (Number(v) || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const diaMes = (iso) => String(iso || "").slice(0, 10).split("-").reverse().slice(0, 2).join("/");
import { textoPrazo } from "./manutencao.js";
const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;

export const GRUPOS_PENDENCIA = [
  // Grupos seguem a regra única de cores: Resolver = só vermelho (prejuízo,
  // conta vencida, teste com cliques sem venda, tarefa vencida); Atenção e
  // rotina = âmbar + neutros; Oportunidades = verde.
  { chave: "resolver", titulo: "Resolver" },
  { chave: "rotina", titulo: "Atenção e rotina" },
  { chave: "oportunidade", titulo: "Oportunidades" },
];

// → [{ id, grupo, ordem, tom, titulo, texto, ir: { aba, pedido }, rotulo }]
// Áreas do filtro do "Pra fazer" (pela aba pra onde o aviso leva). Os
// urgentes (grupo Resolver) aparecem SEMPRE, com qualquer filtro.
export const AREAS_PENDENCIA = [
  { chave: "preco", rotulo: "Preço e anúncio" },
  { chave: "crescimento", rotulo: "Crescimento" },
  { chave: "ads", rotulo: "Ads" },
  { chave: "afiliados", rotulo: "Afiliados" },
  { chave: "dinheiro", rotulo: "Dinheiro" },
  { chave: "producao", rotulo: "Produção" },
  { chave: "tarefas", rotulo: "Minhas tarefas" },
  { chave: "outros", rotulo: "Outros" },
];
const ABAS_PRECO = ["historico", "publicar", "avulso", "canal", "quantidade", "ficha", "lancamento", "comparativo", "cadastros"];
export function areaPendencia(p) {
  if (p.tarefa) return "tarefas";
  const aba = p.ir?.aba;
  if (aba === "crescimento") return p.ir.pedido?.sub === "ads" ? "ads" : p.ir.pedido?.sub === "afiliados" ? "afiliados" : "crescimento";
  if (aba === "promocoes") return "crescimento";
  if (ABAS_PRECO.includes(aba)) return "preco";
  if (aba === "caixa" || aba === "metas" || aba === "analise") return "dinheiro";
  if (["farm", "registro", "otimizacao", "producao"].includes(aba)) return "producao";
  return "outros";
}

// ---- Quanto vale cada aviso em R$ (prévia aprovada em 24/10/2026: o topo do
// Início mostra "as 3 coisas que mais valem dinheiro hoje"). Estimativa simples,
// por semana; aviso sem valor conhecido usa um peso pelo grupo (VALOR_GRUPO).
export const VALOR_GRUPO = { resolver: 30, oportunidade: 8, rotina: 5 };
function valorAds(l, hoje) {
  const orc = (l.periodos || []).filter((p) => periodoLigado(p, hoje)).reduce((t, p) => t + Number(p.orcamento_diario || 0), 0);
  const semana = orc * 7;
  const av = l.av || {};
  const ret = av.numeros?.retorno != null ? Number(av.numeros.retorno) : null;
  // aumentar: o lucro a mais com +20% no orçamento
  if (av.chave === "aumentar") return ret > 1 ? semana * 0.2 * (ret - 1) : null;
  if (!(semana > 0)) return null;
  // sem venda nenhuma = o gasto inteiro está indo embora; com retorno conhecido = o que se perde
  if (ret != null && isFinite(ret)) return semana * Math.max(0, 1 - ret) || null;
  return semana;
}
function valorSubir(est) {
  if (!est?.lucroEm || !(est.lucroSemana > 0)) return null;
  const novo = est.sugestao?.saltos === 2 ? est.degraus?.[est.i + 2] : est.proximo;
  const a = est.lucroEm(est.preco);
  const b = novo ? est.lucroEm(novo) : null;
  return a > 0 && b > a ? est.lucroSemana * (b / a - 1) : null;
}
/** Nota de um aviso pra ordenar "o que mais vale": o valor em R$ ou o peso do grupo. */
export const notaDoAviso = (p) => (p.grupo === "resolver" ? Math.max(p.valor || 0, VALOR_GRUPO.resolver) : p.valor > 0 ? p.valor : VALOR_GRUPO[p.grupo] ?? 3);

export function montarPendencias({
  precosAlerta = [], // [{ item, canal, al }] anunciados com al.tipo prejuizo | abaixo-minimo (alertaDe)
  caixa = null, // resumoCaixa (fluxoCaixa.js)
  rampas = [], // linhas do Crescimento ({ r, produto, canal, est })
  anunciosAtualizar = [], // [{ item, canal, x }] linhasAnunciar: mudou e já marcado feito antes
  promosAcima = [], // [{ item, canal, x }] desconto acima do que a plataforma aceita (limitePromo.js)
  afSugestoes = [], // sugestoesAfiliado: só as dos parceiros ("amostra|…", "divulgou|…")
  afLoja = [], // comissão da loja (comissaoLoja.js → avisosComissaoLoja), já no formato de pendência
  atracao = [], // [{ item, canal }] pareceAtracaoDe
  tarefas = [], // tarefas manuais (schema v42)
  ads = null, // useCrescimento().linhasAds (lib/ads.js) — só períodos ligados + teto da loja
  farm = null, // { alteracoes (farm_alteracoes não revisadas), desgaste (avisosDesgaste) } — Minha farm (v47)
  campanha = null, // próxima campanha da plataforma (calendario.js → proximaCampanha)
  temporadas = [], // [{ produto, info }] lembrete da temporada (calendario.js → infoSazonal().lembrete)
  revisoes = [], // [{ item, canal, motivos }] venda direta: preço velho ou custo subiu (revisarPreco.js)
  adsSazonal = [], // [{ chave, item, canal, aviso }] fases do Ads sazonal (ads.js → avisoAdsSazonal)
  importacoes = null, // { disponivel, lista, plataformas: [{ id, nome }] } — central da aba Análise (v55)
  saldoDeAds = null, // saldoAds (lib/saldoAds.js): recargas − gasto dos CSVs
  campanhasAvisos = [], // campanhas do TikTok sem espaço pro cupom da live (campanhas.js → avisosCampanhas), já no formato de pendência
  cupomRuins = [], // [{ item, canal, lucro, estado }] cupom ativo da loja deixando anúncio no prejuízo/abaixo (cupomLoja.js)
  diagnosticos = [], // [{ l (montarAnuncios), d (lib/diagnostico.js) }] — só atenção/oportunidade
  vendasSemana = () => 0, // (itemId, canalId) → unidades por semana (pedidos de 4 semanas) — pro valor em R$ do aviso
  revisarME = false, // regime mudou de MEI pra Simples e ainda não foi revisado
  estoque = [], // useEstoque().linhas (revenda, v66) — repor / zerado / negativo
  contagensEstoque = {}, // preferencias_loja estoque:contagens — contagem da semana do estoque pronto
  limiteMei = null, // lib/revenda.js limiteMei() — só com regime MEI
  medalhas = null, // useMedalhas().andamento (lib/medalhas.js) — reta final do mês
  falhasAltas = [], // lib/acertos.js avisosFalhaAlta — produto falhando acima da reserva
  hoje = "",
}) {
  const out = [];
  const add = (p) => out.push(p);
  for (const a of falhasAltas || []) add(a);

  // ---- Metas com medalhas (07/12/2026): reta final, a próxima medalha está perto ----
  if (medalhas?.reta)
    add({
      id: `meta|reta|${medalhas.mes}|${medalhas.reta.niv.k}`,
      grupo: "oportunidade",
      ordem: 2,
      tom: "good",
      titulo: `Reta final: faltam ${brl(medalhas.reta.falta)} pro ${medalhas.reta.niv.n}`,
      texto: `${brl(medalhas.reta.porDia)} por dia até o fim do mês`,
      valor: 8,
      ir: { aba: "metas" },
      rotulo: "Ver metas",
    });

  // ---- Revenda (v66): estoque a repor / negativo e o limite do MEI ----
  for (const l of estoque) {
    const t = l.sit?.tipo;
    if (!["repor", "zerado", "negativo"].includes(t)) continue;
    add({
      id: `estoque|${l.produto.id}`,
      grupo: "rotina",
      ordem: 3,
      tom: "warn",
      titulo: `${l.produto.nome}: ${t === "negativo" ? "estoque negativo" : t === "zerado" ? "estoque acabou" : l.fabricado ? "imprimir pro estoque" : "repor o estoque"}`,
      texto: l.sit.texto,
      valor: t === "negativo" ? 0 : Math.round((l.est.porDia || 0) * 7 * (Number(l.produto.custo_producao) || 0) * 0.5),
      ir: { aba: "estoque", pedido: { sub: t === "negativo" ? "inventario" : "estoque" } },
      rotulo: t === "negativo" ? "Conferir (inventário)" : "Ver estoque",
    });
  }
  // Contagem da semana do estoque pronto (05/12/2026): a entrada dos impressos vem da contagem.
  const semContar = contagemPendente({ linhas: estoque, contagens: contagensEstoque, hoje });
  if (semContar.length)
    add({
      id: `estoque|contagem|${segundaDe(hoje)}`,
      grupo: "rotina",
      ordem: 3,
      tom: "warn",
      titulo: `Contagem da semana do estoque pronto — ${semContar.length} ${semContar.length === 1 ? "produto" : "produtos"}`,
      texto: `conte o que tem pronto na prateleira (uns 5 min): ${semContar.slice(0, 3).map((x) => x.l.produto.nome).join(", ")}${semContar.length > 3 ? ` +${semContar.length - 3}` : ""} — o app deduz quanto você imprimiu`,
      ir: { aba: "estoque", pedido: { sub: "inventario" } },
      rotulo: "Contar agora",
    });
  // produtos de revenda criados pela nota com cadastro incompleto (SKU, peso, preço, NCM)
  const incompletos = estoque.filter((l) => l.faltas?.length);
  if (incompletos.length)
    add({
      id: "revenda|completar",
      grupo: "rotina",
      ordem: 4,
      tom: "warn",
      titulo: `Completar o cadastro de ${incompletos.length} ${incompletos.length === 1 ? "produto" : "produtos"} de revenda`,
      texto: incompletos.slice(0, 3).map((l) => `${l.produto.nome} (falta ${l.faltas.join(", ")})`).join(" · ") + (incompletos.length > 3 ? ` · +${incompletos.length - 3}` : ""),
      ir: { aba: "estoque", pedido: { sub: "estoque" } },
      rotulo: "Ver a lista",
    });
  if (revisarME)
    add({
      id: "me|revisar",
      grupo: "rotina",
      ordem: 3,
      tom: "warn",
      titulo: "Virou ME: revisar os impostos da loja",
      texto: "anexos, imposto dos marketplaces, conta fixa do DAS MEI e faturamento de 12 meses — lista na aba Fiscal",
      ir: { aba: "fiscal", pedido: null },
      rotulo: "Ver a lista",
    });
  if (limiteMei?.atencao)
    add({
      id: "mei|limite",
      grupo: "rotina",
      ordem: 4,
      tom: "warn",
      titulo: `Limite do MEI: ${Math.round(limiteMei.pct * 100)}% do ano já faturado`,
      texto: limiteMei.passaEm ? `no ritmo atual passa do limite por volta de ${limiteMei.passaEm.slice(8, 10)}/${limiteMei.passaEm.slice(5, 7)} — converse com o contador sobre virar ME` : "acompanhe o faturamento até o fim do ano",
      ir: { aba: "regras", pedido: null },
      rotulo: "Ver impostos da loja",
    });

  // ---- Diagnóstico comercial (24/10/2026): um aviso por diagnóstico que pede ação ----
  for (const { l, d } of diagnosticos)
    add({
      id: `diag|${d.chave}|${l.chave}`,
      grupo: d.estado === "oportunidade" ? "oportunidade" : "rotina",
      ordem: 3,
      tom: d.estado === "oportunidade" ? "good" : "warn",
      titulo: `${l.nome}: ${d.titulo.charAt(0).toLowerCase()}${d.titulo.slice(1)}`,
      texto: `${l.canal.nome} · ${d.evidencia.filter(Boolean)[0] || ""} — ${d.acao}`,
      ir: { aba: "anuncio", pedido: { itemId: l.itemId, canalId: l.canal.id, aba: "resumo" } },
      rotulo: "Ver diagnóstico",
    });

  // ---- Minha farm: UM item pro custo que subiu (vermelho se algo ficou abaixo do mínimo) ----
  const altFarm = (farm?.alteracoes || []).filter((a) => !a.revisado);
  if (altFarm.length) {
    const prods = new Map();
    for (const a of altFarm) for (const x of Array.isArray(a.produtos) ? a.produtos : []) prods.set(`${x.id}|${x.canal_id}`, x);
    const lista = [...prods.values()];
    const grave = lista.some((x) => x.motivo === "prejuízo" || x.motivo === "abaixo do mínimo");
    const nItens = new Set(lista.map((x) => x.id)).size;
    add({
      id: "farm|custo",
      grupo: grave ? "resolver" : "rotina",
      ordem: 0,
      tom: grave ? "bad" : "warn",
      titulo: `Custo da farm subiu — ${plural(nItens, "produto", "produtos")} pra reajustar`,
      texto: grave ? "algum ficou abaixo do mínimo — ajuste pelo desconto da promoção" : "o lucro caiu bastante — confira e ajuste pela promoção se precisar",
      ir: { aba: "farm", pedido: { alteracoes: true } },
      rotulo: "Ver produtos",
    });
  }

  // ---- Venda direta (Orgânico): vale revisar o preço? (tempo ou custo) ----
  for (const r of revisoes) {
    const { item, canal, motivos } = r;
    add({
      id: `revisar|${item.id}|${canal.id}`,
      grupo: "rotina",
      ordem: 4,
      tom: "warn",
      titulo: `${item.nome}: vale revisar o preço?`,
      texto: `${canal.nome} · ${motivos.map((m) => m.texto).join(" · ")}`,
      ir: { aba: "historico", pedido: { busca: item.nome } },
      rotulo: "Ver em Produtos precificados",
      revisado: r,
    });
  }

  // ---- Ads sazonal: virada de fase (Aquecer/Ajustar/Alavancar/Corte) e andamento ----
  for (const x of adsSazonal)
    add({
      id: `ads-saz|${x.chave}|${x.aviso.id}`,
      grupo: x.aviso.grupo || "rotina",
      ordem: 2,
      tom: x.aviso.grupo === "oportunidade" ? "good" : "warn",
      titulo: `${x.item.nome}: ${x.aviso.titulo}`,
      texto: `${x.canal.nome} · ${x.aviso.texto}`,
      ir: { aba: "crescimento", pedido: { sub: "ads" } },
      rotulo: "Ver em Ads",
    });

  // ---- Resolver ----
  for (const { item, canal, al } of precosAlerta.filter((a) => a.al?.tipo === "prejuizo"))
    add({
      valor: Math.abs(Number(al.agora?.lucro ?? al.linha?.lucro) || 0) * vendasSemana(item.id, canal.id) || null,
      id: `prejuizo|${item.id}|${canal.id}`,
      grupo: "resolver",
      ordem: 1,
      tom: "bad",
      titulo: `${item.nome}: dando prejuízo`,
      texto: `${canal.nome} · cada venda no preço salvo perde dinheiro${al.discreto ? " (explicado pela estratégia)" : ""}`,
      ir: { aba: "historico", pedido: { busca: item.nome } },
      rotulo: "Ver em Produtos precificados",
    });
  for (const { item, canal, al } of precosAlerta.filter((a) => a.al?.tipo === "abaixo-minimo"))
    add({
      valor: al.minimo != null && al.linha?.preco != null ? Math.max(0, Number(al.minimo) - Number(al.linha.preco)) * vendasSemana(item.id, canal.id) || null : null,
      id: `minimo|${item.id}|${canal.id}`,
      grupo: "rotina",
      ordem: 0,
      tom: "warn",
      titulo: `${item.nome}: abaixo do mínimo`,
      texto: `${canal.nome} · se é de propósito, marque a estratégia lá e o aviso some`,
      ir: { aba: "historico", pedido: { busca: item.nome } },
      rotulo: "Ver em Produtos precificados",
    });
  if (caixa?.atrasados?.length) {
    const pagar = caixa.atrasados.filter((l) => l.tipo === "saida").reduce((s, l) => s + Number(l.valor || 0), 0);
    const receber = caixa.atrasados.filter((l) => l.tipo === "entrada").reduce((s, l) => s + Number(l.valor || 0), 0);
    add({
      valor: pagar + receber,
      id: "caixa|atrasados",
      grupo: pagar > 0 ? "resolver" : "rotina",
      ordem: 3,
      tom: pagar > 0 ? "bad" : "warn",
      titulo: `${plural(caixa.atrasados.length, "conta atrasada", "contas atrasadas")}`,
      texto: [pagar > 0 ? `a pagar ${brl(pagar)}` : null, receber > 0 ? `a receber ${brl(receber)}` : null].filter(Boolean).join(" · ") + ` · desde ${diaMes(caixa.atrasados[0].data_prevista)}`,
      ir: { aba: "caixa" },
      rotulo: "Abrir Fluxo de Caixa",
    });
  }
  for (const l of rampas) {
    const a = l.est.anuncio;
    if (!a) continue;
    const teste = a.motivo === "teste";
    add({
      id: `anuncio|${l.r.id}`,
      grupo: teste ? "resolver" : "rotina",
      ordem: teste ? 4 : 0,
      tom: teste ? "bad" : "warn",
      titulo: `${l.produto.nome}: ${teste ? "teste com cliques sem venda" : "revisar anúncio"}`,
      texto: `${l.canal.nome} · ${a.titulo} — começar por: ${String(a.porOnde || "").toLowerCase()}`,
      ir: { aba: "crescimento", pedido: { sub: "rampa", rampaId: l.r.id } },
      rotulo: "Abrir no Crescimento",
    });
  }

  // Rampa: voltar (lucro caiu), descer na entressafra e atrasado no cronograma
  // sazonal — decididos em lib/rampa.js (estadoRampa().sugestao).
  for (const l of rampas) {
    const sg = l.est.sugestao;
    if (!sg || !["voltar", "descer", "atrasado", "sem-venda"].includes(sg.chave)) continue;
    // produto parado SEM gastar nada não é aviso (prévia aprovada em 24/10/2026): vai pro
    // relatório Produtos parados; com Ads ligado é dinheiro saindo → continua aqui
    if (sg.chave === "sem-venda" && !l.ctx?.adsAtivo) continue;
    const textos = {
      voltar: [`${l.produto.nome}: voltar degrau`, `${l.canal.nome} · o preço novo derrubou o lucro por 2 semanas — preço da promoção ${brl(l.est.preco)} → ${brl(l.est.degraus?.[Math.max(0, (l.est.i ?? 1) - (l.est.sugestao?.saltos || 1))])}`],
      "sem-venda": [`${l.produto.nome}: ${l.est.semVenda?.dias || 7} dias sem venda`, `${l.canal.nome} · confira se o anúncio aparece na busca, o preço e a foto de capa`],
      descer: [`${l.produto.nome}: descer o preço (entressafra)`, `${l.canal.nome} · ${brl(l.est.preco)} → ${brl(sg.preco)} — a temporada passou`],
      atrasado: [`${l.produto.nome}: atrasado no cronograma`, `${l.canal.nome} · ${l.est.sazonal?.nome || "temporada"}: no alvo até ${String(l.est.sazonal?.limite || "").slice(8, 10)}/${String(l.est.sazonal?.limite || "").slice(5, 7)}`],
    }[sg.chave];
    add({ id: `rampa-${sg.chave}|${l.r.id}`, grupo: "rotina", ordem: 1, tom: "warn", titulo: textos[0], texto: textos[1], ir: { aba: "crescimento", pedido: { sub: "rampa", rampaId: l.r.id } }, rotulo: "Abrir no Crescimento" });
  }
  // Mais avisos da Rampa (todos decididos em lib/rampa.js; aqui só lê).
  const irRampa = (l) => ({ aba: "crescimento", pedido: { sub: "rampa", rampaId: l.r.id } });
  for (const l of rampas) {
    const e = l.est;
    const c = e.lucroCheck;
    if (e.sugestao?.chave === "segurar" && c?.status === "sinaliza" && c.ultima)
      add({
        id: `lucro-menos|${l.r.id}`,
        grupo: "rotina",
        ordem: 2,
        tom: "warn",
        titulo: `${l.produto.nome}: ${c.ultima.ruim ? "semana abaixo depois de subir" : `lucrando ${Math.round((1 - c.ultima.pct) * 100)}% menos que antes`}`,
        texto: `${l.canal.nome} · ${brl(c.de)} → ${brl(c.para)} — veja o “Vale a pena?”`,
        ir: irRampa(l),
        rotulo: "Abrir no Crescimento",
      });
    if (e.alertaNota)
      add({ id: `nota|${l.r.id}`, grupo: "rotina", ordem: 1, tom: "warn", titulo: `${l.produto.nome}: nota ${String(e.nota).replace(".", ",")}`, texto: `${l.canal.nome} · abaixo do alerta — revise o produto/entrega antes de subir o preço`, ir: irRampa(l), rotulo: "Abrir no Crescimento" });
    if (e.teste?.status === "recomendado")
      add({ id: `teste-rec|${l.r.id}`, grupo: "rotina", ordem: 3, tom: "warn", titulo: `${l.produto.nome}: teste de lançamento recomendado`, texto: `${l.canal.nome} · poucas vendas no orgânico — Ads com orçamento fechado (${brl(e.teste.orcSugerido)}) ou pular`, ir: irRampa(l), rotulo: "Abrir no Crescimento" });
    const sk = e.sugestao?.chave;
    if (sk === "testar-acima")
      add({ id: `acima|${l.r.id}`, grupo: "oportunidade", ordem: 2, tom: "good", titulo: `${l.produto.nome}: dá pra testar acima do alvo`, texto: `${l.canal.nome} · ${brl(e.alvo)} → ${brl(e.acima?.prox)} (teste controlado)`, ir: irRampa(l), rotulo: "Abrir no Crescimento" });
    if (sk === "acima-aprovado")
      add({ id: `acima-ok|${l.r.id}`, grupo: "oportunidade", ordem: 1, tom: "good", titulo: `${l.produto.nome}: teste acima do alvo aprovado`, texto: `${l.canal.nome} · lucrou mais a ${brl(e.preco)} — atualize o preço salvo`, ir: irRampa(l), rotulo: "Abrir no Crescimento" });
    if (sk === "acima-voltar")
      add({ id: `acima-volta|${l.r.id}`, grupo: "rotina", ordem: 1, tom: "warn", titulo: `${l.produto.nome}: voltar ao alvo`, texto: `${l.canal.nome} · o teste a ${brl(e.preco)} lucrou menos que no alvo (${brl(e.alvo)})`, ir: irRampa(l), rotulo: "Abrir no Crescimento" });
  }
  // Campanha da plataforma chegando (7 dias): conferir preços de campanha.
  if (campanha && campanha.dias >= 0 && campanha.dias <= 7)
    add({
      id: `campanha|${campanha.chave}|${campanha.data}`,
      grupo: "rotina",
      ordem: 4,
      tom: "warn",
      titulo: `Campanha ${campanha.nome} ${campanha.dias === 0 ? "hoje" : `em ${campanha.dias} dia${campanha.dias === 1 ? "" : "s"}`}`,
      texto: "a plataforma costuma pedir preço abaixo do menor dos últimos 30 dias — confira em Promoções",
      ir: { aba: "promocoes" },
      rotulo: "Abrir Promoções",
    });

  // Temporada chegando (60 dias antes da data): revisar anúncio e estoque.
  for (const { produto, info } of temporadas) {
    const lb = info.lembrete;
    const dias = lb.evento && hoje ? Math.round((new Date(`${lb.evento}T12:00:00`) - new Date(`${hoje}T12:00:00`)) / 86400000) : null;
    add({
      id: `temporada|${produto.id}|${lb.chave}|${lb.evento}`,
      grupo: "rotina",
      ordem: 3,
      tom: "warn",
      titulo: `${produto.nome}: ${lb.nome} em ${dias} dias`,
      texto: info.tipo === "epoca" ? `temporada começando — no alvo até ${lb.limite.slice(8, 10)}/${lb.limite.slice(5, 7)}; revise anúncio e estoque` : "pico de vendas chegando — revise anúncio e estoque",
      ir: { aba: "crescimento", pedido: { sub: "rampa" } },
      rotulo: "Abrir no Crescimento",
    });
  }

  // ---- Ads (decisão em lib/ads.js; aqui só lê) ----
  const irAds = { aba: "crescimento", pedido: { sub: "ads" } };
  // GMV Max da Loja — arquivo próprio (gmvLoja.js decide; aqui só lê).
  const gmv = ads?.lojaLinha?.gmv;
  if (gmv) {
    const irLoja = { aba: "crescimento", pedido: { sub: "ads", adsChave: ads.lojaLinha.chave } };
    const dmI = (iso) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
    for (const f of gmv.furos || [])
      add({ id: `gmv-furo|${f.de}|${f.ate}`, grupo: "rotina", ordem: 3, tom: "warn", titulo: `GMV Max da Loja: ${f.de === f.ate ? `falta o dia ${dmI(f.de)}` : `faltam os dias ${dmI(f.de)} a ${dmI(f.ate)}`}`, texto: "exporte esse período na Shopee e envie em Importar dados → GMV Max da Loja (soma sem duplicar)", ir: { aba: "importar" }, rotulo: "Abrir a importação" });
    for (const p of (gmv.produtos || []).filter((x) => x.aviso)) {
      const nome = p.ligado?.nome || p.nome.slice(0, 40).trim();
      add({ id: `gmv|${p.id}|${p.aviso.tipo}`, grupo: p.aviso.estado === "oportunidade" ? "oportunidade" : "rotina", ordem: 3, tom: p.aviso.estado === "oportunidade" ? "good" : "warn", titulo: `${nome}: ${p.aviso.titulo}`, texto: `Shopee · GMV Max da Loja · ${p.aviso.texto}`, ir: irLoja, rotulo: "Ver no Ads" });
    }
  }
  // Ciclo do Ads (29/11/2026, lib/cicloAds.js decide): dia de pausar / dia de religar.
  {
    const ci = ads?.ciclo;
    const dmC = (iso) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}` : "");
    if (ci?.ativo && ci.fase === "pausar")
      add({ id: `ciclo|pausar|${ci.mes}`, grupo: "rotina", ordem: 0, tom: "warn", titulo: `Ciclo do Ads: pausar os Ads hoje (${ci.aPausar.length})`, texto: `Pausa do fim do mês até ${dmC(ci.religar)} — pause na Shopee e marque na lista. A GMV Max da Loja continua ligada.`, ir: { aba: "crescimento", pedido: { sub: "ads" } }, rotulo: "Abrir no Ads", cicloAds: true });
    if (ci?.ativo && ci.fase === "religar")
      add({ id: `ciclo|religar|${ci.mes}`, grupo: "rotina", ordem: 0, tom: "warn", titulo: `Ciclo do Ads: religar os Ads hoje (${ci.faltaReligar.length})`, texto: `Religue na Shopee os mesmos que você pausou em ${dmC(ci.pausar)} e marque na lista — a conferência recomeça do zero.`, ir: { aba: "crescimento", pedido: { sub: "ads" } }, rotulo: "Abrir no Ads", cicloAds: true });
  }
  // Anúncio limitado pela plataforma (22/11/2026, lib/anuncioLimitado.js decide): a
  // pergunta quando o app desconfia, e UM aviso enquanto estiver marcado (os outros
  // avisos do anúncio saem — o Inicio.jsx esconde).
  for (const l of ads?.linhas || []) {
    const lm = l.limitado;
    if (!lm) continue;
    const dmL = (iso) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}` : "");
    const irP = { aba: "anuncio", pedido: { itemId: l.item.id, canalId: l.canal.id, aba: "resumo" } };
    if (lm.ativo)
      add({
        id: `limitado|${l.chave}|${lm.ativo.desde}`,
        grupo: "rotina",
        ordem: 1,
        tom: "warn",
        titulo: `${l.item.nome}: limitado pela plataforma desde ${dmL(lm.ativo.desde)}`,
        texto: `${l.canal.nome} · preço e Ads em espera${lm.voltou ? " — o Ads voltou a gastar: parece que voltou ao normal" : lm.conferir ? " — já faz 7 dias: ainda está limitado?" : ""}`,
        ir: irP,
        rotulo: "Abrir o anúncio",
        limitado: lm,
        limitadoNome: l.item.nome,
      });
    else if (lm.suspeita)
      add({
        id: `limitado-suspeita|${l.chave}|${lm.suspeita.desde || ""}`,
        grupo: "rotina",
        ordem: 0,
        tom: "warn",
        titulo: `${l.item.nome}: a plataforma pode ter limitado o anúncio`,
        texto: `${l.canal.nome} · ${lm.suspeita.texto} — foi isso?`,
        ir: irP,
        rotulo: "Abrir o anúncio",
        limitado: lm,
        limitadoNome: l.item.nome,
      });
    else if (lm.volta?.fase === "nao-voltou")
      add({
        id: `limitado-volta|${l.chave}|${lm.volta.fim}`,
        grupo: "rotina",
        ordem: 1,
        tom: "warn",
        titulo: `${l.item.nome}: a plataforma ainda pode estar segurando o anúncio`,
        texto: `${l.canal.nome} · ${lm.volta.texto}`,
        ir: irP,
        rotulo: "Abrir o anúncio",
        limitado: lm,
        limitadoNome: l.item.nome,
      });
  }
  // Sobra por venda depois de todo o Ads (30/11/2026, lib/sobraVenda.js decide; aqui só lê).
  for (const l of ads?.linhas || []) {
    const sv = l.sobra;
    if (!sv || sv.estado !== "resolver" || l.limitado?.ativo) continue;
    const brlS = (v) => `${v < 0 ? "−" : ""}R$ ${Math.abs(v).toFixed(2).replace(".", ",")}`;
    const quem = sv.decide === "item" && sv.principal ? (l.tipo === "produto" ? "1 unidade" : "por venda") : "anúncio inteiro";
    const daGmv = sv.adsGmv > sv.adsProprio ? ` Quase todo o Ads vem da GMV Max da Loja (${brlS(sv.adsGmv)} em 30 dias).` : "";
    const res = sv.estado === "resolver";
    add({
      id: `sobra|${l.chave}|${sv.estado}`,
      grupo: res ? "resolver" : "rotina",
      ordem: 2,
      tom: res ? "bad" : "warn",
      valor: res ? Math.abs(sv.sobra) * sv.vendas : null,
      titulo: `${l.item.nome}: vendendo no prejuízo depois do Ads`,
      texto: `${l.canal.nome} · ${quem}: lucro ${brlS(sv.decide === "item" && sv.principal ? sv.principal.lucroVenda : sv.total.lucroVenda)} − Ads ${brlS(sv.adsVenda)} por venda = sobra ${brlS(sv.sobra)} (últimos 30 dias).${sv.soGmv ? ` O Ads do anúncio está desligado — quem ainda gasta nele é a GMV Max da Loja (${brlS(sv.gmv7)} nos últimos 7 dias).` : daGmv}${sv.epocaPassou ? " A data já passou: não suba o preço agora — veja se ele precisa continuar na campanha da loja." : ` Suba o preço pelo Otimizar${sv.adsGmv > 0 ? " ou tire o produto da GMV Max da Loja se ele não precisa dela pra vender" : ""}.`}`,
      ir: { aba: "anuncio", pedido: { itemId: l.item.id, canalId: l.canal.id, aba: sv.epocaPassou ? "resumo" : "preco" } },
      rotulo: sv.epocaPassou ? "Abrir o anúncio" : "Ver e subir o preço",
    });
  }
  // "Surtiu efeito?" (01/11/2026) — veredito de cada mudança no anúncio (lib/efeito.js decide).
  // Preço dinâmico → Otimizar preço (lib/otimizarPreco.js decide; aqui só lê).
  for (const l of ads?.linhas || []) {
    const oe = l.otimizar?.estado;
    const rid = l.otimizar?.rampaLinha?.r?.id;
    if (!oe || !rid) continue;
    // Preço e Ads pedem subir juntos (30/11/2026, lib/precoEAds.js): UM aviso só.
    if (l.juntos) {
      const j = l.juntos;
      const brlJ = (v) => (Number(v) || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
      add({
        id: `juntos|${l.chave}|${oe.med?.data || l.otimizar.ot?.desde || ""}`,
        grupo: "oportunidade",
        ordem: 1,
        tom: "good",
        titulo: `${l.item.nome}: subir o preço e o Ads juntos`,
        texto: `${l.canal.nome} · os dois pedem subir (${j.amostra} vendas pagas): preço → ${oe.grupo ? `${Math.round(j.novoPreco)}% do salvo` : brlJ(j.novoPreco)} e Ads → ${brlJ(j.novoOrcamento)}/dia${j.novaMeta ? ` · meta ${String(j.novaMeta).replace(".", ",")}` : ""} · mude os dois hoje entre 22h e meia-noite`,
        ir: { aba: "anuncio", pedido: { itemId: l.item.id, canalId: l.canal.id, aba: "resumo" } },
        rotulo: "Abrir o anúncio",
      });
      continue;
    }
    if (!["pronto", "subir", "confirmar", "voltar", "voltar-ja", "manter", "menos-trabalho", "pouca-venda"].includes(oe.chave)) continue;
    const grupo = oe.tipo === "resolver" ? "resolver" : oe.tipo === "oportunidade" ? "oportunidade" : "rotina";
    add({
      id: `otimizar|${l.chave}|${oe.chave}|${oe.med?.data || l.otimizar.ot?.desde || ""}`,
      grupo,
      ordem: 2,
      tom: grupo === "resolver" ? "bad" : grupo === "oportunidade" ? "good" : "warn",
      titulo: `${l.item.nome}: ${oe.titulo}`,
      texto: `${l.canal.nome} · Otimizar preço · ${oe.texto}`,
      ir: { aba: "crescimento", pedido: { sub: "rampa", rampaId: rid } },
      rotulo: "Abrir no Preço dinâmico",
    });
  }
  for (const l of ads?.linhas || []) {
    const ef = l.efeito;
    if (!ef || ef.estado !== "final" || !efeitoVisivel(ef, hoje)) continue;
    // Mudança de preço do Otimizar: o veredito é o dele (acima), não repete.
    if (ef.mudanca?.tipo === "preco" && l.otimizar?.ot?.ligado) continue;
    if (ef.veredito === "igual") continue;
    // Mudança NO ADS que piorou (12/12/2026): quem decide é o cartão do Ads (voltar ao
    // que era, com os valores, ou a régua de 7 dias) — aviso único, logo abaixo.
    if (ef.mudanca?.tipo === "ads" && (ef.veredito === "piorou" || ef.veredito === "prejuizo")) continue;
    const grupo = ef.veredito === "prejuizo" ? "resolver" : ef.grupo === "oportunidade" ? "oportunidade" : "rotina";
    const itemId = l.item.id;
    add({
      id: `efeito|${l.chave}|${ef.mudanca.data}`,
      grupo,
      ordem: 2,
      tom: grupo === "resolver" ? "bad" : grupo === "oportunidade" ? "good" : "warn",
      titulo: `${l.item.nome}: ${ef.titulo}`,
      texto: `${l.canal.nome} · ${ef.acao ? `${ef.acao} — ` : ""}sobrou ${ef.depois?.sobrouDia != null ? `R$ ${ef.depois.sobrouDia.toFixed(2).replace(".", ",")}` : "—"}/dia depois × R$ ${(ef.antes?.sobrouDia ?? 0).toFixed(2).replace(".", ",")}/dia antes`,
      ir: { aba: "anuncio", pedido: { itemId, canalId: l.canal.id, aba: "resumo" } },
      rotulo: "Ver o resultado",
      soInfo: !ef.acao, // só informação: o botão vira "✓ visto"
    });
  }
  // "De → para" exato em todo aviso do Ads que pede mudança (20/12/2026, pedido do Gustavo:
  // ler e já alterar na Shopee). Só acrescenta quando o texto ainda não traz o "→".
  const umD = (v) => String(Math.round(Number(v) * 10) / 10).replace(".", ",");
  const deParaAds = (av) => {
    if (!av?.ativo) return "";
    const va = valoresAtuais(av.ativo);
    const orcN = av.novoOrcamento ?? av.caso?.novoOrcamento ?? null;
    const metaN = av.novaMeta ?? av.caso?.novaMeta ?? null;
    const partes = [];
    if (orcN != null && Math.abs(Number(orcN) - Number(va.orcamento || 0)) > 0.004) partes.push(`orçamento ${brl(va.orcamento)} → ${brl(orcN)}/dia`);
    if (metaN != null && (va.meta == null || Math.abs(Number(metaN) - Number(va.meta)) > 0.04)) partes.push(`meta ${va.meta != null ? umD(va.meta) : "automático"} → ${umD(metaN)}`);
    return partes.join(" · ");
  };
  for (const l of [...(ads?.lojaLinha ? [ads.lojaLinha] : []), ...(ads?.linhas || [])]) {
    const av = l.av;
    if (!av.ativo) continue;
    const irL = { aba: "crescimento", pedido: { sub: "ads", adsChave: l.chave } };
    const mudeAds = deParaAds(av);
    const addA = (x) => add(mudeAds && !String(x.texto || "").includes("→") ? { ...x, texto: `${x.texto} · na Shopee: ${mudeAds}` } : x);
    if (l.juntos && av.chave === "aumentar") continue; // já está no aviso "subir os dois juntos"
    if (av.chave === "voltar-efeito" && av.juntos) {
      addA({ valor: valorAds(l, hoje), id: `ads|${l.chave}|voltar-juntos|${l.juntosEm || ""}`, grupo: av.estado === "resolver" ? "resolver" : "rotina", ordem: 2, tom: av.estado === "resolver" ? "bad" : "warn", titulo: `${l.item.nome}: ${av.titulo}`, texto: `${l.canal.nome} · ${av.texto}`, ir: irL, rotulo: "Abrir Ads" });
      continue;
    }
    // Crescer de propósito (01/11/2026): passou do limite = Resolver; 7º dia = conferir.
    if (av.chave === "crescer-limite") {
      addA({ valor: valorAds(l, hoje), id: `ads|${l.chave}|crescer-limite`, grupo: "resolver", ordem: 4, tom: "bad", titulo: `${l.item.nome}: crescer de propósito passou do limite`, texto: `${l.canal.nome} · ${av.titulo.split(" — ")[1] || ""} de prejuízo em 7 dias — volte 1 degrau, suba a meta ou pause`, ir: irL, rotulo: "Abrir Ads" });
      continue;
    }
    if (av.crescer?.conferir) {
      addA({ valor: valorAds(l, hoje), id: `ads|${l.chave}|crescer-dia7|${av.crescer.desde}`, grupo: "rotina", ordem: 2, tom: "warn", titulo: `${l.item.nome}: crescer de propósito — dia ${av.crescer.dia}, confira o resultado`, texto: `${l.canal.nome} · vence em ${av.crescer.ate.slice(8, 10)}/${av.crescer.ate.slice(5, 7)}; veja se as vendas e avaliações vieram`, ir: { aba: "anuncio", pedido: { itemId: l.item.id, canalId: l.canal.id, aba: "resumo" } }, rotulo: "Ver o resultado" });
      if (av.chave === "crescer") continue;
    }
    if (av.chave === "crescer") continue;
    // Método do Luan (16/10/2026): dia 3 sem venda, pausado, conferir, virar meta, campanha da loja.
    if (av.chave === "sem-venda-dia3") {
      addA({ valor: valorAds(l, hoje), id: `ads|${l.chave}|dia3`, grupo: "resolver", ordem: 4, tom: "bad", titulo: `${l.item.nome}: ${av.semVenda?.dias || 3} dias pagando Ads sem venda`, texto: `${l.canal.nome} · pause e arrume o anúncio antes de gastar mais`, ir: irL, rotulo: "Ver o que fazer" });
      continue;
    }
    if (av.chave === "ads-prejuizo") {
      addA({ valor: valorAds(l, hoje), id: `ads|${l.chave}|prejuizo`, grupo: "resolver", ordem: 4, tom: "bad", titulo: `${l.item.nome}: Ads no prejuízo`, texto: `${l.canal.nome} · ${av.titulo.replace(/^Ads no prejuízo — /, "")} · pause e arrume o anúncio`, ir: irL, rotulo: "Ver o que fazer" });
      continue;
    }
    // Queda com o Ads ligado (17/10/2026).
    if (av.chave === "parou-ads" || av.chave === "queda-ads") {
      addA({ valor: valorAds(l, hoje), id: `ads|${l.chave}|${av.chave}`, grupo: "resolver", ordem: 4, tom: "bad", titulo: `${l.item.nome}: ${av.titulo}`, texto: `${l.canal.nome} · ${av.chave === "parou-ads" ? "confira anúncio, estoque e preço — pause até descobrir" : "reduza o orçamento ou suba a meta"}`, ir: irL, rotulo: "Ver o que fazer" });
      continue;
    }
    if (av.chave === "queda-ads-sinal") {
      addA({ valor: valorAds(l, hoje), id: `ads|${l.chave}|queda-sinal`, grupo: "rotina", ordem: 2, tom: "warn", titulo: `${l.item.nome}: ${av.titulo.split(" — ")[0]}`, texto: `${l.canal.nome} · avalie a causa, sem mexer ainda — o app pede pra agir se seguir assim até ${av.decideEm ? `${av.decideEm.slice(8, 10)}/${av.decideEm.slice(5, 7)}` : "o 7º dia"}`, ir: irL, rotulo: "Abrir Ads" });
      continue;
    }
    if (av.chave === "despausar") {
      addA({ valor: valorAds(l, hoje), id: `ads|${l.chave}|despausar`, grupo: "rotina", ordem: 2, tom: "warn", titulo: `${l.item.nome}: já revisou? Despause o Ads`, texto: `${l.canal.nome} · pausado desde ${av.pausado?.desde ? `${av.pausado.desde.slice(8, 10)}/${av.pausado.desde.slice(5, 7)}` : "—"}`, ir: irL, rotulo: "Abrir Ads" });
      continue;
    }
    if (av.chave === "pausa-longa") {
      addA({ valor: valorAds(l, hoje), id: `ads|${l.chave}|pausa-longa`, grupo: "rotina", ordem: 2, tom: "warn", titulo: `${l.item.nome}: Ads pausado há ${av.pausado?.desde ? Math.round((new Date(`${hoje}T12:00:00`) - new Date(`${av.pausado.desde}T12:00:00`)) / 86400000) : 21} dias`, texto: `${l.canal.nome} · a Shopee começa a perder o aprendizado — despause ou encerre o período`, ir: irL, rotulo: "Abrir Ads" });
      continue;
    }
    if (av.chave === "dia3-noite") {
      addA({ valor: valorAds(l, hoje), id: `ads|${l.chave}|dia3-noite`, grupo: "rotina", ordem: 1, tom: "warn", titulo: `${l.item.nome}: dia 3 do Ads sem venda — confira hoje à noite`, texto: `${l.canal.nome} · se até umas 22h não vender, pause e revise o anúncio`, ir: irL, rotulo: "Abrir Ads" });
      continue;
    }
    if (av.chave === "conferir-dia3") {
      addA({ valor: valorAds(l, hoje), id: `ads|${l.chave}|conferir`, grupo: "rotina", ordem: 1, tom: "warn", titulo: `${l.item.nome}: ${av.titulo.toLowerCase()} do Ads`, texto: `${l.canal.nome} · pra saber se já vendeu (sem venda em 3 dias = parar e arrumar o anúncio)`, ir: { aba: "importar" }, rotulo: "Abrir importação" });
      continue;
    }
    // 7º dia (05/11/2026, pedido do Gustavo): lance automático ou teste de
    // lançamento → "manter o Ads ou encerrar?" com os dois botões no próprio aviso.
    const orcAtual = Number(av.numeros?.orcamento) || Number(av.ativo?.orcamento_diario) || null;
    const ads7 = (extra) => ({ periodo: av.ativo, item: { tipo: l.tipo, id: l.id, canalId: l.canal.id }, rampa: l.rampa?.r || null, orcamento: orcAtual, ...extra });
    if (av.chave === "teste" && av.ativo?.fim && av.ativo.fim <= hoje) {
      const n = av.numeros || {};
      const roas = n.roas != null ? n.roas.toFixed(1).replace(".", ",") : "—";
      const metaT = av.reguas ? Math.max(Math.ceil(av.reguas.minimo * 10 - 1e-9) / 10, n.roas ? Math.floor(n.roas * 10) / 10 : 0) : null;
      addA({ valor: valorAds(l, hoje), id: `ads7|${l.chave}|teste|${av.ativo.id}`, grupo: "rotina", ordem: 1, tom: "warn", titulo: `${l.item.nome}: hoje é o último dia do teste de lançamento`, texto: `${l.canal.nome} · ${Math.round(Number(n.vendas) || 0)} vendas via Ads · ROAS ${roas} — manter o Ads ou encerrar e seguir no orgânico?`, ir: irL, rotulo: "Abrir Ads", ads7: ads7({ tipo: "teste", novaMeta: metaT }) });
      continue;
    }
    if (av.seteDias && (av.chave === "virar-meta" || av.chave === "abaixo-minimo")) {
      const metaM = av.novaMeta || (av.reguas ? Math.ceil(av.reguas.minimo * 10 - 1e-9) / 10 : null);
      addA({ valor: valorAds(l, hoje), id: `ads7|${l.chave}|auto`, grupo: av.estado === "oportunidade" ? "oportunidade" : "rotina", ordem: 1, tom: av.estado === "oportunidade" ? "good" : "warn", titulo: `${l.item.nome}: ${av.titulo}`, texto: `${l.canal.nome} · fim dos 7 dias no lance automático — manter o Ads ou encerrar?`, ir: irL, rotulo: "Ver", ads7: ads7({ tipo: "auto", novaMeta: metaM, abaixo: av.chave === "abaixo-minimo" }) });
      continue;
    }
    if (av.chave === "virar-meta") {
      addA({ valor: valorAds(l, hoje), id: `ads|${l.chave}|virar-meta`, grupo: av.estado === "oportunidade" ? "oportunidade" : "rotina", ordem: 1, tom: av.estado === "oportunidade" ? "good" : "warn", titulo: `${l.item.nome}: ${av.titulo}`, texto: `${l.canal.nome} · fim dos 7 dias no lance automático`, ir: irL, rotulo: "Ver" });
      continue;
    }
    if (["loja-abaixo", "loja-nao-gasta"].includes(av.chave) || (av.loja && av.chave === "aguardando")) {
      addA({ valor: valorAds(l, hoje), id: `ads|${l.chave}|${av.chave}`, grupo: "rotina", ordem: 2, tom: "warn", titulo: `Campanha da loja: ${av.titulo.toLowerCase()}`, texto: `${l.canal.nome} · GMV Max da Loja`, ir: irL, rotulo: "Abrir Ads" });
      continue;
    }
    if (av.chave === "pausar-revisar")
      addA({ valor: valorAds(l, hoje), id: `ads|${l.chave}`, grupo: "resolver", ordem: 4, tom: "bad", titulo: `${l.item.nome}: Ads com cliques sem venda`, texto: `${l.canal.nome} · ${av.titulo}`, ir: irL, rotulo: "Abrir Ads" });
    else if (av.chave === "pausar")
      addA({ valor: valorAds(l, hoje), id: `ads-desativar|${l.chave}`, grupo: "resolver", ordem: 4, tom: "bad", titulo: `${l.item.nome}: desative o Ads`, texto: `${l.canal.nome} · 2 medições seguidas abaixo do ROAS mínimo (${(av.minimo ?? 0).toFixed(1).replace(".", ",")}) — o Ads está dando prejuízo`, ir: irL, rotulo: "Abrir Ads" });
    else if (av.chave === "abaixo-minimo")
      addA({ valor: valorAds(l, hoje), id: `ads|${l.chave}|abaixo-minimo`, grupo: "rotina", ordem: 2, tom: "warn", titulo: `${l.item.nome}: Ads abaixo do mínimo — pause e revise`, texto: `${l.canal.nome} · só pagos abaixo do ROAS mínimo (${(av.minimo ?? 0).toFixed(1).replace(".", ",")}); pelo método do Luan, revise antes de continuar investindo`, ir: irL, rotulo: "Abrir Ads" });
    else if (av.chave === "voltar-efeito")
      addA({ valor: valorAds(l, hoje), id: `ads|${l.chave}|voltar-efeito|${av.efeito?.mudanca?.data || ""}`, grupo: av.estado === "resolver" ? "resolver" : "rotina", ordem: 2, tom: av.estado === "resolver" ? "bad" : "warn", titulo: `${l.item.nome}: ${av.titulo.replace(/^Hoje à noite: /, "")}`, texto: `${l.canal.nome} · a mudança de ${av.efeito?.mudanca?.data ? `${av.efeito.mudanca.data.slice(8, 10)}/${av.efeito.mudanca.data.slice(5, 7)}` : "—"} piorou o que sobra por dia (R$ ${(av.efeito?.depois?.sobrouDia ?? 0).toFixed(2).replace(".", ",")} × R$ ${(av.efeito?.antes?.sobrouDia ?? 0).toFixed(2).replace(".", ",")} antes) · mude entre 22h e meia-noite`, ir: irL, rotulo: "Abrir Ads" });
    else if (av.chave === "meta-travou")
      addA({ valor: valorAds(l, hoje), id: `ads|${l.chave}|meta-travou|${av.travou?.data || ""}`, grupo: "rotina", ordem: 1, tom: "warn", titulo: `${l.item.nome}: ${av.titulo.replace(/^Hoje à noite: /, "")}`, texto: `${l.canal.nome} · a Shopee gastou só ${Math.round((av.travou?.uso ?? 0) * 100)}% do orçamento/dia desde a mudança · mude entre 22h e meia-noite`, ir: irL, rotulo: "Abrir Ads" });
    else if (["amarelo", "teto-anuncio"].includes(av.chave))
      addA({ valor: valorAds(l, hoje), id: `ads|${l.chave}|${av.chave}`, grupo: "rotina", ordem: 2, tom: "warn", titulo: `${l.item.nome}: ${av.titulo.replace(/^Hoje à noite: /, "")}`, texto: `${l.canal.nome} · ${av.chave === "amarelo" ? "abaixo da meta da Shopee" : "achou o teto do anúncio"} · mude entre 22h e meia-noite`, ir: irL, rotulo: "Abrir Ads" });
    else if (["reduzir", "inviavel-ativo", "subir-meta", "arrumar-anuncio"].includes(av.chave))
      addA({ valor: valorAds(l, hoje), id: `ads|${l.chave}`, grupo: "rotina", ordem: 2, tom: "warn", titulo: `${l.item.nome}: ${av.titulo.toLowerCase()}`, texto: `${l.canal.nome} · Ads abaixo ${av.sazonal && av.minimo !== av.empate ? "do mínimo da temporada" : "do ROAS de equilíbrio"} (${(av.minimo ?? av.empate) ? (av.minimo ?? av.empate).toFixed(1).replace(".", ",") : "—"})`, ir: irL, rotulo: "Abrir Ads" });
    else if (av.chave === "segurar-producao")
      addA({ valor: valorAds(l, hoje), id: `ads|${l.chave}|producao`, grupo: "rotina", ordem: 2, tom: "warn", titulo: `${l.item.nome}: segurar o Ads`, texto: `${l.canal.nome} · as vendas subiram e a produção não acompanha`, ir: irL, rotulo: "Abrir Ads" });
    else if (["pausar-corte", "atualizar-andamento"].includes(av.chave))
      addA({ valor: valorAds(l, hoje), id: `ads|${l.chave}|${av.chave}`, grupo: "rotina", ordem: 1, tom: "warn", titulo: `${l.item.nome}: ${av.titulo.toLowerCase()}`, texto: `${l.canal.nome} · ${av.chave === "pausar-corte" ? "último dia de entrega passou" : "fase Alavancar decide a cada 3–4 dias"}`, ir: irL, rotulo: "Abrir Ads" });
    else if (["aumentar", "meta-alta"].includes(av.chave))
      addA({ valor: valorAds(l, hoje), id: `ads|${l.chave}`, grupo: "oportunidade", ordem: 1, tom: "good", titulo: `${l.item.nome}: ${av.titulo}`, texto: `${l.canal.nome} · ${av.chave === "aumentar" ? "bateu a meta e gastou o orçamento" : "bateu a meta, mas a Shopee gastou pouco do orçamento"} · mude entre 22h e meia-noite`, ir: irL, rotulo: "Abrir Ads" });
    if (av.avisoMeta)
      addA({ valor: valorAds(l, hoje), id: `ads|${l.chave}|meta-alta-inicio`, grupo: "rotina", ordem: 2, tom: "warn", titulo: `${l.item.nome}: meta de ROAS alta pra começar`, texto: `${l.canal.nome} · meta ${av.avisoMeta.meta.toFixed(1).replace(".", ",")} — comece com ${av.avisoMeta.sugerida.toFixed(1).replace(".", ",")}`, ir: irL, rotulo: "Abrir Ads" });
  }
  // Saldo de Ads na Shopee acabando (17/10/2026): menos de 5 dias no ritmo atual.
  if (precisaRecarregar(saldoDeAds))
    add({
      id: "ads|recarregar",
      grupo: "rotina",
      ordem: 2,
      tom: "warn",
      titulo: `Recarregar o Ads — saldo ≈ R$ ${saldoDeAds.saldo.toFixed(2).replace(".", ",")}`,
      texto: `Dá pra ~${Math.max(0, Math.floor(saldoDeAds.dias))} dia${Math.floor(saldoDeAds.dias) === 1 ? "" : "s"} no ritmo de R$ ${saldoDeAds.gastoDia.toFixed(2).replace(".", ",")}/dia · depois de depositar na Shopee, lance a recarga no Fluxo de Caixa`,
      ir: { aba: "caixa" },
      rotulo: "Abrir o caixa",
    });
  // Andamento do Ads (plano 14/10/2026): UM aviso quando o envio mais antigo
  // entre os itens com Ads ligado tem mais de 3 dias.
  {
    const per = [...(ads?.lojaLinha ? [ads.lojaLinha] : []), ...(ads?.linhas || [])].filter((l) => l.av.ativo).map((l) => ({ ...l.av.ativo, _nome: l.item.nome }));
    const atr = andamentoAtrasado(per, hoje);
    if (atr)
      add({
        id: "ads|andamento",
        grupo: "rotina",
        ordem: 2,
        tom: "warn",
        titulo: `Atualizar o andamento do Ads — ${atr.semEnvio ? `${atr.periodo._nome} sem envio há ${atr.dias} dias` : `último envio há ${atr.dias} dias`}`,
        texto: "CSV do Shopee Ads (do início de cada período até ontem) em Atualizar dados — as decisões do Ads e as semanas usam ele",
        ir: { aba: "importar" },
        rotulo: "Abrir a central",
      });
  }
  // Central de importação (aba Análise, v55): pedidos da Olist há mais de 7
  // dias por plataforma que já foi importada (Shopee: também nunca enviada) e
  // o Desempenho da Shopee há mais de 7 dias. UM aviso, em Atenção e rotina.
  if (importacoes?.disponivel) {
    const dias = (rel) => {
      const u = [...(importacoes.lista || [])].filter((i) => i.ok && i.relatorio === rel).sort((a, b) => String(b.criado_em).localeCompare(String(a.criado_em)))[0];
      if (!u?.criado_em) return null;
      const d = new Date(u.criado_em).toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });
      return Math.round((new Date(`${hoje}T12:00:00`) - new Date(`${d}T12:00:00`)) / 86400000);
    };
    const atrasados = [];
    for (const p of importacoes.plataformas || []) {
      const d = dias(`pedidos:${p.id}`);
      if (d == null ? p.id === "shopee" : d > 7) atrasados.push(d == null ? `${p.nome}: nunca enviado` : `${p.nome}: há ${d} dias`);
    }
    const dd = (importacoes.plataformas || []).some((p) => p.id === "shopee") ? dias("shopee:desempenho") : null;
    if (dd != null && dd > 7) atrasados.push(`Desempenho da Shopee: há ${dd} dias`);
    if (atrasados.length)
      add({
        id: "analise|importar",
        grupo: "rotina",
        ordem: 2,
        tom: "warn",
        titulo: "Importar os pedidos da semana",
        texto: `${atrasados.join(" · ")} — vendas, caixa e curva ABC usam os pedidos`,
        ir: { aba: "importar" },
        rotulo: "Abrir a central",
      });
  }

  // Avaliações (v58): anúncio que vendeu há mais de 7 dias sem atualizar (bloco Avaliações da central).
  if (importacoes?.avaliacoes?.length) {
    const n = importacoes.avaliacoes.length;
    add({
      id: "analise|avaliacoes",
      grupo: "rotina",
      ordem: 2,
      tom: "warn",
      titulo: `Atualizar as avaliações — ${n} anúncio${n > 1 ? "s venderam" : " vendeu"} sem conferir`,
      texto: `${importacoes.avaliacoes.slice(0, 3).map((v) => v.canal.nome).filter((x, i, a) => a.indexOf(x) === i).join(", ")} · os portões da Rampa (avaliações, nota, 1–2★) usam o bloco Avaliações`,
      ir: { aba: "importar" },
      rotulo: "Abrir a central",
    });
  }

  // Cupons ativos da loja (22/10/2026): anúncio que fica no prejuízo/abaixo do mínimo com o cupom.
  if (cupomRuins?.length) {
    const prej = cupomRuins.filter((x) => x.estado === "prejuizo");
    add({
      id: "cupom|loja",
      grupo: "rotina",
      ordem: 2,
      tom: "warn",
      titulo: `Cupom da loja: ${cupomRuins.length} anúncio${cupomRuins.length > 1 ? "s" : ""} ${prej.length ? "no prejuízo" : "abaixo do mínimo"} com o cupom`,
      texto: `${cupomRuins.slice(0, 2).map((x) => `${x.item.nome} (${x.canal.nome}): lucro ${brl(x.lucro)} numa compra de 1 un.`).join(" · ")}${cupomRuins.length > 2 ? "…" : ""} — suba o pedido mínimo do cupom ou tire esses itens dele`,
      ir: { aba: "promocoes", pedido: { sub: "cupom" } },
      rotulo: "Ver cupom da loja",
    });
  }

  // Vínculo de SKU (22/10/2026): venda ligada ao item só pelo começo do SKU (lib/vinculoSku.js).
  if (importacoes?.peloComeco?.length) {
    const ls = importacoes.peloComeco;
    add({
      id: "analise|sku-comeco",
      grupo: "rotina",
      ordem: 2,
      tom: "warn",
      titulo: `Conferir o SKU de ${ls.length} venda${ls.length > 1 ? "s" : ""} — ligada${ls.length > 1 ? "s" : ""} só pelo começo do SKU`,
      texto: `${ls.slice(0, 2).map((g) => `${g.sku} → ${g.item.nome}`).join(" · ")}${ls.length > 2 ? "…" : ""} · se for opção de anúncio com vários itens, cadastre a Cor/sufixo na Ficha`,
      ir: { aba: "importar" },
      rotulo: "Ver em Atualizar dados",
    });
  }

  if (ads?.teto?.acimaTeto)
    add({ id: "ads|teto", grupo: "rotina", ordem: 2, tom: "warn", titulo: "Ads acima do teto da loja", texto: `${brl(ads.teto.gasto)} neste mês (desde o dia 1º) · teto do mês ${brl(ads.teto.teto)} (fase ${ads.teto.fase})`, ir: irAds, rotulo: "Abrir Ads" });

  // ---- Rotina ----
  for (const m of farm?.manutencao || [])
    add({
      id: `farm-manut|${m.imp.id}`,
      grupo: "rotina",
      ordem: 1,
      tom: "warn",
      titulo: `${m.imp.nome}: manutenção ${textoPrazo(m.faltam)}`,
      texto: `${plural(m.itens.length, "item", "itens")}: ${m.itens.slice(0, 3).map((x) => x.nome.split(/[:(]/)[0].trim().toLowerCase()).join(", ")}${m.itens.length > 3 ? "…" : ""}`,
      ir: { aba: "farm", pedido: { manutencao: m.imp.id } },
      rotulo: "Abrir lista",
    });
  for (const w of farm?.desgaste || [])
    add({
      id: `farm-desgaste|${w.imp.id}|${w.tipo}`,
      grupo: "rotina",
      ordem: 2,
      tom: "warn",
      titulo: w.tipo === "fim" ? `${w.imp.nome}: chegou na vida útil` : `${w.imp.nome}: avaliar venda/troca`,
      texto: w.texto,
      ir: { aba: "farm" },
      rotulo: "Abrir Minha farm",
      ciente: { impressoraId: w.imp.id, campo: w.tipo === "fim" ? "aviso_fim_visto" : "aviso_desgaste_visto" },
    });
  for (const l of rampas) {
    const t = l.est.teste;
    if (t?.status === "andamento" && t.diasRestantes <= 2 && t.diasRestantes > 0)
      add({
        id: `teste-acabando|${l.r.id}`,
        grupo: "rotina",
        ordem: 2,
        tom: "warn",
        titulo: `${l.produto.nome}: teste de lançamento acabando`,
        texto: `${l.canal.nome} · ${t.diasRestantes === 0 ? "acaba hoje" : `faltam ${plural(t.diasRestantes, "dia", "dias")}`} — registre o Ads e confira o resultado`,
        ir: { aba: "crescimento", pedido: { sub: "rampa", rampaId: l.r.id } },
        rotulo: "Abrir no Crescimento",
      });
    else if (t?.status === "concluido" && !t.salvoConcluido)
      add({
        id: `teste-acabou|${l.r.id}`,
        grupo: "rotina",
        ordem: 2,
        tom: "warn",
        titulo: `${l.produto.nome}: teste de lançamento acabou`,
        texto: `${l.canal.nome} · ${t.resultado?.titulo || "veja o resultado"} — conclua e desligue o Ads`,
        ir: { aba: "crescimento", pedido: { sub: "rampa", rampaId: l.r.id } },
        rotulo: "Abrir no Crescimento",
      });
  }
  if (caixa?.proximos?.length) {
    const pagar = caixa.proximos.filter((l) => l.tipo === "saida").reduce((s, l) => s + Number(l.valor || 0), 0);
    const receber = caixa.proximos.filter((l) => l.tipo === "entrada").reduce((s, l) => s + Number(l.valor || 0), 0);
    add({
      id: "caixa|proximos",
      grupo: "rotina",
      ordem: 3,
      tom: "neu",
      titulo: `${plural(caixa.proximos.length, "conta", "contas")} nos próximos 7 dias`,
      texto: [pagar > 0 ? `a pagar ${brl(pagar)}` : null, receber > 0 ? `a receber ${brl(receber)}` : null].filter(Boolean).join(" · ") + ` · a 1ª em ${diaMes(caixa.proximos[0].data_prevista)}`,
      ir: { aba: "caixa" },
      rotulo: "Abrir Fluxo de Caixa",
    });
  }
  // Um aviso por anúncio a atualizar (24/10/2026 — Início por produto: cada um
  // entra no cartão do produto dele).
  for (const a of anunciosAtualizar)
    add(
      a.opcoes
        ? {
            id: `anunciar|${a.item.id}|${a.canal.id}`,
            grupo: "rotina",
            ordem: 4,
            tom: "warn",
            titulo: `${a.item.nome}: atualizar o anúncio (${a.opcoes.length} ${a.opcoes.length === 1 ? "opção" : "opções"})`,
            texto: `${a.canal.nome} · ${a.opcoes.map((o) => `${o.rotulo}: preço da promoção ${o.x.salvo?.cliente_paga != null ? `${brl(o.x.salvo.cliente_paga)} → ` : ""}${brl(o.x.clientePaga)}`).join(" · ")}`,
            ir: { aba: "publicar" },
            rotulo: "Abrir Anunciar",
            marcarAnuncio: { canal: a.canal, linhas: a.opcoes.map((o) => ({ tipo: o.tipo, id: o.id, original: o.x.original, promo: o.x.promo, clientePaga: o.x.clientePaga })) },
          }
        : {
            id: `anunciar|${a.item.id}|${a.canal.id}`,
            grupo: "rotina",
            ordem: 4,
            tom: "warn",
            titulo: `${a.item.nome}: atualizar o anúncio`,
            texto: `${a.canal.nome} · ${a.x?.oQueMudou || "o preço de agora mudou"}`,
            ir: { aba: "publicar" },
            rotulo: "Abrir Anunciar",
            marcarAnuncio: { canal: a.canal, linhas: [{ tipo: a.tipo, id: a.id, original: a.x.original, promo: a.x.promo, clientePaga: a.x.clientePaga }] },
          }
    );
  for (const a of promosAcima)
    add({
      id: `promo-limite|${a.item.id}|${a.canal.id}`,
      grupo: "rotina",
      ordem: 4,
      tom: "warn",
      titulo: `${a.item.nome}: desconto de ${a.x.promo}% no ${a.canal.nome}`,
      texto: `${a.canal.nome} · ${a.x.limitePromo.texto}`,
      ir: { aba: "publicar" },
      rotulo: "Abrir Anunciar",
    });
  for (const l of rampas.filter((x) => x.est.alvoMudou))
    add({
      id: `alvo|${l.r.id}`,
      grupo: "rotina",
      ordem: 5,
      tom: "warn",
      titulo: `${l.produto.nome}: alvo mudou`,
      texto: `${l.canal.nome} · ${brl(l.est.alvoMudou.de)} → ${brl(l.est.alvoMudou.para)} — ajuste os degraus ou mantenha`,
      ir: { aba: "crescimento", pedido: { sub: "rampa", rampaId: l.r.id } },
      rotulo: "Abrir no Crescimento",
    });

  // ---- Oportunidades ----
  for (const l of rampas.filter((x) => x.est.sugestao?.chave === "subir"))
    add({
      valor: valorSubir(l.est),
      id: `subir|${l.r.id}`,
      grupo: "oportunidade",
      ordem: 1,
      tom: "good",
      titulo: `${l.produto.nome}: pronto pra ${l.est.sugestao.saltos === 2 ? "subir 2 degraus" : "subir degrau"}`,
      texto: `${l.canal.nome} · preço da promoção ${brl(l.est.preco)} → ${brl(l.est.sugestao.saltos === 2 ? l.est.degraus[l.est.i + 2] : l.est.proximo)} (o preço cheio fica fixo)`,
      ir: { aba: "crescimento", pedido: { sub: "rampa", rampaId: l.r.id } },
      rotulo: "Abrir no Crescimento",
    });
  for (const s of afSugestoes) {
    const est = estadoSugestaoAfiliado(s);
    add({
      id: `af|${s.chave}`,
      grupo: est === "atencao" ? "rotina" : "oportunidade",
      ordem: s.chave.startsWith("pode|") ? 2 : 3,
      tom: est === "atencao" ? "warn" : est === "oportunidade" ? "good" : "neu",
      titulo: s.titulo,
      texto: s.texto,
      ir: { aba: "crescimento", pedido: { sub: "afiliados" } },
      rotulo: "Abrir Afiliados",
    });
  }
  for (const p of afLoja) add(p);
  for (const p of campanhasAvisos) add(p);
  for (const { item, canal } of atracao)
    add({
      id: `atracao|${item.id}|${canal.id}`,
      grupo: "oportunidade",
      ordem: 4,
      tom: "neu",
      titulo: `${item.nome}: parece atração — marcar?`,
      texto: `${canal.nome} · abaixo do mínimo, mas o kit 2 compensa`,
      ir: { aba: "historico", pedido: { busca: item.nome } },
      rotulo: "Ver em Produtos precificados",
    });

  // Tarefas manuais (schema v42) entram nos mesmos grupos, ordenadas por data.
  for (const p of pendenciasDeTarefas(tarefas, hoje)) add(p);

  const g = Object.fromEntries(GRUPOS_PENDENCIA.map((x, i) => [x.chave, i]));
  const porData = (a, b) => (a.data || "9999").localeCompare(b.data || "9999");
  return out.sort((a, b) => g[a.grupo] - g[b.grupo] || a.ordem - b.ordem || (a.tarefa && b.tarefa ? porData(a, b) : 0) || a.titulo.localeCompare(b.titulo));
}

// Início agrupado por ANÚNCIO (16/10/2026, pedido do Gustavo): os avisos do
// mesmo produto (com as variações dele) no mesmo canal viram UM card — pelo
// título "<Nome>: …" e o canal no começo do texto ("Shopee · …"). Só junta
// quando há 2+ avisos; caixa, farm, importação e tarefas ficam soltos (não
// têm canal no texto). O card fica no grupo do aviso mais grave.
const ORDEM_GRUPO = { resolver: 0, rotina: 1, oportunidade: 2 };
export function chaveAnuncioDe(p, nomesCanais) {
  if (!p || p.tarefa) return null;
  const m = /^(?:Anúncio:\s)?(.+?):\s/.exec(p.titulo || "");
  if (!m) return null;
  const canal = String(p.texto || "").split(" · ")[0].trim();
  if (!nomesCanais.includes(canal)) return null;
  const nome = m[1].replace(/\s+[—–-]\s+.*$/, "").replace(/\s*\((kit|variação)[^)]*\)\s*$/i, "").trim();
  if (!nome) return null;
  return { chave: `${nome.toLowerCase()}|${canal}`, nome, canal };
}
export function agruparPorAnuncio(avisos, nomesCanais) {
  const porChave = new Map();
  const ordem = [];
  for (const p of avisos) {
    const k = chaveAnuncioDe(p, nomesCanais);
    if (!k) {
      ordem.push({ p });
      continue;
    }
    let g = porChave.get(k.chave);
    if (!g) {
      g = { anuncio: true, id: `anuncio|${k.chave}`, nome: k.nome, canal: k.canal, itens: [] };
      porChave.set(k.chave, g);
      ordem.push({ g });
    }
    g.itens.push(p);
  }
  return ordem.map((x) => {
    if (x.p) return x.p;
    const g = x.g;
    if (g.itens.length === 1) return g.itens[0];
    g.itens.sort((a, b) => (ORDEM_GRUPO[a.grupo] ?? 3) - (ORDEM_GRUPO[b.grupo] ?? 3));
    g.grupo = g.itens[0].grupo;
    g.tom = g.itens[0].tom;
    return g;
  });
}

// ---- Início por PRODUTO (24/10/2026, aprovado pela prévia inicio-novo-v1) ----
// Avisos de rotina dos arquivos (importar pedidos/desempenho, CSV do Ads,
// avaliações, SKU) saem do Pra fazer e vão pro bloco "Seus dados".
const IDS_DADOS = ["analise|importar", "analise|avaliacoes", "ads|andamento", "analise|sku-comeco"];
export const ehAvisoDeDados = (p) => !p.tarefa && (IDS_DADOS.includes(p.id) || String(p.id).startsWith("gmv-furo|"));

/** Nome do produto do aviso ("<Nome>: …"; variação "X — Kit 2" e "(kit …)" viram X) e o canal (começo do texto). */
export function produtoDoAviso(p, nomesCanais) {
  if (!p || p.tarefa) return null;
  const m = /^(?:Anúncio:\s)?(.+?):\s/.exec(p.titulo || "");
  if (!m) return null;
  const nome = m[1].replace(/\s+[—–-]\s+.*$/, "").replace(/\s*\((kit|variação)[^)]*\)\s*$/i, "").trim();
  if (!nome || /^(GMV Max da Loja|Campanha da loja|Cupom da loja)$/i.test(nome)) return null;
  const c = String(p.texto || "").split(" · ")[0].trim();
  return { nome, canal: nomesCanais.includes(c) ? c : null, anuncio: /^Anúncio:\s/.test(p.titulo || "") };
}

/** Avisos → { produtos: [{ id, nome, grupo, tom, itens, canais }], loja: [avisos] } — produto no grupo do aviso mais grave. */
export function agruparPorProduto(avisos, nomesCanais, ehProduto = () => true) {
  const porNome = new Map();
  const loja = [];
  for (const p of avisos) {
    const k = produtoDoAviso(p, nomesCanais);
    if (!k || !ehProduto(k.nome)) {
      loja.push(p);
      continue;
    }
    // um cartão por ANÚNCIO = item × canal (prévia aprovada em 24/10/2026)
    const chave = `${k.nome.toLowerCase()}|${k.canal || ""}`;
    let g = porNome.get(chave);
    if (!g) porNome.set(chave, (g = { produto: true, id: `produto|${chave}`, nome: k.nome, anuncio: k.anuncio, canal: k.canal || null, itens: [], canais: [] }));
    g.itens.push({ ...p, _canal: k.canal });
    if (k.canal && !g.canais.includes(k.canal)) g.canais.push(k.canal);
  }
  const produtos = [...porNome.values()].map((g) => {
    g.itens.sort((a, b) => (ORDEM_GRUPO[a.grupo] ?? 3) - (ORDEM_GRUPO[b.grupo] ?? 3) || (a.ordem ?? 9) - (b.ordem ?? 9));
    g.grupo = g.itens[0].grupo;
    g.tom = g.itens[0].tom;
    return g;
  });
  produtos.sort((a, b) => (ORDEM_GRUPO[a.grupo] ?? 3) - (ORDEM_GRUPO[b.grupo] ?? 3) || b.itens.length - a.itens.length);
  return { produtos, loja };
}

/** Situação das importações (bloco "Seus dados"): [{ chave, rotulo, texto, estado: ok|atencao|info }]. */
export function situacaoDados({ importacoes, avaliacoesPend = [], temAdsLigado = false, hoje, erp = "Olist" }) {
  if (!importacoes?.disponivel) return [];
  const dias = (rel) => {
    const u = [...(importacoes.lista || [])].filter((i) => i.ok && (typeof rel === "string" ? i.relatorio === rel : rel(i.relatorio))).sort((a, b) => String(b.criado_em).localeCompare(String(a.criado_em)))[0];
    if (!u?.criado_em) return null;
    const d = new Date(u.criado_em).toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });
    return Math.round((new Date(`${hoje}T12:00:00`) - new Date(`${d}T12:00:00`)) / 86400000);
  };
  const quando = (d) => (d == null ? "nunca enviado" : d === 0 ? "hoje" : d === 1 ? "ontem" : `há ${d} dias`);
  const out = [];
  const dp = dias((r) => String(r).startsWith("pedidos:"));
  if (erp) out.push({ chave: "pedidos", rotulo: `Pedidos (${erp})`, texto: quando(dp), estado: dp == null || dp > 7 ? "atencao" : "ok" });
  if ((importacoes.plataformas || []).some((p) => p.id === "shopee")) {
    const dd = dias("shopee:desempenho");
    out.push({ chave: "desempenho", rotulo: "Desempenho Shopee", texto: quando(dd), estado: dd == null || dd > 7 ? "atencao" : "ok" });
    const da = dias("shopee:ads");
    if (temAdsLigado || da != null) out.push({ chave: "ads", rotulo: "Ads (CSV)", texto: quando(da), estado: temAdsLigado && (da == null || da > 3) ? "atencao" : "ok" });
  }
  const n = avaliacoesPend.length;
  out.push({ chave: "avaliacoes", rotulo: "Avaliações", texto: n ? `${n} anúncio${n > 1 ? "s venderam" : " vendeu"} sem conferir` : "em dia", estado: n ? "atencao" : "ok" });
  return out;
}

// Planejamento (13/12/2026, pedido do Gustavo): o que é do próximo mês ou mais pra frente
// sai do "Hoje" e do "Pra fazer" e fica no bloco Planejamento, acima do Hoje.
const PREFIXOS_PLANEJAMENTO = ["temporada-fim|", "temporada|", "campanha|", "farm-capacidade|", "mei|limite", "me|revisar"];
export const ehPlanejamento = (p) => !p?.tarefa && PREFIXOS_PLANEJAMENTO.some((x) => String(p?.id || "").startsWith(x));
