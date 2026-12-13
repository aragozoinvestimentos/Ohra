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
  { c: "ajuda", d: "Todos os atalhos" },
];

const cab = (r) => `<b>${esc(r.loja?.nome || "Loja")}</b>`;
const rodape = (r) => {
  const a = r.em ? agoraSP(new Date(r.em)) : null;
  return a ? `\n<i>dados do app de ${dm(a.data)} às ${a.hora}</i>` : "";
};
const diaDe = (r, d) => (r.dias || []).find((x) => x.data === d) || null;

/** Dia de referência do Bom dia: a véspera do envio (o retrato pode ser da noite anterior). */
function blocoOntem(r, hoje) {
  const ontem = somarDiasIso(hoje, -1);
  const d = diaDe(r, ontem);
  const linhas = [];
  const parcial = r.em && agoraSP(new Date(r.em)).data === ontem ? ` (até ${agoraSP(new Date(r.em)).hora})` : "";
  const coberto = r.pedidosAte && r.pedidosAte >= ontem;
  if (!coberto && !(r.em && agoraSP(new Date(r.em)).data === ontem && d)) {
    linhas.push(`<b>Ontem (${diaSemana(ontem)} ${dm(ontem)})</b>: aguardando os pedidos${r.pedidosAte ? ` (último arquivo até ${dm(r.pedidosAte)})` : ""}`);
  } else {
    const ant = (r.dias || []).filter((x) => x.data < ontem && x.data >= somarDiasIso(ontem, -14));
    const media = ant.length ? ant.reduce((s, x) => s + num(x.vendas), 0) / 14 : 0;
    const v = d ? num(d.vendas) : 0;
    const comp = media > 0 ? ` · média ${BRL0(media)}` : "";
    linhas.push(`<b>Ontem (${diaSemana(ontem)} ${dm(ontem)})${parcial}</b>: ${d ? d.pedidos : 0} pedidos · ${BRL(v)} · lucro bruto ${BRL(d ? d.lucro : 0)}${comp}`);
    if (r.adsLigado) linhas.push(`Ads ontem: ${BRL(d ? d.ads : 0)}${r.adsOrcamento ? ` de ${BRL(r.adsOrcamento)}/dia` : ""}`);
  }
  return linhas;
}

function blocoMes(r) {
  const m = r.mes;
  if (!m) return [];
  const out = [`<b>${nomeMes(m.mes)} até agora</b>: faturado ${BRL0(m.faturado)} · ${num(m.sobrou) >= 0 ? "sobrou" : "faltou"} ${BRL0(Math.abs(num(m.sobrou)))}`];
  if (m.ritmo > 0) out.push(`No ritmo de fechar ${BRL0(m.ritmo)}${m.antes > 0 ? ` (mês passado no mesmo dia: ${BRL0(m.antes)})` : ""}`);
  return out;
}

function blocoMeta(r) {
  const md = r.medalha;
  if (md && md.alvo > 0) {
    const falta = Math.max(0, num(md.alvo) - num(md.feito));
    return [md.prox ? `<b>Meta</b>: rumo ao ${esc(md.prox)} — ${BRL0(md.feito)} de ${BRL0(md.alvo)}${falta > 0 ? ` · faltam ${BRL0(falta)}${md.hojeMeta > 0 ? ` (${BRL0(md.hojeMeta)} hoje)` : ""}` : " ✓"}` : `<b>Meta</b>: ${BRL0(md.feito)} — todas as medalhas do mês ✓`];
  }
  if (r.meta > 0) return [`<b>Meta</b>: ${BRL0(r.mes?.faturado)} de ${BRL0(r.meta)} (${Math.round((num(r.mes?.faturado) / r.meta) * 100)}%)`];
  return [];
}

function contasAte(r, data) {
  return (r.contas || []).filter((c) => c.data && c.data <= data);
}

