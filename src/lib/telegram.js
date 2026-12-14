// Robô do Telegram (etapa 1, 13/12/2026, aprovado pelo Gustavo) — PURO e SEM import:
// é usado pelo app (no navegador) e pela função do Vercel (api/telegram.js).
// O app grava um RETRATO do Início (telegram_retrato, schema v78) e o robô lê
// dele: os mesmos números do app. Aqui só os textos e os botões das mensagens.

const num = (v) => Number(v) || 0;
export const BRL = (v) =>
  `R$ ${num(v).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const BRL0 = (v) => `R$ ${Math.round(num(v)).toLocaleString("pt-BR")}`;
const dm = (iso) => (iso ? `${String(iso).slice(8, 10)}/${String(iso).slice(5, 7)}` : "");
const SEMANA = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
export const somarDiasIso = (iso, n) => {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
const diaSemana = (iso) => SEMANA[new Date(`${iso}T12:00:00Z`).getUTCDay()];
const nomeMes = (mes) => { const n = MESES[Number(String(mes).slice(5, 7)) - 1] || String(mes); return n.charAt(0).toUpperCase() + n.slice(1); };
/** Escapa pro parse_mode HTML do Telegram. */
export const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** Data e hora de hoje em São Paulo (independente do fuso do servidor). */
export function agoraSP(d = new Date()) {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false })
      .formatToParts(d)
      .map((x) => [x.type, x.value])
  );
  return { data: `${p.year}-${p.month}-${p.day}`, hora: `${p.hour === "24" ? "00" : p.hour}:${p.minute}` };
}

/** Chave curta e estável pra caber no botão (callback_data tem 64 bytes). */
export function chaveCurta(id) {
  let h = 5381;
  for (const c of String(id)) h = ((h * 33) ^ c.charCodeAt(0)) >>> 0;
  return h.toString(36);
}

/** A mesma assinatura do "ignorar" do app (lib/alertasIgnorados.js). */
export const assinaturaAlerta = (titulo) =>
  String(typeof titulo === "string" ? titulo : "")
    .toLowerCase()
    .replace(/r\$\s*[\d.,]+/g, "")
    .replace(/[\d.,/:%×x]+/g, "")
    .replace(/\s+/g, " ")
    .trim();

/** Gráfico de barrinhas em texto (sem imagem, sem serviço de fora). */
export function barrinhas(valores) {
  const b = "▁▂▃▄▅▆▇█";
  const max = Math.max(...valores.map(num), 0);
  if (!(max > 0)) return valores.map(() => "▁").join("");
  return valores.map((v) => b[Math.min(7, Math.round((num(v) / max) * 7))]).join("");
}

// ---------- visual (14/12/2026): o Telegram não tem cor no texto — as "cores" são emojis ----------
export const SEMAFORO = { ok: "🟢", atencao: "🟡", resolver: "🔴", oportunidade: "🟢", info: "⚪" };
const LINHA = "━━━━━━━━━━━━━━━";
/** ▲ 12% / ▼ 8% / ＝ (variação de a contra b). */
export function seta(a, b) {
  if (!(num(b) > 0)) return "";
  const p = Math.round(((num(a) - num(b)) / num(b)) * 100);
  return p > 0 ? `▲ ${p}%` : p < 0 ? `▼ ${Math.abs(p)}%` : "＝";
}
/** Barra de progresso ▰▰▰▱▱ (10 casas). */
export function barra(frac) {
  const n = Math.max(0, Math.min(10, Math.round(num(frac) * 10)));
  return "▰".repeat(n) + "▱".repeat(10 - n);
}
const corLucro = (v) => (num(v) < 0 ? SEMAFORO.resolver : num(v) === 0 ? SEMAFORO.atencao : SEMAFORO.ok);

// ---------- horário de silêncio: nada chega entre 23h e 7h (o que aparecer espera) ----------
export const SILENCIO = { de: 23, ate: 7 };
export function emSilencio(hora) {
  const h = Number(String(hora || "0").slice(0, 2));
  return h >= SILENCIO.de || h < SILENCIO.ate;
}

export const COMANDOS = [
  { c: "hoje", d: "Bom dia de novo: ontem, o mês e as 3 que mais valem" },
  { c: "mes", d: "Resultado do mês até agora" },
  { c: "meta", d: "Meta do mês e a medalha" },
  { c: "semana", d: "Últimos 7 dias e os produtos que mais venderam" },
  { c: "caixa", d: "Dinheiro hoje e o que vence em 7 dias" },
  { c: "pagar", d: "Contas atrasadas e da semana (com ✓ Paguei)" },
  { c: "urgentes", d: "Avisos vermelhos do Início" },
  { c: "avisos", d: "As 3 que mais valem dinheiro hoje e a rotina" },
  { c: "ads", d: "Ads ligados e o que fazer em cada um" },
  { c: "produto", d: "Números de um produto: /produto leão" },
  { c: "propostas", d: "Propostas da equipe e do consultor" },
  { c: "ajuda", d: "Todos os atalhos" },
];

/** Menu de relatórios embaixo do Bom dia (cada botão = um comando). */
export const MENU_RELATORIOS = [
  [{ text: "📊 Mês", callback_data: "cmd|mes" }, { text: "🏅 Meta", callback_data: "cmd|meta" }, { text: "📈 Semana", callback_data: "cmd|semana" }],
  [{ text: "💰 Caixa", callback_data: "cmd|caixa" }, { text: "💸 Contas", callback_data: "cmd|pagar" }, { text: "📣 Ads", callback_data: "cmd|ads" }],
  [{ text: "🔔 Avisos", callback_data: "cmd|avisos" }, { text: "💡 Propostas", callback_data: "cmd|propostas" }],
];

const cab = (r) => `<b>${esc(r.loja?.nome || "Loja")}</b>`;
const rodape = (r) => {
  const a = r.em ? agoraSP(new Date(r.em)) : null;
  return a ? `\n<i>dados do app de ${dm(a.data)} às ${a.hora}</i>` : "";
};
const diaDe = (r, d) => (r.dias || []).find((x) => x.data === d) || null;
const t2 = (s) => `   ${s}`;

/** Dia de referência do Bom dia: a véspera do envio (o retrato pode ser da noite anterior). */
function blocoOntem(r, hoje) {
  const ontem = somarDiasIso(hoje, -1);
  const d = diaDe(r, ontem);
  const linhas = [];
  const parcial = r.em && agoraSP(new Date(r.em)).data === ontem ? ` (até ${agoraSP(new Date(r.em)).hora})` : "";
  const coberto = r.pedidosAte && r.pedidosAte >= ontem;
  const titulo = `📦 <b>Ontem (${diaSemana(ontem)} ${dm(ontem)})</b>${parcial}`;
  if (!coberto && !(r.em && agoraSP(new Date(r.em)).data === ontem && d)) {
    linhas.push(titulo, t2(`⏳ aguardando os pedidos${r.pedidosAte ? ` (último arquivo até ${dm(r.pedidosAte)})` : ""}`));
  } else {
    const ant = (r.dias || []).filter((x) => x.data < ontem && x.data >= somarDiasIso(ontem, -14));
    const media = ant.length ? ant.reduce((s, x) => s + num(x.vendas), 0) / 14 : 0;
    const v = d ? num(d.vendas) : 0;
    const s = seta(v, media);
    linhas.push(titulo, t2(`${d ? d.pedidos : 0} pedidos · ${BRL(v)}${s ? `   ${s} vs média` : ""}`), t2(`Lucro bruto ${BRL(d ? d.lucro : 0)}  ${corLucro(d ? d.lucro : 0)}`));
    if (r.adsLigado) linhas.push(t2(`Ads ${BRL(d ? d.ads : 0)}${r.adsOrcamento ? ` de ${BRL(r.adsOrcamento)}/dia` : ""}`));
  }
  return linhas;
}

function blocoMes(r) {
  const m = r.mes;
  if (!m) return [];
  const out = [`📅 <b>${nomeMes(m.mes)} até agora</b>`, t2(`Faturado ${BRL0(m.faturado)}${m.ritmo > 0 ? ` · ritmo ${BRL0(m.ritmo)}` : ""}${m.antes > 0 ? `   ${seta(m.faturado, m.antes)}` : ""}`)];
  out.push(t2(`${num(m.sobrou) >= 0 ? "Sobrou pra você" : "Faltou"} ${BRL0(Math.abs(num(m.sobrou)))}  ${corLucro(m.sobrou)}`));
  return out;
}

function blocoMeta(r) {
  const md = r.medalha;
  if (md && md.alvo > 0) {
    if (!md.prox) return [`🏅 <b>Meta</b>`, t2(`${BRL0(md.feito)} — todas as medalhas do mês ✓`)];
    const falta = Math.max(0, num(md.alvo) - num(md.feito));
    return [`🏅 <b>Meta — rumo ao ${esc(md.prox)}</b>`, t2(`${barra(num(md.feito) / num(md.alvo))} ${Math.round((num(md.feito) / num(md.alvo)) * 100)}%`), t2(falta > 0 ? `Faltam ${BRL0(falta)}${md.hojeMeta > 0 ? ` · hoje ${BRL0(md.hojeMeta)}` : ""}` : "✓ batida")];
  }
  if (r.meta > 0) return [`🏅 <b>Meta</b>`, t2(`${barra(num(r.mes?.faturado) / r.meta)} ${Math.round((num(r.mes?.faturado) / r.meta) * 100)}% · ${BRL0(r.mes?.faturado)} de ${BRL0(r.meta)}`)];
  return [];
}

function contasAte(r, data) {
  return (r.contas || []).filter((c) => c.data && c.data <= data);
}

/** Resumo da semana que passou (seg–dom), na segunda de manhã. */
function blocoSemana(r, hoje) {
  if (new Date(`${hoje}T12:00:00Z`).getUTCDay() !== 1) return [];
  const soma = (de, ate) => (r.dias || []).filter((x) => x.data >= de && x.data <= ate).reduce((t, x) => ({ v: t.v + num(x.vendas), p: t.p + num(x.pedidos), l: t.l + num(x.lucro), a: t.a + num(x.ads) }), { v: 0, p: 0, l: 0, a: 0 });
  const s = soma(somarDiasIso(hoje, -7), somarDiasIso(hoje, -1));
  const a = soma(somarDiasIso(hoje, -14), somarDiasIso(hoje, -8));
  if (!(s.v > 0 || a.v > 0)) return [];
  const ss = seta(s.v, a.v);
  return ["", `🗓 <b>Semana passada</b>`, t2(`${s.p} pedidos · ${BRL0(s.v)}${ss ? `   ${ss} × a anterior` : ""}`), t2(`Lucro bruto ${BRL0(s.l)} · Ads ${BRL0(s.a)}`), t2(`Depois do Ads ${BRL0(s.l - s.a)}  ${corLucro(s.l - s.a)}`)];
}

/** Dia 1: o mês que fechou (retrato.mesAnterior, ou o próprio mês se o retrato é do último dia). */
function blocoFechamento(r, hoje) {
  if (hoje.slice(8, 10) !== "01") return [];
  const alvo = somarDiasIso(hoje, -1).slice(0, 7);
  const f = r.mes?.mes === alvo ? { ...r.mes, medalha: r.medalha?.ant || null, parcial: true } : r.mesAnterior?.mes === alvo ? r.mesAnterior : null;
  if (!f) return [];
  return ["", `🏁 <b>${nomeMes(alvo)} fechou</b>${f.parcial ? " <i>(até o último retrato)</i>" : ""}`, t2(`Faturado ${BRL0(f.faturado)}`), t2(`${num(f.sobrou) >= 0 ? "Sobrou pra você" : "Faltou"} ${BRL0(Math.abs(num(f.sobrou)))}  ${corLucro(f.sobrou)}`), ...(f.medalha ? [t2(`🏅 Medalha: ${esc(f.medalha)}`)] : [])];
}

export function textoBomDia(r, hoje) {
  const linhas = [`☀️ <b>BOM DIA</b> · ${cab(r)} — ${diaSemana(hoje)} ${dm(hoje)}`, LINHA];
  linhas.push(...blocoOntem(r, hoje));
  const sete = [];
  for (let k = 7; k >= 1; k--) sete.push(diaDe(r, somarDiasIso(hoje, -k))?.vendas || 0);
  if (sete.some((v) => v > 0)) linhas.push(t2(`7 dias ${barrinhas(sete)} ${BRL0(sete.reduce((s, v) => s + v, 0))}`));
  linhas.push(...blocoFechamento(r, hoje));
  const mes = blocoMes(r);
  if (mes.length) linhas.push("", ...mes);
  const meta = blocoMeta(r);
  if (meta.length) linhas.push("", ...meta);
  const extras = [];
  const vence = contasAte(r, hoje);
  if (r.caixa != null) extras.push(`💰 Caixa ${BRL0(r.caixa)}${vence.length ? ` · ${SEMAFORO.resolver} ${vence.length} ${vence.length > 1 ? "contas vencem" : "conta vence"} hoje ou atrasada${vence.length > 1 ? "s" : ""}` : ""}`);
  else if (vence.length) extras.push(`${SEMAFORO.resolver} ${vence.length} ${vence.length > 1 ? "contas vencem" : "conta vence"} hoje ou atrasada${vence.length > 1 ? "s" : ""}`);
  if (r.etiquetas?.faturados > 0) extras.push(`📦 ${r.etiquetas.faturados} pedido${r.etiquetas.faturados > 1 ? "s" : ""} esperando etiqueta${r.etiquetas.parados ? `  ${SEMAFORO.atencao} ${r.etiquetas.parados} há 2+ dias` : ""}`);
  if (r.faltando?.length) extras.push(`${SEMAFORO.atencao} Falta subir: ${r.faltando.map(esc).join(" · ")}`);
  if (extras.length) linhas.push("", ...extras);
  linhas.push(...blocoSemana(r, hoje));
  if (r.top3?.length) {
    linhas.push("", "🎯 <b>Hoje, as 3 que mais valem dinheiro</b>");
    r.top3.forEach((a, i) => linhas.push(t2(`${i + 1}. ${esc(a.titulo)}`)));
  }
  if (r.urgentes?.length) linhas.push("", `${SEMAFORO.resolver} ${r.urgentes.length} urgente${r.urgentes.length > 1 ? "s" : ""} — /urgentes`);
  linhas.push(LINHA);
  return linhas.join("\n") + rodape(r);
}

// ---------- avisos: um de cada vez, assinados por quem cuida ----------
const iconeDoAviso = (u, urgente) => {
  if (/^meta-batida\|/.test(u.id || "")) return "🏅";
  if (urgente || u.grupo === "resolver") return SEMAFORO.resolver;
  if (u.grupo === "oportunidade") return SEMAFORO.oportunidade;
  return SEMAFORO.atencao;
};
/** Cartão de um aviso: "🔴 Leo · Ads — aviso 1 de 5". */
export function textoAviso(r, u, { urgente = false, i = null, n = null } = {}) {
  const quem = u.de ? `${esc(u.de)}` : urgente ? "Urgente" : "Aviso";
  const pos = n > 1 ? ` — aviso ${i} de ${n}` : "";
  return `${iconeDoAviso(u, urgente)} <b>${quem}</b>${pos} · ${cab(r)}\n<b>${esc(u.titulo)}</b>${u.texto ? `\n${esc(u.texto)}` : ""}`;
}
export const textoUrgente = (r, u) => textoAviso(r, u, { urgente: true });
export const textoRotina = (r, u) => textoAviso(r, u);

/**
 * Botões de um aviso. pos = { i, n } (fila) acrescenta ➡ Próximo / ⏭ Pular o resto.
 * Avisos que o próprio robô monta (arquivo, etiqueta, meta) não têm ignorar/30 dias.
 */
export function botoesAviso(u, urgente, pos = null) {
  const linhas = [];
  if (u.ads && (u.ads.orcamento || u.ads.meta))
    linhas.push([{ text: `✓ Voltei: ${[u.ads.orcamento ? `${BRL(u.ads.orcamento)}/dia` : "", u.ads.meta ? `meta ${String(u.ads.meta).replace(".", ",")}` : ""].filter(Boolean).join(" · ")}`, callback_data: `va|${u.k}` }]);
  const doRobo = /^(arq|etq|meta-batida)\|/.test(String(u.id || ""));
  if (!doRobo) {
    linhas.push([{ text: "⏰ Mais tarde", callback_data: `mt|${u.k}` }, { text: "🙈 Ignorar", callback_data: `ig|${u.k}` }]);
    if (!urgente) linhas[linhas.length - 1].push({ text: "📅 30 dias", callback_data: `l30|${u.k}` });
  }
  if (pos && pos.n > pos.i) linhas.push([{ text: `➡ Próximo (${pos.i + 1} de ${pos.n})`, callback_data: `nx|${pos.i}` }, { text: "⏭ Pular o resto", callback_data: "pl|0" }]);
  return linhas.length ? linhas : undefined;
}

/** "⏰ Mais tarde": daqui 2h · hoje às 22h · amanhã 8h. */
export function botoesMaisTarde(k, horaAgora) {
  const h = Number(String(horaAgora || "0").slice(0, 2));
  const op = [{ text: "daqui 2h", callback_data: `mt2|${k}|2h` }];
  if (h < 21) op.push({ text: "hoje às 22h", callback_data: `mt2|${k}|22` });
  op.push({ text: "amanhã 8h", callback_data: `mt2|${k}|am` });
  return [op];
}
/** Quando reenviar (ISO em UTC) pra opção escolhida. São Paulo = UTC−3. */
export function quandoMaisTarde(opcao, agora = new Date()) {
  if (opcao === "2h") return new Date(agora.getTime() + 2 * 3600e3).toISOString();
  const sp = agoraSP(agora);
  const dia = opcao === "am" ? somarDiasIso(sp.data, 1) : sp.data;
  const hora = opcao === "am" ? 8 : 22;
  const [y, m, d] = dia.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d, hora + 3)).toISOString();
}

export function botoesConta(c) {
  return [
    [
      { text: "✓ Paguei (caixa da loja)", callback_data: `pg|L|${c.id}` },
      { text: "✓ Paguei (meu bolso)", callback_data: `pg|B|${c.id}` },
    ],
  ];
}

// ---------- propostas da equipe e do consultor (vêm da Sede) ----------
export function textoProposta(r, p, { i = null, n = null } = {}) {
  const pos = n > 1 ? ` — ${i} de ${n}` : "";
  const tipo = p.tipo === "c" ? "🤓 Consultor" : p.tipo === "i" ? `💡 Ideia${p.de ? ` de ${esc(p.de)}` : ""}` : `💬 ${p.de ? esc(p.de) : "Equipe"}`;
  return `${tipo}${pos} · ${cab(r)}\n<b>${esc(p.titulo)}</b>${p.texto ? `\n${esc(p.texto)}` : ""}`;
}
export function botoesProposta(p, pos = null) {
  const linhas = [p.tipo === "c"
    ? [{ text: "✓ Quero (levar pro Claude)", callback_data: `pq|${p.k}` }, { text: "Agora não", callback_data: `pn|${p.k}` }]
    : [{ text: "✓ Aprovar", callback_data: `pa|${p.k}` }, { text: "Agora não", callback_data: `pn|${p.k}` }]];
  if (pos && pos.n > pos.i) linhas.push([{ text: `➡ Próxima (${pos.i + 1} de ${pos.n})`, callback_data: `np|${pos.i}` }]);
  return linhas;
}

// ---------- /produto: busca por um pedaço do nome ou do SKU ----------
const semAcento = (s) =>
  String(s || "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();
/** Produtos que combinam com o que foi digitado (palavras soltas, começo de palavra, SKU). */
export function buscarProduto(lista, termo) {
  const pals = semAcento(termo).split(/[^a-z0-9]+/).filter((x) => x.length >= 2);
  if (!pals.length) return [];
  const pontos = (p) => {
    const nome = semAcento(p.nome);
    const palsNome = nome.split(/[^a-z0-9]+/);
    const sku = semAcento(p.sku);
    const palsSku = sku.split(/[^a-z0-9]+/).filter(Boolean);
    let s = 0;
    if (sku && semAcento(termo).replace(/\s+/g, "") === sku) return 10;
    for (const w of pals) {
      if (sku && (sku === w || sku.startsWith(w) || palsSku.includes(w))) s += 3;
      else if (palsNome.includes(w)) s += 3;
      else if (palsNome.some((x) => x.startsWith(w))) s += 2;
      else if (nome.includes(w)) s += 1;
      else if (w.length >= 4 && palsNome.some((x) => x.length >= 4 && (x.startsWith(w.slice(0, 4)) || w.startsWith(x.slice(0, 4))))) s += 1;
      else return 0;
    }
    return s;
  };
  return (lista || [])
    .map((p) => ({ p, s: pontos(p) }))
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s || num(b.p.v30) - num(a.p.v30))
    .map((x) => x.p);
}
export function textoProduto(r, p) {
  const l = [`🧩 <b>${esc(p.nome)}</b>${p.sku ? ` · ${esc(p.sku)}` : ""} · ${cab(r)}`, LINHA];
  l.push(`📦 <b>Vendas</b>`, t2(`7 dias: ${num(p.v7)} un.${p.v7a != null ? `   ${seta(p.v7, p.v7a)} vs 7 antes` : ""}`), t2(`30 dias: ${num(p.v30)} un. · ${BRL0(p.f30)}`));
  l.push(`💵 <b>Lucro bruto 30 dias</b> ${BRL(p.l30)}  ${corLucro(p.l30)}`);
  if (num(p.v30) > 0) l.push(t2(`por venda ${BRL(p.l30 / p.v30)} · preço médio pago ${BRL(p.f30 / p.v30)}`));
  if (p.ads30 > 0) l.push(`📣 <b>Ads 30 dias</b> ${BRL(p.ads30)} · depois do Ads ${BRL(p.l30 - p.ads30)}  ${corLucro(p.l30 - p.ads30)}`);
  if (p.canais?.length) l.push(`🏷 ${p.canais.map(esc).join(" · ")}`);
  if (p.situacao) l.push(`🔔 ${esc(p.situacao)}`);
  l.push(LINHA);
  return l.join("\n") + rodape(r);
}

/** Resposta de um comando → [{ texto, botoes? }] (uma ou várias mensagens). */
export function respostaComando(cmd, r, hoje, arg = "") {
  const um = (texto, botoes) => [{ texto: texto + rodape(r), botoes }];
  switch (cmd) {
    case "hoje":
      return [{ texto: textoBomDia(r, hoje), botoes: MENU_RELATORIOS }];
    case "mes": {
      const m = r.mes;
      if (!m) return um(`${cab(r)}: sem pedidos importados neste mês.`);
      return um([`📊 <b>${nomeMes(m.mes)}</b> · ${cab(r)}`, LINHA, ...blocoMes(r).slice(1), t2(`Lucro bruto ${BRL0(m.lucroBruto)}`), t2(`− Ads ${BRL0(m.ads)}`), t2(`− Contas fixas ${BRL0(m.fixas)}`), t2(`${m.pedidos} pedidos · ticket médio ${m.pedidos ? BRL(m.faturado / m.pedidos) : "—"}`), LINHA].join("\n"));
    }
    case "meta": {
      const t = blocoMeta(r);
      return um(t.length ? `${t.join("\n")}${r.medalha?.ritmo ? `\n${t2(`No ritmo de fechar ${BRL0(r.medalha.ritmo)}${r.medalha.ritmoNivel ? ` (${esc(r.medalha.ritmoNivel)})` : ""}`)}` : ""}\n${cab(r)}` : `${cab(r)}: ainda sem meta (precisa de 2 meses fechados ou da meta digitada).`);
    }
    case "semana": {
      const sete = [];
      for (let k = 6; k >= 0; k--) {
        const d = somarDiasIso(hoje, -k);
        const x = diaDe(r, d);
        sete.push({ d, v: x?.vendas || 0, p: x?.pedidos || 0 });
      }
      const linhas = [`📈 <b>Últimos 7 dias</b> · ${cab(r)}`, LINHA, t2(`${barrinhas(sete.map((x) => x.v))}  ${BRL0(sete.reduce((s, x) => s + x.v, 0))} · ${sete.reduce((s, x) => s + x.p, 0)} pedidos`)];
      if (r.produtos?.length) {
        linhas.push("", "🏆 <b>Mais venderam</b>");
        r.produtos.forEach((p, i) => linhas.push(t2(`${["🥇", "🥈", "🥉"][i] || "•"} ${esc(p.nome)}: ${p.vendas} un.${p.antes != null ? ` ${seta(p.vendas, p.antes)}` : ""} · ${BRL(p.lucro)}`)));
      }
      return um(linhas.join("\n"));
    }
    case "caixa": {
      if (r.caixa == null) return um(`${cab(r)}: sem lançamentos no Caixa.`);
      const c = contasAte(r, somarDiasIso(hoje, 7));
      return um([`💰 <b>Caixa</b> · ${cab(r)}`, LINHA, t2(`Hoje ${BRL(r.caixa)}`), t2(`A pagar em 7 dias ${BRL(c.reduce((s, x) => s + num(x.valor), 0))} (${c.length} conta${c.length === 1 ? "" : "s"})`), ...(r.menorSaldo != null ? [t2(`Menor saldo em 3 meses ${BRL0(r.menorSaldo)}  ${corLucro(r.menorSaldo)}`)] : [])].join("\n"));
    }
    case "pagar": {
      const c = contasAte(r, somarDiasIso(hoje, 7));
      if (!c.length) return um(`${cab(r)}: nenhuma conta atrasada nem vencendo em 7 dias ✓`);
      return [
        { texto: `💸 <b>Contas</b> · ${cab(r)} — ${c.length} conta${c.length > 1 ? "s" : ""} (${BRL(c.reduce((s, x) => s + num(x.valor), 0))})` },
        ...c.slice(0, 8).map((x) => ({
          texto: `${x.data < hoje ? `${SEMAFORO.resolver} atrasada ` : x.data === hoje ? `${SEMAFORO.atencao} hoje ` : "⚪ "}${dm(x.data)} · <b>${esc(x.descricao)}</b> · ${BRL(x.valor)}`,
          botoes: x.id ? botoesConta(x) : undefined,
        })),
      ];
    }
    case "urgentes": {
      if (!r.urgentes?.length) return um(`${cab(r)}: nada urgente agora ✓`);
      const n = r.urgentes.length;
      return [{ texto: textoAviso(r, r.urgentes[0], { urgente: true, i: 1, n }), botoes: botoesAviso(r.urgentes[0], true), fila: n > 1 ? r.urgentes.map((u) => u.k) : null }];
    }
    case "avisos": {
      const todos = [...(r.top3 || []), ...(r.rotina || [])];
      if (!todos.length) return um(`${cab(r)}: nada pendente hoje ✓`);
      return [{ texto: textoAviso(r, todos[0], { urgente: todos[0].grupo === "resolver", i: 1, n: todos.length }), botoes: botoesAviso(todos[0], todos[0].grupo === "resolver"), fila: todos.length > 1 ? todos.map((u) => u.k) : null }];
    }
    case "ads": {
      if (!r.ads?.length) return um(`${cab(r)}: nenhum Ads ligado.`);
      const linhas = [`📣 <b>Ads ligados</b> · ${cab(r)}${r.adsMes != null ? ` — ${BRL0(r.adsMes)} no mês` : ""}`, LINHA];
      r.ads.forEach((a) => linhas.push(`${a.retorno == null ? "⚪" : a.retorno >= 1.3 ? SEMAFORO.ok : a.retorno >= 1 ? SEMAFORO.atencao : SEMAFORO.resolver} <b>${esc(a.nome)}</b>`, t2(`${esc(a.situacao)}${a.retorno != null ? ` · retorno ${a.retorno.toFixed(1).replace(".", ",")}×` : ""}`)));
      return um(linhas.join("\n"));
    }
    case "produto": {
      const achados = buscarProduto(r.produtosBusca || [], arg);
      if (!arg) return um(`Mande junto um pedaço do nome ou o SKU: <code>/produto leão</code>`);
      if (!achados.length) return um(`${cab(r)}: não achei produto com “${esc(arg)}”.`);
      const out = [{ texto: textoProduto(r, achados[0]) }];
      if (achados.length > 1) out.push({ texto: `Também combinam: ${achados.slice(1, 6).map((p) => esc(p.nome)).join(" · ")}` });
      return out;
    }
    case "propostas": {
      const ps = r.propostas || [];
      if (!ps.length) return um(`${cab(r)}: nenhuma proposta da equipe agora ✓ (elas são atualizadas quando a Sede abre).`);
      return [{ texto: textoProposta(r, ps[0], { i: 1, n: ps.length }), botoes: botoesProposta(ps[0], { i: 1, n: ps.length }) }];
    }
    default:
      return [{ texto: textoAjuda() }];
  }
}

export function textoAjuda() {
  return ["🤖 <b>Atalhos do Margem Real</b>", LINHA, ...COMANDOS.map((x) => `/${x.c} — ${x.d}`), LINHA, "Também dá pra escrever do seu jeito: “quanto vendi ontem?”, “tenho conta pra pagar?”, “como está a meta?”, “leão de judá” (mostra o produto)."].join("\n");
}

/** Pergunta escrita → { cmd, arg } (sem IA; o resto vira busca de produto ou fica pro consultor no app). */
export function comandoDoTexto(texto) {
  const bruto = String(texto || "").trim();
  const t = semAcento(bruto);
  const cmd = t.match(/^\/([a-z]+)(?:@\w+)?\s*(.*)$/);
  if (cmd) {
    const c = cmd[1] === "start" ? "start" : cmd[1] === "comandos" || cmd[1] === "help" ? "ajuda" : cmd[1];
    const arg = bruto.replace(/^\/\S+\s*/, "");
    return { cmd: COMANDOS.some((x) => x.c === c) || c === "start" ? c : "ajuda", arg };
  }
  const so = (c) => ({ cmd: c, arg: "" });
  if (/urgent/.test(t)) return so("urgentes");
  if (/pagar|conta|venc|boleto|parcela/.test(t)) return so("pagar");
  if (/caixa|saldo|dinheiro/.test(t)) return so("caixa");
  if (/meta|medalha/.test(t)) return so("meta");
  if (/\bads\b|anuncio pago|roas/.test(t)) return so("ads");
  if (/proposta|ideia|consultor/.test(t)) return so("propostas");
  if (/semana|7 dias|mais vend/.test(t)) return so("semana");
  if (/mes|lucro|sobrou|faturado|faturei/.test(t)) return so("mes");
  if (/ontem|hoje|vendi|bom dia|resumo/.test(t)) return so("hoje");
  if (/aviso|fazer|prioridade/.test(t)) return so("avisos");
  // o resto: tenta como nome de produto
  return { cmd: "produto", arg: bruto, tentativa: true };
}
