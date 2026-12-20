// O consultor aprende (24/10/2026, pedido do Gustavo: "ele deve sempre
// evoluir"). Sem IA: aprende guardando o que acontece e usando da próxima vez.
//  1) respostas do Claude (e as que o Gustavo ensina) → responde perguntas
//     parecidas sozinho;
//  2) decisões do Gustavo por assunto → traz menos o que ele sempre adia e
//     põe na frente o que ele costuma aprovar;
//  3) resultado do que foi aprovado → o aviso sumiu ou continuou;
//  4) novidades do app → cada mudança que fazemos entra em NOVIDADES_CONSULTOR.
// Tudo puro; gravações em consultorAcoes.js (tabela consultor_registros, v65).
import { CONVERSAS, normalizar } from "./consultor.js";

const dm = (iso) => (iso ? `${String(iso).slice(8, 10)}/${String(iso).slice(5, 7)}` : "");
const diasEntre = (a, b) => Math.round((new Date(`${b}T12:00:00`) - new Date(`${a}T12:00:00`)) / 86400000);

// ---------- 1) respostas aprendidas ----------
const VAZIAS = new Set(
  "que qual quais como com sem pra para por uma uns umas dos das nos nas meu minha meus minhas esse essa isso este esta isto aqui tem ter foi sao ser estou voce voces quando onde ate the and".split(" ")
);
export function palavras(t) {
  return [...new Set(normalizar(t).split(" ").filter((w) => w.length >= 3 && !VAZIAS.has(w)))];
}
// Resposta VALIDADA (do Claude) × OPINIÃO do Gustavo (24/10/2026, pedido dele:
// "a minha resposta não é regra, é levada em consideração; tudo precisa ser
// validado com o Claude"). Opinião = pergunta com dados.opiniao, status
// "a-validar"; vira resposta só quando a validação do Claude é guardada
// (dados.resposta + dados.validada).
export const ehOpiniaoPendente = (r) => r?.tipo === "pergunta" && !!r.dados?.opiniao && !r.dados?.validada;
const ehRespostaValida = (r) => r?.tipo === "pergunta" && !!r.dados?.resposta && !ehOpiniaoPendente(r);
function parecida(pergunta, texto) {
  const a = palavras(pergunta);
  const b = palavras(texto);
  if (!a.length || !b.length) return 0;
  if (normalizar(pergunta) === normalizar(texto)) return 1;
  const comum = a.filter((w) => b.includes(w)).length;
  const score = comum / new Set([...a, ...b]).size;
  return comum >= Math.min(2, b.length) && score >= 0.6 ? score : 0;
}
/** Opinião sua (ainda não validada) sobre uma pergunta parecida — só contexto, nunca a resposta. */
export function opiniaoSobre(pergunta, registros) {
  let melhor = null;
  for (const r of registros || []) {
    if (!ehOpiniaoPendente(r)) continue;
    const sc = parecida(pergunta, r.dados.texto);
    if (sc && (!melhor || sc > melhor.score)) melhor = { registro: r, texto: r.dados.texto, opiniao: r.dados.opiniao, data: String(r.criado_em || "").slice(0, 10), score: sc };
  }
  return melhor;
}

/** Resposta VALIDADA pra uma pergunta parecida (≥ 60% das palavras em comum e ao menos 2). */
export function respostaAprendida(pergunta, registros) {
  const a = palavras(pergunta);
  if (!a.length) return null;
  let melhor = null;
  for (const r of registros || []) {
    if (!ehRespostaValida(r)) continue;
    const b = palavras(r.dados.texto);
    const comum = a.filter((w) => b.includes(w)).length;
    const uniao = new Set([...a, ...b]).size;
    const score = uniao ? comum / uniao : 0;
    const igual = normalizar(pergunta) === normalizar(r.dados.texto);
    if ((igual || (comum >= Math.min(2, b.length) && score >= 0.6)) && (!melhor || score > melhor.score)) {
      melhor = { id: r.id, registro: r, texto: r.dados.texto, resposta: r.dados.resposta, ensinada: !!r.dados.ensinada, data: String(r.atualizado_em || r.criado_em || "").slice(0, 10), score: igual ? 1 : score };
    }
  }
  return melhor;
}
/** Perguntas aprendidas mais usadas — viram atalhos embaixo do campo. */
export function perguntasAprendidas(registros, n = 3) {
  return (registros || [])
    .filter(ehRespostaValida)
    .sort((x, y) => (Number(y.dados?.usos) || 0) - (Number(x.dados?.usos) || 0))
    .slice(0, n)
    .map((r) => r.dados.texto);
}

// ---------- 2) decisões por assunto ----------
const ROTULOS = {
  queda: "vendas de um produto caindo",
  concentracao: "loja dependendo de um produto",
  lancar: "lançar produto novo (o nº 1 é de época)",
  "ads-pesado": "Ads pesando no lucro",
  avisos: "muitos avisos acumulados",
  "expansao-producao": "expansão da produção",
  "expansao-expedicao": "expansão da expedição",
  "proposta:acelerando": "produto vendendo acima do normal",
  "ideia:kit-juntos": "ideia: montar kit do que é comprado junto",
  "ideia:capa-variacao": "ideia: opção mais vendida como capa",
  "ideia:dia-forte": "ideia: deixar pronto na véspera do dia forte",
  "ideia:ads-organico": "ideia: testar Ads no que vende sozinho",
};
/** Assunto de uma consultoria/proposta pela chave (várias chaves → um assunto). */
export function assuntoDe(chave) {
  const c = String(chave || "");
  if (c.startsWith("proposta|acelerando|")) return "proposta:acelerando";
  if (c.startsWith("ideia|")) return `ideia:${c.split("|")[1]}`;
  if (c.startsWith("proposta|")) {
    const id = c.slice(9);
    const conv = CONVERSAS.find((x) => id.startsWith(x.prefixo));
    return `proposta:${conv ? conv.prefixo.replace(/\|$/, "") : id.split("|")[0]}`;
  }
  return c.split("|")[0];
}
export function rotuloAssunto(assunto) {
  if (ROTULOS[assunto]) return ROTULOS[assunto];
  const conv = CONVERSAS.find((x) => `proposta:${x.prefixo.replace(/\|$/, "")}` === assunto);
  return conv ? conv.fala.replace(/!$/, "").toLowerCase() : assunto;
}
const SIM = new Set(["quero", "aprovada", "levada", "resolvida"]);
/** Histórico de decisões de um registro (antes do aprendizado só havia o status atual). */
const historicoDe = (r) => (Array.isArray(r.dados?.historico) && r.dados.historico.length ? r.dados.historico : r.status ? [{ status: r.status, data: String(r.atualizado_em || r.criado_em || "").slice(0, 10) }] : []);

/** { assunto: { sim, depois, nunca, resolveu, continuou, total } } */
export function perfilDecisoes(registros) {
  const p = {};
  for (const r of registros || []) {
    if (r.tipo !== "consultoria") continue;
    const a = assuntoDe(r.chave);
    const x = (p[a] ||= { sim: 0, depois: 0, nunca: 0, resolveu: 0, continuou: 0, total: 0 });
    for (const h of historicoDe(r)) {
      if (SIM.has(h.status)) x.sim++;
      else if (h.status === "agora-nao") x.depois++;
      else if (h.status === "nunca") x.nunca++;
      else continue;
      x.total++;
    }
    for (const res of Array.isArray(r.dados?.resultados) ? r.dados.resultados : []) {
      if (res.status === "resolveu") x.resolveu++;
      else if (res.status === "continuou") x.continuou++;
    }
  }
  return p;
}
/** "Agora não": quanto tempo esperar antes de trazer de novo (o que ele sempre adia volta menos). */
export function esperaAgoraNao(perf) {
  if (!perf || perf.sim > 0) return 14;
  if (perf.depois >= 4) return 45;
  if (perf.depois >= 2) return 28;
  return 14;
}
/** Frase do que o consultor aprendeu sobre esse assunto (null = ainda pouco). */
export function notaDoPerfil(perf) {
  if (!perf) return null;
  const partes = [];
  if (perf.total >= 2) {
    if (perf.sim / perf.total >= 0.6) partes.push(`você costuma aprovar isso (${perf.sim} de ${perf.total})`);
    else if (perf.sim === 0 && perf.depois >= 2) partes.push(`você costuma deixar pra depois (${perf.depois}×) — vou trazer com menos frequência`);
  }
  const res = perf.resolveu + perf.continuou;
  if (res) partes.push(`das ${res} vez${res === 1 ? "" : "es"} que você agiu, ${perf.resolveu} resolve${perf.resolveu === 1 ? "u" : "ram"}`);
  return partes.length ? partes.join(" · ") : null;
}
/** Ordem: urgente primeiro, depois o que ele mais aprova; o que ele sempre adia vai pro fim. */
export function ordenarPeloPerfil(lista, perfil) {
  const nota = (x) => {
    const p = perfil[assuntoDe(x.chave)];
    const base = p ? p.sim - p.depois * 0.5 - p.nunca + (p.resolveu - p.continuou) * 0.5 : 0;
    return (x.urgente ? 100 : 0) + base;
  };
  return lista
    .map((x, i) => ({ x, i, n: nota(x) }))
    .sort((a, b) => b.n - a.n || a.i - b.i)
    .map((o) => o.x);
}
/** Nova decisão → status + histórico (o histórico é o que ensina). */
export function dadosComDecisao(dadosAntes, status, hoje) {
  const historico = [...(Array.isArray(dadosAntes?.historico) ? dadosAntes.historico : []), { status, data: hoje }].slice(-30);
  const novo = { ...(dadosAntes || {}), historico };
  if (SIM.has(status)) novo.acompanhar = { desde: hoje }; // passa a medir o resultado
  return novo;
}