export function textoBomDia(r, hoje) {
  const linhas = [`☀️ <b>Bom dia</b> — ${cab(r)} · ${diaSemana(hoje)} ${dm(hoje)}`, ""];
  linhas.push(...blocoOntem(r, hoje));
  const sete = [];
  for (let k = 7; k >= 1; k--) sete.push(diaDe(r, somarDiasIso(hoje, -k))?.vendas || 0);
  if (sete.some((v) => v > 0)) linhas.push(`7 dias: ${barrinhas(sete)} ${BRL0(sete.reduce((s, v) => s + v, 0))}`);
  linhas.push("");
  linhas.push(...blocoMes(r), ...blocoMeta(r));
  if (r.caixa != null) {
    const c = contasAte(r, somarDiasIso(hoje, 7));
    linhas.push(`<b>Caixa</b>: ${BRL0(r.caixa)}${c.length ? ` · a pagar em 7 dias ${BRL0(c.reduce((s, x) => s + num(x.valor), 0))}` : ""}`);
  }
  const vence = contasAte(r, hoje);
  if (vence.length) linhas.push(`💸 ${vence.length} ${vence.length > 1 ? "contas vencem" : "conta vence"} hoje ou atrasada${vence.length > 1 ? "s" : ""} — /pagar`);
  if (r.etiquetas?.faturados > 0) linhas.push(`📦 ${r.etiquetas.faturados} pedido${r.etiquetas.faturados > 1 ? "s" : ""} esperando etiqueta${r.etiquetas.parados ? ` (${r.etiquetas.parados} há 2+ dias)` : ""}`);
  if (r.faltando?.length) linhas.push(`⚠ Falta subir: ${r.faltando.map(esc).join(" · ")}`);
  linhas.push(...blocoSemana(r, hoje));
  if (r.top3?.length) {
    linhas.push("", "<b>Hoje, as 3 que mais valem dinheiro</b>:");
    r.top3.forEach((a, i) => linhas.push(`${i + 1}. ${esc(a.titulo)}`));
  }
  if (r.urgentes?.length) linhas.push(`\n❗ ${r.urgentes.length} urgente${r.urgentes.length > 1 ? "s" : ""} — /urgentes`);
  return linhas.join("\n") + rodape(r);
}

export function textoUrgente(r, u) {
  return `❗ <b>Urgente</b> — ${cab(r)}\n<b>${esc(u.titulo)}</b>${u.texto ? `\n${esc(u.texto)}` : ""}`;
}

/** Botões de um aviso: ignorar e lembrar em 30 dias (a mesma gravação do Início). */
export function botoesAviso(u, urgente) {
  const linhas = [];
  if (u.ads && (u.ads.orcamento || u.ads.meta))
    linhas.push([{ text: `✓ Voltei: ${[u.ads.orcamento ? `${BRL(u.ads.orcamento)}/dia` : "", u.ads.meta ? `meta ${String(u.ads.meta).replace(".", ",")}` : ""].filter(Boolean).join(" · ")}`, callback_data: `va|${u.k}` }]);
  // aviso que o próprio robô montou (arquivo, etiqueta, meta) não tem "ignorar" no app
  if (/^(arq|etq|meta-batida)\|/.test(String(u.id || ""))) return linhas.length ? linhas : undefined;
  const b = [{ text: "Ignorar o aviso", callback_data: `ig|${u.k}` }];
  if (!urgente) b.push({ text: "Lembrar em 30 dias", callback_data: `l30|${u.k}` });
  linhas.push(b);
  return linhas;
}

/** Aviso de rotina (etapa 2): o que pede ação mas não é urgente. */
export function textoRotina(r, u) {
  const icone = /^meta-batida\|/.test(u.id) ? "" : /^arq\|/.test(u.id) ? "📂 " : /^etq\|/.test(u.id) ? "📦 " : "🔔 ";
  return `${icone}${cab(r)}\n<b>${esc(u.titulo)}</b>${u.texto ? `\n${esc(u.texto)}` : ""}`;
}

/** Resumo da semana que passou (seg–dom), na segunda de manhã. */
function blocoSemana(r, hoje) {
  if (new Date(`${hoje}T12:00:00Z`).getUTCDay() !== 1) return [];
  const soma = (de, ate) => (r.dias || []).filter((x) => x.data >= de && x.data <= ate).reduce((t, x) => ({ v: t.v + num(x.vendas), p: t.p + num(x.pedidos), l: t.l + num(x.lucro), a: t.a + num(x.ads) }), { v: 0, p: 0, l: 0, a: 0 });
  const s = soma(somarDiasIso(hoje, -7), somarDiasIso(hoje, -1));
  const a = soma(somarDiasIso(hoje, -14), somarDiasIso(hoje, -8));
  if (!(s.v > 0 || a.v > 0)) return [];
  const pct = a.v > 0 ? Math.round(((s.v - a.v) / a.v) * 100) : null;
  return ["", `<b>Semana passada</b>: ${s.p} pedidos · ${BRL0(s.v)}${pct != null ? ` (${pct >= 0 ? "+" : ""}${pct}% × a anterior)` : ""}`, `Lucro bruto ${BRL0(s.l)} · Ads ${BRL0(s.a)} · depois do Ads ${BRL0(s.l - s.a)}`];
}

export function botoesConta(c) {
  return [
    [
      { text: "✓ Paguei (caixa da loja)", callback_data: `pg|L|${c.id}` },
      { text: "✓ Paguei (meu bolso)", callback_data: `pg|B|${c.id}` },
    ],
  ];
}

/** Resposta de um comando → [{ texto, botoes? }] (uma ou várias mensagens). */
export function respostaComando(cmd, r, hoje) {
  const um = (texto, botoes) => [{ texto: texto + rodape(r), botoes }];
  switch (cmd) {
    case "hoje":
      return [{ texto: textoBomDia(r, hoje) }];
    case "mes": {
      const b = blocoMes(r);
      const m = r.mes;
      if (!m) return um(`${cab(r)}: sem pedidos importados neste mês.`);
      return um([`📊 ${cab(r)}`, ...b, `Lucro bruto ${BRL0(m.lucroBruto)} · Ads ${BRL0(m.ads)} · contas fixas ${BRL0(m.fixas)}`, `${m.pedidos} pedidos · ticket médio ${m.pedidos ? BRL(m.faturado / m.pedidos) : "—"}`].join("\n"));
    }
    case "meta": {
      const t = blocoMeta(r);
      return um(t.length ? `🏅 ${cab(r)}\n${t.join("\n")}${r.medalha?.ritmo ? `\nNo ritmo de fechar ${BRL0(r.medalha.ritmo)}${r.medalha.ritmoNivel ? ` (${esc(r.medalha.ritmoNivel)})` : ""}` : ""}` : `${cab(r)}: ainda sem meta (precisa de 2 meses fechados ou da meta digitada).`);
    }
    case "semana": {
      const sete = [];
      for (let k = 6; k >= 0; k--) {
        const d = somarDiasIso(hoje, -k);
        const x = diaDe(r, d);
        sete.push({ d, v: x?.vendas || 0, p: x?.pedidos || 0 });
      }
      const linhas = [`📈 ${cab(r)} — últimos 7 dias`, `${barrinhas(sete.map((x) => x.v))}  ${BRL0(sete.reduce((s, x) => s + x.v, 0))} · ${sete.reduce((s, x) => s + x.p, 0)} pedidos`];
      if (r.produtos?.length) {
        linhas.push("", "<b>Mais venderam</b>:");
        r.produtos.forEach((p) => linhas.push(`• ${esc(p.nome)}: ${p.vendas} un.${p.antes != null ? ` (antes ${p.antes})` : ""} · ${BRL(p.lucro)}`));
      }
      return um(linhas.join("\n"));
    }
    case "caixa": {
      if (r.caixa == null) return um(`${cab(r)}: sem lançamentos no Caixa.`);
      const c = contasAte(r, somarDiasIso(hoje, 7));
      return um(`💰 ${cab(r)}\nCaixa hoje: ${BRL(r.caixa)}\nA pagar em 7 dias: ${BRL(c.reduce((s, x) => s + num(x.valor), 0))} (${c.length} conta${c.length === 1 ? "" : "s"})${r.menorSaldo != null ? `\nMenor saldo nos próximos 3 meses: ${BRL0(r.menorSaldo)}` : ""}`);
    }
    case "pagar": {
      const c = contasAte(r, somarDiasIso(hoje, 7));
      if (!c.length) return um(`${cab(r)}: nenhuma conta atrasada nem vencendo em 7 dias ✓`);
      return [
        { texto: `💸 ${cab(r)} — ${c.length} conta${c.length > 1 ? "s" : ""} (${BRL(c.reduce((s, x) => s + num(x.valor), 0))})` },
        ...c.slice(0, 8).map((x) => ({
          texto: `${x.data < hoje ? "❗ atrasada " : x.data === hoje ? "hoje " : ""}${dm(x.data)} · <b>${esc(x.descricao)}</b> · ${BRL(x.valor)}`,
          botoes: x.id ? botoesConta(x) : undefined,
        })),
      ];
    }
    case "urgentes": {
      if (!r.urgentes?.length) return um(`${cab(r)}: nada urgente agora ✓`);
      return r.urgentes.slice(0, 8).map((u) => ({ texto: textoUrgente(r, u), botoes: botoesAviso(u, true) }));
    }
    case "avisos": {
      if (!r.top3?.length && !r.rotina?.length) return um(`${cab(r)}: nada pendente hoje ✓`);
      const out = [];
      if (r.top3?.length) out.push({ texto: `🎯 ${cab(r)} — as 3 que mais valem dinheiro${rodape(r)}` }, ...r.top3.map((a, i) => ({ texto: `${i + 1}. <b>${esc(a.titulo)}</b>${a.texto ? `\n${esc(a.texto)}` : ""}`, botoes: botoesAviso(a, a.grupo === "resolver") })));
      if (r.rotina?.length) out.push({ texto: `🔔 Rotina (${r.rotina.length})` }, ...r.rotina.slice(0, 8).map((a) => ({ texto: textoRotina(r, a), botoes: botoesAviso(a, false) })));
      return out;
    }
    case "ads": {
      if (!r.ads?.length) return um(`${cab(r)}: nenhum Ads ligado.`);
      const linhas = [`📣 ${cab(r)} — Ads ligados${r.adsMes != null ? ` · ${BRL0(r.adsMes)} no mês` : ""}`];
      r.ads.forEach((a) => linhas.push(`• <b>${esc(a.nome)}</b>: ${esc(a.situacao)}${a.retorno != null ? ` · retorno ${a.retorno.toFixed(1).replace(".", ",")}×` : ""}`));
      return um(linhas.join("\n"));
    }
    default:
      return [{ texto: textoAjuda() }];
  }
}