// ---------- 3) resultado do que foi aprovado ----------
// Aprovou → o app acompanha: se o assunto sumiu dos avisos em até 14 dias,
// "resolveu"; se continua depois de 14 dias, "continuou". Grava uma vez só.
const COM_MES = /\|\d{4}-\d{2}$/;
export function resultadosParaGravar(registros, atuais, hoje) {
  const chaves = new Set(atuais.map((x) => x.chave));
  const assuntos = new Set(atuais.map((x) => assuntoDe(x.chave)));
  const out = [];
  for (const r of registros || []) {
    if (r.tipo !== "consultoria" || !r.dados?.acompanhar?.desde) continue;
    // "Lançar produto novo" some quando o nº 1 cai abaixo de 50% do lucro — isso não
    // quer dizer que um produto novo foi lançado (29/10/2026): não vira "resolveu" sozinho.
    if (String(r.chave).startsWith("lancar|")) continue;
    const desde = r.dados.acompanhar.desde;
    const dias = diasEntre(desde, hoje);
    if (dias < 2) continue;
    const presente = chaves.has(r.chave) || (COM_MES.test(r.chave) && assuntos.has(assuntoDe(r.chave)));
    let status = null;
    if (!presente) status = "resolveu";
    else if (dias >= 14) status = "continuou";
    if (!status) continue;
    const resultados = [...(Array.isArray(r.dados.resultados) ? r.dados.resultados : []), { status, desde, em: hoje, dias }].slice(-20);
    const { acompanhar: _fora, ...resto } = r.dados;
    out.push({ registro: r, dados: { ...resto, resultados } });
  }
  return out;
}
/** Último resultado de um assunto, pra mostrar no cartão quando ele volta. */
export function ultimoResultado(registros, assunto) {
  let u = null;
  for (const r of registros || []) {
    if (r.tipo !== "consultoria" || assuntoDe(r.chave) !== assunto) continue;
    for (const res of r.dados?.resultados || []) if (!u || res.em > u.em) u = res;
  }
  if (!u) return null;
  return u.status === "resolveu"
    ? `da última vez (aprovada em ${dm(u.desde)}) o aviso sumiu em ${u.dias} dia${u.dias === 1 ? "" : "s"}`
    : `da última vez (aprovada em ${dm(u.desde)}) o aviso continuou depois de ${u.dias} dias — talvez precise de outra solução`;
}

// ---------- resumo pro "Levar pro Claude" e pra aba Aprendi ----------
export function resumoAprendizado(registros) {
  const perf = perfilDecisoes(registros);
  const assuntos = Object.entries(perf)
    .filter(([, p]) => p.total || p.resolveu || p.continuou)
    .map(([a, p]) => ({ assunto: a, rotulo: rotuloAssunto(a), ...p, nota: notaDoPerfil(p), espera: esperaAgoraNao(p) }))
    .sort((a, b) => b.total - a.total);
  const respostas = (registros || []).filter(ehRespostaValida);
  const opinioes = (registros || []).filter(ehOpiniaoPendente);
  return { assuntos, respostas: respostas.length, ensinadas: respostas.filter((r) => r.dados.opiniao).length, opinioes: opinioes.length, usos: respostas.reduce((s, r) => s + (Number(r.dados.usos) || 0), 0), placar: placarIdeias(registros) };
}
export function linhasAprendizado(registros) {
  const r = resumoAprendizado(registros);
  const l = [];
  if (r.respostas) l.push(`Respostas validadas: ${r.respostas} (${r.ensinadas} começaram como opinião sua) · usadas ${r.usos}×`);
  if (r.opinioes) l.push(`Opiniões suas ainda sem a validação do Claude guardada: ${r.opinioes} (as que já foram levadas não se repetem aqui — guarde a validação na aba Aprendi)`);
  for (const p of r.placar) l.push(`- 💡 ideias de ${p.de}: ${p.total} · aprovadas ${p.sim} · deram certo ${p.resolveu}`);
  for (const a of r.assuntos.slice(0, 12)) l.push(`- ${a.rotulo}: aprovou ${a.sim} · adiou ${a.depois} · nunca ${a.nunca}${a.resolveu + a.continuou ? ` · resolveu ${a.resolveu}/${a.resolveu + a.continuou}` : ""}`);
  return l;
}

/** Placar das ideias por funcionário (crédito): total, aprovadas, deram certo. */
export function placarIdeias(registros) {
  const m = new Map();
  for (const r of registros || []) {
    if (r.tipo !== "consultoria" || !String(r.chave).startsWith("ideia|") || !r.dados?.de) continue;
    const x = m.get(r.dados.de) || { de: r.dados.de, total: 0, sim: 0, resolveu: 0 };
    x.total++;
    if (historicoDe(r).some((h) => SIM.has(h.status))) x.sim++;
    x.resolveu += (r.dados.resultados || []).filter((res) => res.status === "resolveu").length;
    m.set(r.dados.de, x);
  }
  return [...m.values()].sort((a, b) => b.sim - a.sim || b.total - a.total);
}