export function textoAjuda() {
  return ["🤖 <b>Atalhos do Margem Real</b>", ...COMANDOS.map((x) => `/${x.c} — ${x.d}`), "", "Também dá pra escrever do seu jeito: “quanto vendi ontem?”, “tenho conta pra pagar?”, “como está a meta?”."].join("\n");
}

/** Pergunta escrita → comando (sem IA; o resto fica pro consultor no app). */
export function comandoDoTexto(texto) {
  const t = String(texto || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "");
  const cmd = t.match(/^\/([a-z]+)/);
  if (cmd) {
    const c = cmd[1] === "start" ? "start" : cmd[1] === "comandos" || cmd[1] === "help" ? "ajuda" : cmd[1];
    return COMANDOS.some((x) => x.c === c) || c === "start" ? c : "ajuda";
  }
  if (/urgent/.test(t)) return "urgentes";
  if (/pagar|conta|venc|boleto|parcela/.test(t)) return "pagar";
  if (/caixa|saldo|dinheiro/.test(t)) return "caixa";
  if (/meta|medalha/.test(t)) return "meta";
  if (/\bads\b|anuncio pago|roas/.test(t)) return "ads";
  if (/semana|7 dias|mais vend/.test(t)) return "semana";
  if (/mes|lucro|sobrou|faturado|faturei/.test(t)) return "mes";
  if (/ontem|hoje|vendi|bom dia|resumo/.test(t)) return "hoje";
  if (/aviso|fazer|prioridade/.test(t)) return "avisos";
  return null;
}