// ---------- 4) o que o consultor aprendeu com as mudanças do app ----------
// REGRA (CLAUDE.md): toda tela, ajuste ou regra nova entra aqui e, quando der,
// nas perguntas (responderPergunta), consultorias e conversas da equipe.
export const NOVIDADES_CONSULTOR = [
  { data: "2026-12-20", texto: "\"Atualizar o anúncio\" é um aviso por ANÚNCIO (produto + variações, kit, anúncio com vários itens) e abre o Painel do anúncio com a tabela do que digitar (preço cheio, preço da promoção de → para, desconto) e o \"Já digitei tudo\"." },
  { data: "2026-12-20", texto: "Anúncio com vários itens completo: abas Preço (cada opção: alvo, agora, lucro, mínimo, cupom) e Custo no Painel; prejuízo numa opção acende o anúncio; custo mudou por opção; entra em Campanhas da loja como uma linha; /produto do Telegram acha pelo nome. \"Atualizar o anúncio\" vem num aviso só por anúncio com \"Já digitei tudo\"." },
  { data: "2026-12-20", texto: "Subir/voltar o preço (Otimizar e preço × Ads juntos) fica num lugar só: a aba Rampa do Painel do anúncio, com o de → para de cada item; o aviso do Início abre lá." },
  { data: "2026-12-20", texto: "Todo aviso do Ads que pede mudança traz \"na Shopee: orçamento R$ A → R$ B/dia · meta X → Y\"; subir/voltar degrau da rampa traz o preço da promoção de → para." },
  { data: "2026-12-20", texto: "\"Vendendo no prejuízo depois do Ads\" só avisa com o Ads ainda gastando (período ligado ou GMV Max da Loja nos últimos 7 dias); desligado vira lição no Painel. A decisão do Otimizar mostra item por item o preço da promoção de → para, direto no cartão." },
  { data: "2026-12-20", texto: "Conferência do saldo de Ads compara na mesma data do saldo digitado (acumulado dos CSVs até o dia, folga de um dia); Ads pausado depois do corte da temporada vira \"Pausado — encerre o período\" em vez de \"Corte: pausar\"." },
  { data: "2026-12-17", texto: "Ads de época: o lembrete de fase (Ajustar/Alavancar) só aparece pra anúncio com Ads próprio ligado — o resto vende pela GMV Max da Loja, sem aviso por produto. Na fase Corte vale só o cartão \"Corte: pausar o Ads\" (sem repetir). \"Aquecer: ligar o Ads\" só pros campeões; reserva fica na GMV Max." },
  { data: "2026-12-17", texto: "Ads de produto “só na época de…”: o corte (pausar o Ads) passou pra 9 dias antes da data — no Natal, 16/12 (quem compra até o dia 16 recebe até o 23). Editável em Configuração → Regras → Ads. Aviso 2 dias antes da pausa no Início e no Telegram. A rampa de época usa o mesmo corte." },
  { data: "2026-12-17", texto: "Encomenda em volume (atacado): o preço parte da referência = o menor preço por peça que a loja já anuncia no canal (o maior kit, preço de agora) × peças. Cada faixa dá a PEDIDA (−10/15/20%, arredondada pra baixo) e o FECHA ATÉ (−20/30/35%, pra cima), nunca abaixo do piso (custo + trabalho manual a R$ 30/h × min por peça + lucro mínimo = 100% do custo). Mostra o lucro pelo anúncio (o mesmo volume no melhor kit, pagando a taxa em cada kit), a economia do cliente e quanto você ganha por hora. Arredondamento: até R$ 100 de 5 em 5, até R$ 300 de 10 em 10, acima de 50 em 50." },
  { data: "2026-12-15", texto: "Ads: no 7º dia do lance automático a meta sugerida é o ROAS REAL (só pedidos pagos), não o da Shopee (que conta não pagos e sai mais alto) — sem +20% de antecipação: subir só depois de 7 dias, se bater a meta e gastar o orçamento." },
  { data: "2026-12-15", texto: "Ads: \"a meta travou a entrega\" — subiu a meta (ou saiu do automático) e em 3 dias inteiros a Shopee gastou menos de 30% do orçamento: o app não espera o 7º dia e manda baixar a meta pra média REAL (só pagos) dos 14 dias antes (nunca abaixo do mínimo), com o botão \"Baixei a meta\" (Ads, Início e Telegram). E o \"Revisar anúncio\" do funil da Rampa fica em espera por 7 dias depois de mexer no Ads (pode ser efeito do Ads)." },
  { data: "2026-12-14", texto: "App mais leve: o retrato do robô do Telegram não é mais montado a cada mudança do Início — urgente/rotina novo vai em ~2 s, o resto no máximo a cada 5 min, só com a aba visível e quando o navegador está parado (o app sempre vem primeiro)." },
  { data: "2026-12-14", texto: "Expedição: ao subir um PDF novo, as etiquetas de pedidos que já foram impressos e ainda não saíram (estão nas Guardadas) ficam numa seção à parte, \"Já impressas — pedido ainda não saiu\", e não entram no PDF novo — só se marcar \"imprimir de novo também\". O botão mostra quantas vão sair." },
  { data: "2026-12-14", texto: "Robô do Telegram — etapa 3: mensagens decoradas (🟢🟡🔴, ▲▼, barra da meta), Bom dia com menu de relatórios (Mês, Meta, Semana, Caixa, Contas, Ads, Avisos, Propostas), avisos um de cada vez assinados por quem cuida (➡ Próximo / ⏭ Pular / ⏰ Mais tarde), silêncio das 23h às 7h, dia 1 com o fechamento do mês, /produto com busca por pedaço do nome ou SKU, e as propostas da Sede com ✓ Aprovar (grava no consultor). Relógio do Supabase de 15 em 15 min (schema v79)." },
  { data: "2026-12-13", texto: "Expedição: o texto curto da etiqueta agora é por produto + COR (o de uma cor nunca vale pra outra — o kit verde saía no pedido vermelho); a cor também sai do SKU vendido; variação da Shopee e SKU com cores diferentes = etiqueta com \"Verificar itens\" e aviso vermelho na conferência; reimpressão de etiqueta antiga sai com o nome inteiro." },
  { data: "2026-12-13", texto: "Robô do Telegram — etapa 2: além dos urgentes, manda sozinho (uma vez cada) a rotina — recarga de Ads, manutenção das impressoras, contagem do estoque, reta final da meta, decisão do 7º dia do Ads, \"voltar ao que era\" com o botão ✓ Voltei (grava o ajuste), arquivo sem subir há mais de 2 dias, pedidos parados há 2+ dias esperando envio e medalha batida. O Bom dia ganhou os pedidos esperando etiqueta e, na segunda, o resumo da semana que passou." },
  { data: "2026-12-13", texto: "Robô do Telegram (etapa 1, Configuração → Telegram): Bom dia todo dia de manhã (ontem, o mês, a meta, o caixa e as 3 que mais valem), urgentes na hora, botões ✓ Paguei / ignorar / lembrar em 30 dias que gravam no app, e os atalhos /hoje /mes /meta /semana /caixa /pagar /urgentes /avisos /ads /ajuda. Os números vêm do retrato que o app grava quando o Início abre (schema v78)." },
  { data: "2026-12-13", texto: "Início ganhou o bloco Planejamento, acima do Hoje: meta do mês, contas já comprometidas no mês que vem, as próximas datas do calendário (com quantos produtos você tem pra cada uma) e os avisos de mais pra frente (fim de temporada, campanha da plataforma, capacidade da farm, limite do MEI). O \"Lucro mês a mês\" saiu do Do mês e foi pro Do ano." },
  { data: "2026-12-13", texto: "Fechamento do ano: Dinheiro → Estou ganhando? → Do ano (a mesma conta do mês somada no ano, barras verdes nos meses positivos e vermelhas no prejuízo, os 5 que mais deram lucro, marcos e relatório PDF/CSV)." },
  { data: "2026-12-13", texto: "Devoluções por produto (Análise → Devoluções): % devolvido, o que deixou de entrar e o produto perdido; acima de 5% (com 10+ vendas) vira aviso no Início porque a plataforma pode limitar o anúncio." },
  { data: "2026-12-13", texto: "Lucro por pedido (Análise → Diagnóstico): o mínimo vale pro pedido inteiro — mostra quantos pedidos pequenos ficam abaixo e o que tem neles. Cliente que volta (Análise → Evolução): quantos compram de novo, em quantos dias e qual produto traz quem volta." },
  { data: "2026-12-13", texto: "Depois da temporada (Vender mais → Hoje): perto do fim de uma data de época, mostra quanto do lucro vem dela, o Ads de época ainda ligado e as próximas datas pra lançar produto; aviso no Início." },
  { data: "2026-12-13", texto: "Reforma tributária na aba Fiscal (linha do tempo IBS/CBS e simulação dentro × fora do DAS) e limite do MEI proporcional no ano da abertura (Regras → Impostos → mês de abertura), com a referência do mês." },
  { data: "2026-12-13", texto: "Do ano: o mês em aberto ganhou a projeção tracejada (fecha em R$ X pelo ritmo até hoje). Vender mais → Hoje: as próximas datas só aparecem a partir de 75 dias antes (lançar ~45 dias antes + ~15 pra bolar o produto)." },
  { data: "2026-12-13", texto: "Calendário de vendas ganhou mais datas (Volta às aulas, Carnaval, Dia da Mulher, Festa Junina, Amigo, Avós, Cliente, Animais, Professor, Ano Novo), todas ligadas; a lista mostra a próxima primeiro e o Planejamento do Início as próximas 6 em 120 dias." },
  { data: "2026-12-13", texto: "Estoque e compras ganhou \"Parar de controlar todos os fabricados\": quem não quer controlar estoque pronto desliga tudo de uma vez (some a contagem de segunda; a produção continua contada pelas vendas)." },
  { data: "2026-12-12", texto: "Ads numa decisão só: quando uma mudança no Ads piora o que sobra por dia e o Ads ainda se paga, o cartão do Ads diz \"Voltar ao que era\" com o orçamento e a meta exatos de antes (pra cima ou pra baixo) — o aviso separado do \"Surtiu efeito?\" saiu. Se o Ads não se paga, pausar e revisar vem primeiro. O \"Manter\" no mínimo da Shopee mostra os valores." },
  { data: "2026-12-10", texto: "Minha farm ganhou o quadro Rendimento por impressora: faturado e lucro bruto por impressora (30 dias, só fabricados), uso da máquina e lucro por hora de impressora, com réguas (faturado: bom a partir de R$ 1.600; lucro por hora: bom a partir de R$ 6) editáveis em Regras, e a tabela de lucro por hora por produto — diz se o problema é o mix de produtos ou falta de venda." },
  { data: "2026-12-09", texto: "Etiqueta 10x15: o nome do produto na faixa saiu do cinza fino pro preto em negrito (6 pt), porque o cinza saía falhado na impressora térmica." },
  { data: "2026-12-09", texto: "Etiqueta 10x15: a quantidade de cada item (2×) sai numa caixinha preta maior, e o \"(N pç)\" só aparece quando o item tem mais de uma peça por unidade (ex.: kit de 3). No quadro \"Nome que não cabe na etiqueta\" aparecem os pedidos em que o produto está, pra abrir o pedido e escolher a abreviatura certa." },
  { data: "2026-12-08", texto: "De onde vieram as vendas: o Painel do anúncio → Resumo mostra as vendas repartidas em Ads · GMV Max da Loja · Afiliados · Orgânico, cada uma com faturado, custo pra vender e lucro, e o total do anúncio. O Estou ganhando? ganhou a tabela \"Resultado por origem da venda\" (a mesma conta, da loja inteira), que fecha com o Sobrou pra você — assim dá pra ver se o afiliado e o Ads dão lucro. Venda de duas origens fica com o Ads; afiliado só quando o relatório confirma." },
  { data: "2026-12-08", texto: "Afiliados em todo lugar: o \"Estou ganhando?\" ganhou a linha \"− Afiliados (comissão + taxa da Shopee)\" (antes ficava dentro das Plataformas), que também aparece no Fechamento do mês, na Reunião da semana, no Por produto e no relatório Ads do mês (\"N também de afiliado\"). No Painel do anúncio → Ads, \"Vendas via Ads\" diz quantas também vieram de afiliado. O simulador da comissão usa o custo REAL do relatório (comissão + taxa de serviço, sobre o valor com cupom). \"Vale convidar\" agora pede 5 pedidos concluídos em 90 dias, 1 nos últimos 30 e margem depois da comissão acima da sua margem mínima. Relatório de afiliados com mais de 7 dias vira aviso no Início. Expedição: pedido \"Em processamento\" na Shopee aparece como \"aguardando a Shopee liberar a etiqueta\", não como etiqueta faltando." },
  { data: "2026-12-08", texto: "Contas a pagar: o \"✓ Paguei\" pergunta se foi com o caixa da loja ou do seu bolso (vem marcado o último que você usou). Conta fixa ainda não confirmada abre a janela de confirmar, que já tinha essa escolha." },
  { data: "2026-12-08", texto: "Dinheiro → Contas a pagar ganhou o painel \"<mês>: o que falta pagar\": total do mês (contas fixas, parcelas e saídas avulsas), já pago, falta pagar e atrasado, a barra pago × falta, se a Conta da loja cobre o que falta (ou quanto sacar da Shopee), a lista Atrasadas / Esta semana / Resto do mês com \"✓ Paguei\" e o \"Já comprometido nos próximos meses\" (fixas + parcelas dos 3 próximos). A Projeção de caixa mudou pra \"1 · Quanto eu tenho\", com o menor saldo dos próximos 3 meses sempre à vista." },
  { data: "2026-12-08", texto: "Sobra por venda depois do Ads: sobra positiva não é mais aviso (o Ads se paga — R$ 1 que volta R$ 1,71 de lucro é bom). Só avisa vermelho quando o Ads come todo o lucro (sobra ≤ 0), e mesmo assim espera o Ads terminar de medir (aprendizado, conferência, anúncio limitado ou voltando). O lucro mínimo voltou pro lugar dele: o preço, sem Ads. Saiu o diagnóstico \"Ads se paga, mas sobra pouco\", e a proposta \"o Ads leva X% do lucro\" só aparece quando algum anúncio está com o Ads no prejuízo. Regra: o Ads manda no Ads, o preço manda no preço." },
  { data: "2026-12-08", texto: "Taxa REAL da Shopee: pedido que já caiu no Meu Saldo (Extrato importado em Atualizar dados) usa o valor que caiu de verdade no lugar da taxa oficial — a comissão do afiliado já vem descontada pela Shopee e não sai de novo. A linha \"− Plataformas\" do Estou ganhando? mostra a conferência (estimado × real, pedido a pedido). Falha por produto: a taxa olha os últimos 60 dias e só avisa com 3 falhas em 30 dias ou se passar da reserva em 10 pontos — falha espaçada não avisa." },
  { data: "2026-12-08", texto: "Acerto das falhas: o \"Estou ganhando?\" ganhou a linha \"± Falhas de impressão\" (o que as vendas reservaram pra falha − o que as impressões que falharam custaram, desde 05/12) — sobra vira lucro, falta sai do lucro; o preço nunca baixa por isso. Produção → Registro de impressões mostra a falha REAL de cada produto × a reserva do cadastro (15%); acima da reserva vira aviso pra conferir impressora/filamento/arquivo e só então \"usar N% no custo\". Manutenção e acabamento: reservado nas vendas × o que foi lançado no Caixa (categoria nova \"Acabamento\"), desde o início — essas saídas saíram das contas fixas pra não contar 2×." },
  { data: "2026-12-07", texto: "Relatório Ads do mês com cruzamento: a GMV Max da Loja só fica com as vendas pagas que NÃO foram creditadas ao Ads de outro anúncio (a mesma venda nunca conta 2×); bloco \"Conferência com o Estou ganhando?\" (lucro bruto do mês × lucro creditado ao Ads, avisa se não bater); e colunas \"O Ads trouxe a mais\" (ritmo sem Ads × dias com Ads) e \"Sobrou de verdade\" — retorno 1× quer dizer que o Ads levou todo o lucro do produto." },
  { data: "2026-12-07", texto: "Metas com medalhas (menu Metas): a meta do mês sai sozinha da média dos 3 últimos meses fechados — Bronze = a média, Prata +10%, Ouro +20%, Diamante +35%, e o selo de Recorde pra quem passa o melhor mês. A meta fica parada o mês todo; tem meta do dia e da semana ao vivo (a semana sobe de nível quando bate), sequência de dias, reta final nos últimos 5 dias e a medalha só vale com o Sobrou pra você positivo. Meta de lucro = média do Sobrou + 10% (ou sair do vermelho). Pergunte \"como está a meta?\"." },
  { data: "2026-12-07", texto: "Vendas lançadas só no Caixa (venda particular, encomenda) entram no \"Estou ganhando?\" — faturado e lucro sem custo, listadas no detalhe do Faturado e na linha \"Lançadas no Caixa\" por canal. O limite do MEI continua só pelos pedidos." },
  { data: "2026-12-07", texto: "Financeiro sincronizado: o lucro de cada venda é UMA conta no app inteiro (Resultado, Por produto, Curva ABC, relatórios, Afiliados, Live, Análise); Metas compara com o faturado dos pedidos e o \"Sobrou pra você\" (o caixa vira só informação); falhas de impressão contam como material a recomprar; e a pergunta \"qual meu lucro?\" responde com a mesma conta do Estou ganhando?, com as contas fixas." },
  { data: "2026-12-07", texto: "Do faturamento ao lucro: as parcelas da impressora/equipamento aparecem à parte (embaixo do resultado e no detalhe de Contas fixas) — não entram em Contas fixas porque a impressora já está no custo de cada peça como \"máquina\"." },
  { data: "2026-12-07", texto: "Vendas passadas não mudam mais quando o cadastro muda (SQL v77): cada venda guarda o custo e as taxas do dia em que entrou no app. Trocar filamento, embalagem ou custo vale só pras vendas novas. Se o custo estava ERRADO, dá pra \"recalcular com o custo de hoje\" o período, em Do faturamento ao lucro. Conta fixa de mês já confirmado no Caixa usa o valor confirmado. E a linha \"− Custo dos produtos\" mostra de que é feito o custo e quanto dele não saiu do caixa (máquina e reserva)." },
  { data: "2026-12-07", texto: "\"Do faturamento ao lucro\": cada linha da tabela abre o detalhe ao clicar — devoluções do período (pedido, produto, valor), produtos com faturado/plataformas/impostos/custo/lucro, Ads por anúncio e a lista das contas fixas e parcelas." },
  { data: "2026-12-06", texto: "Consumíveis (Simular custo e Cadastro de produtos) agora avisam: a quantidade é de 1 unidade vendida, não da mesa inteira — argola = 1 por chaveiro; cola = só a parte de um chaveiro." },
  { data: "2026-12-05", texto: "Venda física com vários produtos: em Atualizar dados → Venda física dá pra \"+ Adicionar outro produto\" na mesma venda; vira um pedido só (conta certo no ticket médio e em comprados juntos) e o × apaga a venda inteira." },
  { data: "2026-12-05", texto: "Estoque pronto pela contagem da semana: toda segunda o Início pede pra contar o que tem pronto (Estoque e compras → Inventário, aba Estoque pronto); o estoque vira o contado e o app mostra quanto foi impresso desde a contagem anterior. Registro de impressões: só precisa lançar as FALHAS — as mesas boas o app estima pelas vendas (taxa = falhas ÷ mesas + falhas)." },
  { data: "2026-12-05", texto: "Produto em várias mesas (ex.: letras rendem 60, chaveiro 24): o lote é a rodada completa (24), e o \"Você mudou no cadastro\" mostra as mesas (\"Letras rende 60 + Chaveiro rende 24 → 24 por rodada\") em vez de \"peças por mesa 12 → 60\"." },
  { data: "2026-12-05", texto: "Expedição: \"Qual produto é?\" conta uma confirmação por pedido (clicar várias vezes no mesmo pedido não soma) e mostra \"✓ confirmado · desfazer\". Nome de produto que não cabe na etiqueta pode ganhar um texto curto (guardado por produto, só na etiqueta)." },
  { data: "2026-12-05", texto: "SKU aprendido: quando o SKU da plataforma não é o SKU exato de um produto (ex.: CH-OC CH-OC-BP), a Expedição pergunta \"é este produto?\" (É esse / Não, é outro). A resposta vale também nos pedidos importados — vendas, estoque e lucro — e o app pergunta de novo até 3 confirmações; depois para." },
  { data: "2026-12-05", texto: "Expedição mostra como exportar cada arquivo (Olist: pedidos de hoje em Atualizar dados e etiquetas pelo filtro Faturado, sem período; Shopee: A enviar, últimos 15 dias) e, antes do PDF, quantos pedidos a Olist diz que faltam sair — faturados, nota pendente e os parados há 2+ dias." },
  { data: "2026-12-05", texto: "Expedição confere antes de imprimir: rastreio da etiqueta × Shopee (não bate = para), etiqueta repetida, Shopee × Olist com itens diferentes e a situação da Olist (Faturado sem etiqueta = faltou; Pronto para envio = reimpressão; Preparando envio = nota pendente). A etiqueta ganhou \"Desp. dd/mm\" e tudo sai na ordem da data limite de despacho." },
  { data: "2026-12-05", texto: "Expedição virou item próprio em Operação: sobe o PDF de etiquetas e o arquivo da Shopee (confere pedido a pedido), imprime, e as etiquetas ficam guardadas 7 dias pra reimprimir um pedido só — somem quando o pedido vira Enviado. Dado do cliente nunca vai pro banco: o desenho da etiqueta fica só no aparelho." },
  { data: "2026-12-05", texto: "Etiquetas com SKU: a faixa ficou discreta (letra menor que a do endereço, uma linha por item) e pedido sem itens mostra só \"Verificar itens\" — a etiqueta vai pro cliente." },
  { data: "2026-12-05", texto: "Estoque e compras → Etiquetas e separação: o PDF de etiquetas da Olist (4 por folha A4 ou uma por página) vira uma etiqueta 10×15 por página com a faixa \"Pedido N · X peças\" e cada SKU com o nome, + a lista A4 de separação com o total por SKU. Os itens vêm do exportado de pedidos a enviar da Shopee (lido na hora, nada gravado) ou dos pedidos já importados." },
  { data: "2026-12-05", texto: "Curva XYZ por cor: produto com a variação Cor na Ficha ganha uma linha por cor embaixo (parte das vendas, manter e reimprimir por cor, \"tem X → faltam Y\" com estoque controlado); cor sem venda = sob pedido." },
  { data: "2026-12-05", texto: "Minha farm → \"Hora de mais uma impressora?\": ocupação pelas vendas de 14 dias, ritmo (4 semanas × 4 antes) e quando lota, o que custa ficar sem (horas que faltam × lucro por hora de impressora) e em quantos meses uma nova se paga. Aviso no Início com a farm a 90% ou lotando em 30 dias e se pagando em 6 meses; no pico de temporada sugere mais horas ou estoque antes de comprar." },
  { data: "2026-12-05", texto: "A Curva XYZ (e o estoque sugerido) agora conta em PEÇAS por produto: Kit 3 + avulso somam no mesmo chaveiro e o kit de produtos diferentes abre nas peças. A Curva ABC já abre com \"Agrupar por produto pai\" ligado." },
  { data: "2026-12-05", texto: "O ⇄ Filamentos ganhou \"Tempo de impressora\": você digita quanto o lote leva em cada filamento (ex.: PLA 5h30, PETG 9h) e o app soma filamento + energia + máquina pelo tempo; com a farm lotada (≥ 80% das horas usadas pelas vendas) as horas a mais custam o lucro por hora de impressora da loja. Quando outro filamento rende ≥ R$ 5/mês a mais, vira uma oportunidade no Início (só sugestão)." },
  { data: "2026-12-04", texto: "Anúncio que \"voltou ao normal\" depois de limitado pela plataforma ganha uma semana de \"voltando\": preço e Ads ficam em espera, e no 7º dia o app compara com as semanas ANTES da limitação (≥ 75% = libera; abaixo espera até o 14º; no 14º abaixo da metade avisa que a plataforma ainda pode estar segurando). Os dias limitados ficam fora das contas." },
  { data: "2026-12-02", texto: "Subir ou voltar degrau no Preço dinâmico agora mostra a mesma tabela do Otimizar: cada item do anúncio (1 un., Kit 2, Kit 3…) com o preço da promoção de → para, o desconto e o lucro por venda." },
  { data: "2026-12-01", texto: "Afiliados → Parceiros ganhou \"Quem já vende pra você\": cada afiliado do relatório da Shopee com pedidos, lucro depois da comissão, o que vende e a tendência; quem tem 3+ pedidos com lucro e não é parceiro aparece como \"vale convidar\" (e vira um aviso no Início)." },
  { data: "2026-11-30", texto: "O cartão \"Subir os dois juntos\" ganhou \"Fiz só o preço\" e \"Fiz só o Ads\": dá pra subir só um; o outro fica como está e é avaliado de novo junto, no mesmo dia, 7 dias depois (relógio único)." },
  { data: "2026-11-30", texto: "Sobra por venda depois de todo o Ads: pra todo anúncio, com Ads próprio ou pela GMV Max da Loja — lucro por venda (pedidos pagos de 30 dias) − Ads por venda (próprio + o que a GMV Max da Loja gastou no produto) = sobra. Aparece no Painel do anúncio (linha \"Por venda\" e quadro por item: 1 unidade, kits e o anúncio inteiro), na lista de Anúncios (coluna Sobra/venda) e na Página do produto. Início: sobra ≤ 0 = \"vendendo no prejuízo depois do Ads\" (Resolver); abaixo do lucro mínimo = \"quase no zero a zero\" (Atenção) — decide pelo 1 unidade quando ele vendeu 3+, senão pelo anúncio inteiro; só com 5+ vendas e Ads no meio." },
  { data: "2026-11-30", texto: "Produto que vende pela GMV Max da Loja também é otimizado: (1) o aviso \"vende bastante, mas lucra pouco\" não manda mais oferecer kit quando o anúncio já tem kit 2/3 — sugere o Otimizar preço; (2) o Otimizar aceita quem vende pouco mas sempre (10 a 14 vendas pagas em 14 dias): sobe +5% e decide com 15 vendas ou aos 21 dias; (3) o que a GMV Max da Loja gastou em cada produto (arquivo próprio) entra no \"sobrou por dia\" do anúncio — Otimizar, Surtiu efeito e teto medem certo." },
  { data: "2026-11-30", texto: "Preço e Ads andam juntos (lib/precoEAds.js): (1) o teto de Ads da loja virou referência — anúncio que se paga (retorno ≥ 1,3× pelos pedidos pagos, sobrou/dia do anúncio positivo e não caindo, 7 dias medidos) sobe o Ads sozinho, mesmo com a loja no vermelho; (2) o \"Aumentar +20%\" pede retorno ≥ 1,3× (não mais 7 vendas); (3) os dois pedem subir e a medição tem ≥ 15 vendas pagas = aviso \"subir o preço e o Ads juntos\" com o botão \"Fiz os dois na Shopee\"; o preço pede voltar = o Ads espera; (4) relógio único — o preço mede a partir da última mudança, dele ou do Ads; (5) piorou depois da subida junta: vendas caíram = volta o preço; vendas mantidas = volta o Ads primeiro e o preço é medido de novo em 3 dias; emergência volta os dois." },
  { data: "2026-11-30", texto: "Atualizar dados → Afiliados (conversão de pedidos) agora diz que período exportar: 1º envio = últimos 30 dias; depois, do pedido de afiliado PENDENTE mais antigo (pra ele virar concluído/cancelado) — ou, sem pendente, do dia seguinte ao último envio — até ontem. Repetir dias não soma 2× (vale o envio mais novo de cada pedido)." },
  { data: "2026-11-30", texto: "Saque da Shopee lançado à mão (⇄ Sacar pra conta da loja) não duplica mais quando o Extrato do Meu Saldo é importado: se já existe um saque da mesma carteira, mesmo valor, até 3 dias de diferença, o do extrato é pulado (o resumo diz \"já lançado à mão\"). Caixinha do banco com resgate imediato continua sendo a Conta da loja; o rendimento entra como + Entrada \"Outras entradas\"." },
  { data: "2026-11-29", texto: "Painel do anúncio → Resumo → \"Tudo que o app está olhando\" ganhou a linha Custo: quando o custo de hoje é diferente do custo do dia em que o preço foi salvo, mostra \"R$ 3,20 → R$ 2,80 desde dd/mm\" e o lucro por venda agora (+R$ 0,40, +7%), com \"✓ visto\". E o app passou a guardar o que mudou no cadastro (filamento PLA → PETG, embalagem, tempo, peso, frete, impressora) ao salvar o produto ou trocar o filamento em lote — aparece nessa linha e na aba Ações do anúncio. Só daqui pra frente: mudanças antigas não têm o motivo." },
  { data: "2026-11-29", texto: "Compra de embalagem no mesmo formulário da compra de material (schema v75): Dinheiro → \"Compra de material / embalagem\" ou \"+ Compra\" na linha da embalagem (Estoque e compras → Insumos → Embalagens). A saída entra no caixa na categoria Embalagem (à vista ou parcelada) e o preço por unidade da embalagem vira a média das 3 últimas compras, como no filamento — os produtos atualizam sozinhos." },
  { data: "2026-11-29", texto: "O teste de 15 dias da comissão de afiliado se responde sozinho pelo relatório da Shopee: sem venda de afiliado no teste = como se não tivesse afiliado → sugere +1 ponto (se ainda deixar metade do lucro); com venda, sugere +1 só se o lucro desses pedidos (já sem a comissão) cresceu 10% ou mais sobre os 15 dias antes — senão, manter (a Shopee pode não deixar voltar o %). Se o relatório ainda não cobre o fim do teste, o aviso pede pra importar. Teste de um anúncio só conta os pedidos com aquele produto." },
  { data: "2026-11-29", texto: "Vender mais → Afiliados ficou em 3 abas: 1 · Está compensando? (a frase do período, pedidos concluídos, comissão paga, lucro antes e depois do afiliado, por produto, por afiliado, pendentes e o gráfico Vendas por origem — que agora lê o relatório da Shopee), 2 · Comissão (o % da loja, o teste de 15 dias e a tabela por anúncio) e 3 · Parceiros (parceiros, amostras, sugestões e a proposta pra um afiliado). Cada aba tem a bolinha dos avisos dela." },
  { data: "2026-11-29", texto: "Afiliados de verdade: Atualizar dados → Shopee → \"Afiliados (conversão de pedidos)\" lê o relatório da Shopee (concluídos e pendentes; reenviar atualiza o status). Cada pedido é ligado ao pedido da Olist pelo número: a comissão + a taxa de serviço (14% da comissão) saem do lucro e do repasse daquele pedido, e o Caixa é refeito. Vender mais → Afiliados → Resultado mostra os pedidos concluídos (diretos × indiretos), o valor vendido, a comissão paga, o lucro antes e depois do afiliado por produto e por afiliado, e os pendentes à parte. Aprendido com o 1º arquivo: a comissão é sobre o valor JÁ com o cupom da loja e o pedido indireto paga bem menos (1,2% contra 4%)." },
  { data: "2026-11-29", texto: "Ciclo do Ads (Vender mais → Ads, no topo): você escolhe o dia de pausar (padrão 20) e o de religar (padrão 1º), com troca de datas por mês. No dia de pausar o Início avisa com a lista dos anúncios com Ads ligado (✓ pausei em cada um ou \"Pausei todos\"); no dia de religar, a lista dos MESMOS que você pausou (✓ religuei / \"Religuei todos\"). Durante a pausa o Ads não dá aviso e os dias não contam; a GMV Max da Loja nunca entra. O relatório compara por dia: Ads ligado × pausado (pedidos, faturado, lucro bruto, Ads e o que sobrou). Também: Ranking e Promoções salvas saíram (a Curva ABC responde o que mais dá lucro); o simulador de promoções ficou com Desconto direto e Frete grátis." },
  { data: "2026-11-29", texto: "Análise → Carrinhos abandonados ganhou o \"Cupom de recuperação\": você guarda só o % e até quando vale (quantidade opcional) do cupom que mandou pra quem deixou o carrinho, e o app acha nos pedidos importados quem usou — pedido da plataforma, dentro da validade, com o desconto do pedido igual ao % do cupom. Mostra usos (\"6 de 10\"), faturado, desconto dado, lucro bruto desses pedidos e pedidos por dia × os 7 dias antes. Se o % for igual a um cupom ativo da loja, avisa que não dá pra separar; o número da Shopee (\"Shopee diz\") vale por cima." },
  { data: "2026-11-28", texto: "Consultor: as propostas agora são por ANÚNCIO (produto + variações, kit, ou anúncio com vários itens com todas as opções juntas, com a quebra por opção). Anúncio marcado como limitado pela plataforma não vira proposta de queda (o pacote explica \"limitado desde dd/mm\"); se o app só desconfia, vira a pergunta \"a plataforma limitou?\" com Sim/Não. A proposta do Ads pesando no lucro já vem com a lista por anúncio: gasto, vendas via Ads (só as pagas), quanto sobrou depois do Ads e o retorno — no prejuízo primeiro, de época e limitado marcados." },
  { data: "2026-11-22", texto: "Análise → Diagnóstico: o \"E se o ticket médio fosse maior?\" virou META DE TICKET DO MÊS — base = o ticket do mês que fechou, degraus +10% (meta), +20% (bom) e +35% (ótimo) de R$ 5 em 5, parados o mês inteiro (gravados no dia 7), com o andamento do mês (\"faltam R$ X por pedido\") e o histórico meta × real. A compra mínima do cupom passou a mirar os mesmos degraus (34,90 · 39,90 · 44,90…)." },
  { data: "2026-11-22", texto: "Anúncio limitado pela plataforma: quando o Ads ligado para de gastar (gastava 80% ou mais do orçamento e passa 2 dias abaixo de 30%) ou as impressões caem pela metade, o app pergunta se a Shopee limitou o anúncio (e mostra as devoluções dos últimos 14 dias). Marcado — ou pelo botão ⚠ no Painel do anúncio —, preço (Rampa/Otimizar) e Ads ficam em espera, os avisos do anúncio saem do Início e fica um só; a cada 7 dias ele pergunta se ainda está limitado." },
  { data: "2026-11-20", texto: "Dinheiro → 1 · Quanto eu tenho mostra o CAPITAL DE GIRO: quanto a loja precisa ter pra rodar (repor o material vendido, contas dos 30 dias, impostos, e o material e o Ads das próximas 14 dias — o tempo que o dinheiro de uma venda demora pra voltar) × quanto você tem. O que passa disso é a folga além do giro (que continua não sendo lucro)." },
  { data: "2026-11-20", texto: "A aba Dinheiro virou 3 perguntas: 1 · Quanto eu tenho (onde está o dinheiro, quanto já tem dono e se precisa sacar da Shopee pra pagar as contas da semana), 2 · Estou ganhando? (o lucro do mês, mês a mês e quanto do seu dinheiro ainda falta voltar) e 3 · Lançamentos e contas. As parcelas do mês agora descontam no \"Sobrou pra você\" (menos filamento, embalagem, mercadoria e impressora, que já estão no custo)." },
  { data: "2026-11-20", texto: "Dinheiro → Resumo: o \"Livre no caixa\" não é lucro. A tela agora explica a diferença: lucro somando os meses + dinheiro que você colocou + contas pagas do seu bolso + diferença de tempo (Ads por recarga, material comprado antes, a liberar) = livre no caixa." },
  { data: "2026-11-20", texto: "Na promoção agora se digita o PREÇO (não o %): o cliente paga exatamente o preço do app e o desconto é só o que a plataforma mostra. Os preços novos do Otimizar, da rampa do anúncio inteiro e das variações que sobem junto vão pro final que atrai (,49 ou ,90, sem passar de dezena à toa)." },
  { data: "2026-11-20", texto: "Prévia do Otimizar preço mais clara: mostra o preço cheio (não muda), a promo que você troca e o que o cliente paga de verdade — a promo é % inteiro, então o cliente paga alguns centavos acima do preço calculado, e o lucro já é por esse valor." },
  { data: "2026-11-18", texto: "Otimizar preço mostra \"de quanto pra quanto\" em cada item do anúncio antes de subir ou voltar (no Ligar e subir +5% e na confirmação do Subir/Voltar): preço, a promo que muda na plataforma (preço cheio fixo), o que o cliente paga e o lucro por venda de cada um — avulso e variações, ou cada opção do anúncio com vários itens." },
  { data: "2026-11-18", texto: "Otimizar preço num produto com variações: quando o avulso sobe acima do preço salvo, o kit 2, kit 3… do mesmo anúncio sobem no mesmo % (cada um sobre o próprio preço salvo) — o \"+5%\" vale pro anúncio todo. Kits de produtos diferentes são outro anúncio e não sobem junto." },
  { data: "2026-11-18", texto: "Rampa de preço virou Preço dinâmico, com fases (Lançamento, No alvo, Otimizar preço, Temporada, Entressafra). Otimizar preço (você liga por anúncio, também no Painel do anúncio → Preço): ao ligar, lê os pedidos dos últimos 14 dias e diz se dá pra subir +5% na hora; depois de cada subida compara o que sobrou por dia depois do Ads (7 dias + 15 vendas pagas; no meio, até 14 dias ou 40): ≥ 100% sobe de novo (+8% se as vendas quase não caíram), 85–100% mantém (\"trabalha menos e ganha quase igual\"), < 85% volta e o degrau de antes vira o preço bom por 30 dias; prejuízo volta já a partir do 3º dia. Sem teto (confirma a cada +20%), só a promo muda na plataforma, e uma mudança por vez com o Ads. Na temporada, corrige pelo crescimento dos outros produtos de época. O antigo \"testar acima do alvo\" saiu." },
  { data: "2026-11-14", texto: "Teste de 15 dias da comissão de afiliado agora se responde no próprio cartão (Início e Vender mais → Hoje): \"Ninguém se afiliou nem vendeu\" / \"Teve afiliado ou venda\"; depois \"Subi pra X% na Shopee\" (grava e recomeça o teste) ou \"Manter X%\" (para de perguntar). Na aba Afiliados o Acompanhamento sobe pro topo quando tem teste pra responder, e o \"Ver em Afiliados\" rola até o anúncio." },
  { data: "2026-11-08", texto: "Ficha do anúncio com vários itens ganhou o ✎ no SKU de cada linha (igual à Ficha de um item): muda o SKU do item da opção (produto, variação ou kit) e vale em todo o app; não deixa repetir o SKU de outro item." },
  { data: "2026-11-08", texto: "Excluir um anúncio com vários itens agora pergunta quais kits dele saem junto: os criados pelo Montar combinações, sem venda e fora de outro anúncio, já vêm marcados; produtos e variações nunca saem por aí." },
  { data: "2026-11-08", texto: "Toda tela com bolinha no menu agora mostra no topo a faixa \"Avisos desta tela\" com os avisos que geram a bolinha (ignorar, lembrar em 30 dias e \"ver\" quando o aviso leva a um lugar específico). O Resumo do Dinheiro mostra também os de Lançamentos (contas atrasadas, contas dos próximos 7 dias, recarregar o Ads)." },
  { data: "2026-11-08", texto: "Aviso que é só informação (ex.: \"Surtiu efeito: melhorou\") ganhou \"✓ visto\": no Início e no cartão Surtiu efeito? do Painel do anúncio. Marcar tira o aviso do Início, das bolinhas e da Sede; só volta com um resultado novo." },
  { data: "2026-11-06", texto: "Dinheiro ganhou a aba Resumo (abre primeiro): Total da loja com a Conta da loja, Shopee e TikTok (cada marketplace com ⇄ Sacar e + Recarga de Ads); \"Desse total, de quem é cada parte\" calculado sozinho — repor material (vendas desde o início − compras de material e embalagem lançadas), recompra de revenda, contas dos próximos 30 dias, impostos e o Livre (lucro); lucro mês a mês e próximos 7 dias. O Separar/Usar da caixinha Insumos saiu (o que foi separado fica no histórico). Caixa virou Lançamentos, com a projeção recolhida; Contas fixas e parcelas virou Contas a pagar." },
  { data: "2026-11-06", texto: "Teto de Ads da loja passou a ser POR MÊS: conta o gasto do dia 1º até hoje e zera na virada do mês (antes eram os últimos 30 dias). A faixa da tabela usa o maior entre o faturamento do mês anterior e o ritmo deste mês (a partir do dia 7), pra loja não ficar sem verba no começo do mês; aumentar um Ads é conferido pelos dias que faltam do mês. Vale na aba Ads, no Início, em Vender mais → Hoje e em Vendas do mês." },
  { data: "2026-11-05", texto: "Todo alerta ganhou \"ignorar\": no Início (inclusive as 3 que mais valem e os urgentes), Vender mais → Hoje, Avisos desta tela, Painel do anúncio (Resumo e Ads) e no detalhe da aba Ads. O alerta some de tudo (bolinha, Sede) e só volta se a SITUAÇÃO mudar — dia que avança e valores não contam. \"Ignorados por você\" no fim do Pra fazer, com \"mostrar de novo\"." },
  { data: "2026-11-05", texto: "Ads já encerrado não gera mais aviso: o \"Ads não se paga há 2 semanas\" da Rampa só vale com o Ads ligado (o resultado do período antigo fica só no histórico). Atualizar dados ganhou a faixa \"Avisos desta tela\" explicando a bolinha do menu." },
  { data: "2026-11-05", texto: "Ads pelo método do Luan: três réguas de ROAS por produto (mínimo = empate · ideal = sobra 15% · excelente = sobra 30%) com quanto sobra hoje; \"bateu a meta?\" pelo ROAS da Shopee e \"se paga?\" só pelos pagos; decisão de 7 dias com valor exato (bateu e gastou → +20% no orçamento e na meta; bateu e não gastou → meta −10%, nunca abaixo do mínimo; não bateu e gastou → meta = o que bateu + 15% e orçamento pela metade; não bateu e não gastou → teto). Abaixo do mínimo = pause e revise (2 vezes = desative). Fim de mês segura. Orçamento mínimo R$ 15. Campeão (curva A, ≥ 1/dia, ≥ 3× os outros) × reserva (GMV Max da Loja, meta 30). Início: 7º dia com Manter / Encerrar. Pergunte \"ROAS do <produto>\"." },
  { data: "2026-11-05", texto: "Painel do anúncio: o Medidor do Ads mostra a configuração atual (orçamento/dia, meta, equilíbrio, meta sugerida), e o Diagnóstico comercial ganhou a linha \"Carrinho × venda\" (carrinho → pedidos do último Desempenho × a referência, com uma leitura: normal, esperando campanha nos próximos 7 dias, ou conferir frete/prazo/variação). Só acompanhamento, sem aviso no Início." },
  { data: "2026-11-01", texto: "Cadastro de produto ganhou a etapa \"Concorrência\" (depois de Variações): o preço que o concorrente cobra em cada canal, pro avulso e cada variação, numa tabela só. Grava ao sair do campo e vale no mesmo lugar do 2º Por quantidade (teto da escada, referências do 1º Avulso, Painel do anúncio). Embaixo, a faixa da busca (menor e maior preço) por canal, que vai pra Régua de preço × concorrência do Painel do anúncio." },
  { data: "2026-11-01", texto: "Cadastro de produto em etapas: 1 O que é → 2 Custo (produção com fatiador/mesas/artesanal, ou compra) → 3 Embalagem (marketplace + orgânico) → 4 Quando vende → 5 Variações → 6 Fiscal → Pronto (\"Precificar este produto\" leva ao 1º Avulso). A etapa 1 já salva o produto; dá pra pular e voltar clicando na barra. Cores ficam na 3º Ficha; desconto e regras no passo a passo de preço." },
  { data: "2026-11-01", texto: "Estoque por COR (schema v74): produto com a variação \"Cor\" na Ficha do anúncio tem o estoque separado por cor. Em Estoque e compras aparece \"Preto 10 · Vermelho 9\" e, ao abrir, a tabela por cor. As vendas baixam da cor pelo sufixo do SKU. Estoque inicial, inventário, ± ajuste e \"Pôr no estoque\" da impressão pedem a cor. O que já existia fica \"sem cor\" até um inventário contando cada cor (aí vai a zero sozinho)." },
  { data: "2026-11-01", texto: "Registro de impressões com produto em várias mesas: imprimir UMA mesa (ex.: só os leões) agora guarda as partes prontas. Quando todas as mesas têm partes pra fechar um conjunto, o app pergunta \"Pôr no estoque de prontos?\" com os conjuntos completos. Embaixo da mesa aparece \"Partes prontas: Leão 4 · Letreiro 0 → faltam 4 Letreiro\", com \"acertar\" pra corrigir à mão." },
  { data: "2026-11-01", texto: "Configuração → Regras → Telas que você não abriu: o app lista as telas sem abrir em 30 dias (pelo registro de uso) e você vota concordo (pode tirar) / não concordo (fica). Nada some sozinho — o voto vai no \"Levar pro Claude\"." },
  { data: "2026-11-01", texto: "Caixinha Insumos (Dinheiro → Caixa): a antiga Reserva de produção com outro nome — dinheiro separado pra comprar filamento, material e embalagem. Nada sai do caixa; o saldo mostra quanto está livre. \"+ Separar\" / \"Usar\" no cartão, e na − Saída de filamento marque \"Pago com a caixinha Insumos\". As 6 caixinhas com distribuição do mês saíram (complicavam demais)." },
  { data: "2026-11-01", texto: "Surtiu efeito? Toda mudança no anúncio (degrau da rampa, ligar/ajustar/despausar o Ads, crescer de propósito) ganha um veredito pelo que SOBROU depois do Ads por dia, antes × depois (o dia da mudança fica fora). Leitura no 7º dia: melhorou (≥ 110%) ou piorou (< 75%)/prejuízo fecha já; mediano espera 14 dias; menos de 7 vendas pagas em 7 dias também espera 14. Na temporada fecha no 7º dia e o antes é de 7 dias. Aparece no Painel do anúncio → Resumo e no Início. Ads piorou depois de mexer no Ads = voltar 1 degrau; enquanto confirma, o Ads não sugere outra mudança." },
  { data: "2026-11-01", texto: "Régua nova do aumento do Ads: retorno 1,0–1,3× o equilíbrio = manter; 1,3–2× = +20%; ≥ 2× = +30%; e só com 7+ vendas PAGAS por semana (pelos pedidos do ERP) — menos que isso o retorno pode ser sorte." },
  { data: "2026-11-01", texto: "Crescer de propósito: botão por anúncio (Ads e Painel do anúncio) pra aceitar o Ads abaixo do equilíbrio por 14 dias, com um limite de prejuízo por semana. Enquanto vale, o app não pede reduzir/pausar; passou do limite = Resolver no Início; no 7º dia, aviso pra conferir o resultado; vence sozinho." },
  { data: "2026-11-01", texto: "Rampa × Ads, uma mudança por vez: (A) depois que o preço muda pela rampa (subida, descida, ajuste do degrau), o Ads calcula o preço e o lucro reais só com as vendas pagas desde a mudança (a partir de 3); até lá, o período todo. (B) Mudar o degrau conta como mexer: o Ads espera 7 dias antes de sugerir aumentar ou reduzir; e a rampa não sugere subir degrau nos 7 dias depois de ligar/ajustar o Ads. (C) Painel do anúncio → Ads e o cartão do período mostram \"Preço mudou em dd/mm (rampa): vendas antes R$ X · depois R$ Y\"." },
  { data: "2026-11-01", texto: "Ads do anúncio inteiro: quando o período de Ads está numa opção que só vende dentro de um anúncio com vários itens (ex.: Kit Completo do Conjunto de Natal), as vendas pagas contam TODAS as opções do anúncio (6 + 3 + 2 = 11). E o Ads passou a usar o preço e o lucro REAIS dos pedidos pagos do período (com promo, cupom e o degrau da rampa de cada dia): retorno = lucro dessas vendas ÷ gasto, equilíbrio = ticket real ÷ lucro real. Agora o Painel do anúncio e o Resumo do mês dão o mesmo número." },
  { data: "2026-11-01", texto: "Ads: ROAS ajustado. O CSV da Shopee conta como venda via Ads pedido não pago, cancelado e compra de outro produto depois do clique. Agora as vendas via Ads de cada anúncio são, no máximo, as unidades PAGAS dele nos pedidos importados (e os \"Itens Vendidos Diretos\" do CSV, quando o arquivo traz). O número da Shopee continua guardado e aparece ao lado (\"Shopee diz 20 · 11 pagas\"). Medidor, retorno, lucro do Ads e as decisões usam o ajustado; aumentar o orçamento só com o ajustado CONFIRMADO (sem pedido ainda sem pagamento e com os pedidos das datas importados)." },
  { data: "2026-10-31", texto: "Dinheiro: uma conta só pro lucro. Dinheiro → Resultado, o Início (\"Sobrou pra você\"), a Análise → Diagnóstico e o Bom dia usam a mesma conta da tabela Do faturamento ao lucro, com nomes fixos — Lucro bruto (antes do Ads), Depois do Ads, Sobrou pra você (depois das contas fixas). Em cima aparece uma frase com o resultado (\"Outubro: faltaram R$ X — o Ads custou mais que o lucro dos produtos\"). Mês pela metade ou mês anterior pequeno não mostram % de variação (davam números absurdos). Caixa e Payoff dizem que são dinheiro do caixa, não o lucro." },
  { data: "2026-10-31", texto: "Atualizar dados: a pergunta \"estender o fim do período de Ads até dd/mm?\" só aparece quando o anúncio gastou DEPOIS do fim do período. Antes, gasto antigo de uma campanha que já tinha acabado (ex.: Kit Leão, que hoje só gasta pela GMV Max da Loja) fazia a pergunta voltar em todo envio. E o seu \"Não\" fica lembrado até aparecer gasto novo." },
  { data: "2026-10-31", texto: "Atualizar dados ganhou a sub-aba Últimas importações: todos os arquivos enviados, por tipo e marketplace, com × pra desfazer um envio errado (do mais novo pro mais antigo). Pedidos e extrato saem pelo envio em que entraram (SQL v71), o Fluxo de Caixa e o andamento do Ads são refeitos. E antes de gravar pedidos eu aviso se o arquivo parece ser de outra loja." },
  { data: "2026-10-31", texto: "Campanhas da loja (antes Campanhas do TikTok): sugiro a campanha — o maior % de desconto no produto em que os anúncios que fazem 80% das SUAS vendas (90 dias) ainda guardam a reserva da live, com as taxas, o custo e o lucro mínimo desta loja. Mostro quem fica de fora e o botão Criar com essa sugestão; abaixo de 5% digo que hoje não compensa campanha. No formulário aparece \"sugerido X% · usar\". Na Shopee a tela ainda segue a regra do TikTok (a visão por anúncio está pendente)." },
  { data: "2026-10-31", texto: "Campanhas do TikTok (Vender mais → Promoções): registro as campanhas da plataforma (desconto no produto, relâmpago, relâmpago da LIVE, desconto de frete) com o % único e os produtos. Guardo uma reserva fixa (padrão 10%) pro cupom da live: mostro anúncio a anúncio quanto sobra, até que % a campanha cabe pra todos e quem tirar pra usar um % maior. Campanha ativa comendo a live vira aviso no Início." },
  { data: "2026-10-30", texto: "Dados do fatiador: o Simular custo e o cadastro perguntam o que você vende como 1 unidade (peça ou kit/conjunto) e como imprime — uma mesa, uma mesa com AMS (gramas de cada cor + purga) ou várias mesas (partes impressas separadas, cada mesa com o filamento dela e quanto rende). Uma frase verde confere a conta na hora. No Registro de impressões dá pra registrar uma mesa só (falhou a das coroas = perde só ela) e a Otimização puxa o tempo de impressão do fatiador sozinha." },
  { data: "2026-10-30", texto: "Afiliados: cada anúncio tem uma chavinha ligado/desligado. Desligado = você removeu o anúncio da campanha na Shopee — ele não paga comissão, sai da sugestão da loja e dos avisos de afiliado, e fica numa faixa \"Sem afiliado\" no fim da tabela (o detalhe mostra como ficaria se ligar de novo)." },
  { data: "2026-10-30", texto: "Afiliados: na tabela de comissão os anúncios aptos ficam em cima; os que não compensam com o % da loja vão pra baixo, numa faixa própria, e os sem custo cadastrado no fim." },
  { data: "2026-10-30", texto: "Afiliados por anúncio: a tabela de comissão tem uma linha por anúncio (produto com as variações anunciadas, kit, anúncio com vários itens) — a Shopee põe o % no anúncio inteiro. O máximo seguro do anúncio é a média do máximo de cada variação pelas vendas de 90 dias (10 ou mais) ou das 2 mais apertadas, sempre com a trava de nenhuma variação no prejuízo ou abaixo do lucro mínimo. % antigo salvo numa variação aparece pra passar pro anúncio." },
  { data: "2026-10-30", texto: "Montar combinações (anúncio com vários itens): agora cabem até 8 itens que podem ir junto (eram 4). Com muitas combinações, começo marcando só a base, a base com cada item e a base com todos — e aviso se passar de 50 opções." },
  { data: "2026-10-30", texto: "Ficha do anúncio: o ✎ do SKU abre o campo só na linha clicada (com cores, abria em todas e fechava sozinho) e mostra o SKU novo na hora. O final do SKU (ex.: -PT) vem da opção de cor — muda tirando e criando a cor de novo." },
  { data: "2026-10-29", texto: "Pedidos da UpSeller: a loja que escolheu UpSeller em Regras sobe o arquivo de Pedidos (Exportar) em Atualizar dados, igual à Olist. O app separa Shopee, TikTok e Shein pela coluna Plataformas; cancelado por falta de pagamento vira carrinho abandonado; “Enviado” há 10 dias ou mais conta como entregue." },
  { data: "2026-10-29", texto: "Cada loja escolhe o sistema de pedidos (ERP) em Configuração → Regras: Olist, UpSeller ou nenhum (só venda física). O Atualizar dados, o Início e o Bom dia falam do sistema escolhido. A leitura do arquivo da UpSeller ainda está sendo preparada." },
  { data: "2026-10-29", texto: "Produto de revenda na Página do produto: o passo 2 virou \"Custo de compra\" (média das notas ou o custo digitado) — não pede mais detalhamento de produção nem mostra \"Simular custo\"." },
  { data: "2026-10-29", texto: "No pacote pro Claude: as ideias da equipe mostram o número de hoje (antes saía \"undefined\"), e \"lançar produto novo\" não conta mais como resolvido só porque o nº 1 caiu abaixo de 50% do lucro." },
  { data: "2026-10-29", texto: "Reserva de produção: agora mostro ao lado o caixa da loja hoje e quanto fica livre. Separar na reserva não tira dinheiro da conta — só marca a parte que é pra repor a produção." },
  { data: "2026-10-29", texto: "Afiliados, parte 2: cada anúncio pode ter um % próprio (substitui o da loja, não soma); mostro quanto o afiliado ganha por venda, o máximo seguro de cada anúncio e o mínimo da Shopee (4%). Cada comissão vira um teste de 15 dias: se ninguém se afiliou, sugiro subir 1 ponto — só se ainda deixar metade do lucro. Afiliado nunca me faz sugerir mudar preço, mas prejuízo com afiliado aparece no Início. Pergunte “quais aguentam 5%?” ou “comissão máxima do <produto>”." },
  { data: "2026-10-29", texto: "Ads: o 1º dia que quase não gastou (menos de 30% do orçamento) não conta nos 3 dias, e no 3º dia eu só peço pra conferir à noite — a ordem de pausar e revisar vem com o dia fechado." },
  { data: "2026-10-29", texto: "Afiliados: agora é UMA comissão pra loja inteira (a da Shopee). Eu sugiro o % em que os produtos que mais vendem deixam pelo menos metade do lucro pra você — pelo preço de agora e com o cupom ativo —, mostro o teto e tenho um simulador. Dá pra montar proposta pra um afiliado específico, e o Leo acompanha se o afiliado dá lucro." },
  { data: "2026-10-29", texto: "Estoque: o produto só sai do estoque quando o pedido vira ENVIADO na Olist; pago e ainda não enviado fica em “a enviar” (continua na prateleira). Também controlo o estoque dos fabricados que você marcar “tenho estoque pronto” — cada impressão com sucesso pergunta se vai pro estoque." },
  { data: "2026-10-29", texto: "Dinheiro → Resultado junta o Resumo do mês, as vendas por produto e o Payoff. A tabela do faturamento ao lucro ficou com 8 linhas e o relatório do mês tem 2 folhas: quanto sobrou e por quê, depois canal, os 5 que mais deram lucro e as contas fixas. Devoluções aparecem à parte." },
  { data: "2026-10-29", texto: "Vender mais abre no Hoje: um cartão por anúncio juntando o que a Rampa, o Ads, os Afiliados e o cupom pedem. A Análise filtra por Fabricado ou Revenda, as Regras mostram o valor atual no título e Materiais/Embalagens foram pra Estoque e compras." },
  { data: "2026-10-28", texto: "Nota de compra: o produto novo já sai com SKU sugerido (a referência do fabricante, ex. RR2200), EAN, NCM, CFOP e se tem ICMS-ST/monofásico; antes de criar, mostro o produto parecido que você já tem. O que falta (peso, preço) fica em Estoque → Completar cadastro." },
  { data: "2026-10-28", texto: "Dinheiro → Fiscal: no MEI acompanho o limite do ano; no Simples calculo a alíquota efetiva pelos 12 meses e o DAS do mês separando o que tem ST e monofásico (pagam menos). É estimativa — confira com o contador." },
  { data: "2026-10-28", texto: "Resumo do mês ganhou a tabela “Do faturamento ao lucro”: faturamento cheio, descontos, taxas, impostos, custo, Ads, contas fixas e o lucro líquido — por mês, 3 meses, ano ou desde o início, com PDF e CSV." },
  { data: "2026-10-28", texto: "No cadastro de produto de revenda dá pra calcular o custo por unidade pelo total da compra (ex.: caixa com 24 por R$ 138 = R$ 5,75 cada), como já era em Embalagens e Materiais." },
  { data: "2026-10-28", texto: "Nota de compra também pelo PDF (DANFE), quando não tiver o XML — confira os valores antes de gravar. Preços salvos e Anúncios mostram no topo os avisos que geram a bolinha do menu, com “lembrar em 30 dias”, e o custo mudou tem “✓ visto”. Rampa em “não acompanhar” cala todos os avisos daquele anúncio." },
  { data: "2026-10-28", texto: "Cada setor (Financeiro, Comercial, Operação) tem uma nota da semana de 0 a 10, sempre mostrando de onde vem — contas em dia mas pagas do seu bolso não dão 10. A seta compara com a semana passada (precisa do SQL v68)." },
  { data: "2026-10-28", texto: "A equipe ganha estrelas com o que vocês aprovam (★ +1) e com o que dá certo (★ +3); quem junta o bastante fica pronto pra promoção — sempre aprovada por vocês na Sala de reunião, que também mostra a pauta, a opinião dos gerentes e o ranking do mês." },
  { data: "2026-10-28", texto: "A Sede tem agenda: às 9h faço a reunião do Bom dia na TV com os gerentes (ontem + as 3 coisas que mais valem dinheiro), segunda às 10h a reunião da semana, dia 1 o fechamento com a Bia, café, almoço em turnos, coleta às 16h e festa no último dia do mês. Clique na TV pra ver a ata." },
  { data: "2026-10-27", texto: "Sede nova em perspectiva: Diretoria só com os CEOs, sala própria do Gerente Geral (eu), Reunião, Live, Financeiro (Bia, Lia na Shopee, Kai no TikTok), Comercial, Operação (Téo, Ivo nas impressoras, Duda na expedição, Rui na revenda) e Recepção (Zé, copa e o pallet da coleta). Clique numa sala pra entrar nela." },
  { data: "2026-10-26", texto: "Caixa em carteiras: Conta da loja (banco — vendas físicas e orgânicas caem direto nela) e uma por marketplace. Na Shopee separo Liberado × A liberar × A caminho pelo Extrato do Meu Saldo (Atualizar dados); o saque vira transferência pra Conta da loja e não conta como venda nem gasto." },
  { data: "2026-10-26", texto: "O que vai pro Caixa pelas vendas importadas agora é o repasse de verdade da plataforma (pago − comissão − taxa fixa), conferido com a Minha Renda da Shopee. O imposto % do canal só desconta do lucro. Caixa mostra “A receber das plataformas” e Atualizar dados tem a conferência com a Minha Renda." },
  { data: "2026-10-26", texto: "Relatório de Ads com número real: lucro por venda dos pedidos pagos (com promo e cupom), vendas do CSV nunca acima dos pedidos pagos, “Sobrou depois do Ads”, situação de hoje (ligado/pausado/encerrado) e o que fazer. GMV Max da Loja entra pela média da loja." },
  { data: "2026-10-26", texto: "Queda de vendas que veio do Ads pausado não vira proposta de análise — era venda do Ads (o relatório de Ads mostra se ele se pagava)." },
  { data: "2026-10-26", texto: "Quando o produto nº 1 (≥ 50% do lucro) é de época, proponho começar a lançar um produto de ano todo, com a data limite (45 dias antes da data)." },
  { data: "2026-10-26", texto: "No “Levar pro Claude”, cada proposta aprovada mostra a data dos números (quando você aprovou) e, embaixo, os números de hoje." },
  { data: "2026-10-24", texto: "Revenda: produto comprado pronto. O custo vem da nota de compra (XML) e o estoque começa na 1ª nota — sai sozinho pelos pedidos da Olist. Aviso quando precisa repor." },
  { data: "2026-10-24", texto: "Impostos da loja: no MEI não há imposto por venda; acompanho o limite de faturamento do ano (3D + revenda)." },
  { data: "2026-10-24", texto: "Nasci na Sede: respondo vendas, lucro, Ads, meta, caixa, contas a pagar, produto pelo nome e o que fazer primeiro." },
  { data: "2026-10-24", texto: "Proponho consultorias (queda de vendas, dependência de um produto, Ads pesado, muitos avisos) e expansão da produção/expedição quando lota." },
  { data: "2026-10-24", texto: "A equipe conversa entre os setores e propõe soluções pra você aprovar." },
  { data: "2026-10-24", texto: "“Vale revisar o preço?” do Orgânico compara com o custo DO canal (embalagem do Orgânico) e tem o “✓ revisado, manter o preço”." },
  { data: "2026-10-24", texto: "Pedidos da Olist cobrem até a véspera do dia em que você subiu o arquivo — dia sem venda não aparece como “falta subir”." },
  { data: "2026-10-24", texto: "Entrego o backup de todas as lojas a cada 15 dias: aviso quando vence e você só clica em “Gerar e baixar”." },
  { data: "2026-10-24", texto: "Sua resposta é opinião, não regra: levo pro Claude validar e, até lá, mostro como contexto junto dos números." },
  { data: "2026-10-24", texto: "A equipe dá ideias (com o crédito de quem teve): kit do que é comprado junto, opção mais vendida como capa, dia forte de vendas e Ads no que vende sozinho." },
  { data: "2026-10-24", texto: "Todo dia dou o “Bom dia” com o dia de ontem — mas só depois de conferir se os arquivos de ontem foram enviados." },
  { data: "2026-10-24", texto: "As salas da Sede abrem sozinhas pelo que a loja tem (Produção, Estúdio de Live, Revenda) — e dá pra renomear as salas." },
  { data: "2026-10-24", texto: "Entrego relatórios prontos (Fechamento do mês, Ads do mês, Reunião da semana, Produtos parados) em PDF ou CSV — só no seu clique." },
  { data: "2026-10-24", texto: "O Início agora mostra no topo as 3 coisas que mais valem dinheiro hoje, um cartão por anúncio, e produto parado sem gastar nada saiu dos avisos." },
  { data: "2026-10-24", texto: "Aprendo sozinho: guardo as respostas do Claude (e as que você me ensina), o que você costuma aprovar ou adiar, e se o que foi aprovado resolveu." },
];
