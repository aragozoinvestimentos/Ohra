// Robô do Telegram (etapa 1, 13/12/2026) — função do Vercel.
// Lê o RETRATO que o app grava (telegram_retrato, schema v78) e responde no
// Telegram com os mesmos números do Início. Os botões gravam direto no banco
// (o app atualiza na hora pelo realtime).
//
// Variáveis no Vercel: TELEGRAM_TOKEN (do BotFather), TELEGRAM_SEGREDO (texto
// inventado — só o Telegram e o agendador chamam), CRON_SECRET (opcional, o
// agendador do Vercel manda ele sozinho) e as do Supabase que o app já usa.
//
// Rotas (todas em /api/telegram):
//   POST do Telegram (cabeçalho com o segredo)  → mensagens e botões
//   POST { acao: "avisar", loja_id }            → urgentes novos dessa loja
//   POST { acao: "teste",  loja_id }            → mensagem de teste
//   GET  ?acao=bomdia                           → Bom dia (agendado, 8h)
//   GET  ?acao=configurar&segredo=…             → liga o robô a esta função (uma vez)
import { agoraSP, assinaturaAlerta, botoesAviso, comandoDoTexto, esc, respostaComando, somarDiasIso, textoAjuda, textoBomDia, textoRotina, textoUrgente, COMANDOS } from "../src/lib/telegram.js";

const TOKEN = (process.env.TELEGRAM_TOKEN || "").trim();
const SEGREDO = (process.env.TELEGRAM_SEGREDO || "").trim();
const SB_URL = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL;
const SB_KEY = process.env.VITE_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY;
const CODIGO_HORAS = 24;
const MAX_URGENTES = 5;

// ---------- Supabase (REST) ----------
async function sb(caminho, { method = "GET", body, prefer } = {}) {
  const r = await fetch(`${SB_URL}/rest/v1/${caminho}`, {
    method,
    headers: { apikey: SB_KEY, authorization: `Bearer ${SB_KEY}`, "content-type": "application/json", ...(prefer ? { prefer } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const txt = await r.text();
  let dados = null;
  try {
    dados = txt ? JSON.parse(txt) : null;
  } catch {
    dados = txt;
  }
  return r.ok ? { dados } : { erro: (dados && dados.message) || txt || `erro ${r.status}` };
}
const q = encodeURIComponent;

// ---------- Telegram ----------
async function tg(metodo, corpo, tentativas = 3) {
  for (let i = 1; ; i++) {
    let j = {};
    try {
      const r = await fetch(`https://api.telegram.org/bot${TOKEN}/${metodo}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(corpo) });
      j = await r.json().catch(() => ({ ok: false, error_code: r.status, description: r.statusText }));
    } catch (e) {
      j = { ok: false, error_code: 0, description: String(e?.message || e) };
    }
    // 5xx do Telegram costuma ser passageiro: tenta de novo
    if (j.ok || i >= tentativas || !(j.error_code >= 500 || j.error_code === 0)) return j;
    await new Promise((ok) => setTimeout(ok, 800 * i));
  }
}
const enviar = (chat, texto, botoes) =>
  tg("sendMessage", { chat_id: chat, text: String(texto).slice(0, 4000), parse_mode: "HTML", disable_web_page_preview: true, ...(botoes ? { reply_markup: { inline_keyboard: botoes } } : {}) });

async function chatsDaLoja(lojaId) {
  const r = await sb(`telegram_chats?loja_id=eq.${q(lojaId)}&ativo=eq.true&select=chat_id`);
  return (r.dados || []).map((c) => c.chat_id);
}
async function retratosDoChat(chatId) {
  const c = await sb(`telegram_chats?chat_id=eq.${q(chatId)}&ativo=eq.true&select=loja_id`);
  const lojas = (c.dados || []).map((x) => x.loja_id);
  if (!lojas.length) return [];
  const r = await sb(`telegram_retrato?loja_id=in.(${lojas.map(q).join(",")})&select=loja_id,dados,enviados,bom_dia_em`);
  const achados = r.dados || [];
  // loja ligada que ainda não tem retrato: avisa
  return lojas.map((id) => achados.find((x) => x.loja_id === id) || { loja_id: id, dados: null });
}

// ---------- ações ----------
async function ligarChat(msg, codigo) {
  const r = await sb(`preferencias_loja?chave=eq.telegram:codigo&select=loja_id,valor`);
  const achou = (r.dados || []).find((x) => String(x.valor?.codigo || "").toUpperCase() === String(codigo).toUpperCase());
  if (!achou) return enviar(msg.chat.id, "Código não encontrado. No app, abra Configuração → Telegram, gere um código e mande <code>/start CÓDIGO</code>.");
  if (Date.now() - new Date(achou.valor.em).getTime() > CODIGO_HORAS * 3600 * 1000) return enviar(msg.chat.id, "Esse código venceu (vale 24 horas). Gere outro em Configuração → Telegram.");
  const nome = [msg.chat.first_name, msg.chat.last_name].filter(Boolean).join(" ") || msg.chat.title || msg.chat.username || "";
  const g = await sb("telegram_chats?on_conflict=loja_id,chat_id", { method: "POST", body: { loja_id: achou.loja_id, chat_id: msg.chat.id, nome, ativo: true }, prefer: "resolution=merge-duplicates" });
  if (g.erro) return enviar(msg.chat.id, `Não deu pra ligar: ${esc(g.erro)}. O SQL do robô (schema v78) já foi rodado no Supabase?`);
  await sb(`preferencias_loja?loja_id=eq.${q(achou.loja_id)}&chave=eq.telegram:codigo`, { method: "DELETE" });
  const l = await sb(`lojas?id=eq.${q(achou.loja_id)}&select=nome`);
  return enviar(msg.chat.id, `✓ Ligado à loja <b>${esc(l.dados?.[0]?.nome || "")}</b>.\nTodo dia de manhã chega o Bom dia, e os urgentes chegam na hora.\n\n${textoAjuda()}`);
}

function acharAviso(retratos, k) {
  for (const r of retratos) {
    const a = [...(r.dados?.urgentes || []), ...(r.dados?.top3 || []), ...(r.dados?.rotina || [])].find((x) => x.k === k);
    if (a) return { loja: r.loja_id, aviso: a };
  }
  return null;
}

async function ignorarAviso(lojaId, aviso, hoje) {
  const r = await sb(`preferencias_loja?loja_id=eq.${q(lojaId)}&chave=eq.alertas:ignorados&select=valor`);
  const mapa = r.dados?.[0]?.valor || {};
  mapa[`inicio|${aviso.id}`] = { sig: assinaturaAlerta(aviso.titulo), em: hoje, titulo: aviso.titulo };
  return sb("preferencias_loja?on_conflict=loja_id,chave", { method: "POST", body: { loja_id: lojaId, chave: "alertas:ignorados", valor: mapa, atualizado_em: new Date().toISOString() }, prefer: "resolution=merge-duplicates" });
}

const adiarAviso = (lojaId, aviso, hoje) =>
  sb("lembretes?on_conflict=loja_id,chave", { method: "POST", body: { loja_id: lojaId, chave: `inicio|${aviso.id}`, adiado_ate: somarDiasIso(hoje, 30), tipo: "adiar30" }, prefer: "resolution=merge-duplicates" });

async function marcarPago(lojas, id, pagoCom, hoje) {
  const filtroLoja = `loja_id=in.(${lojas.map(q).join(",")})`;
  if (id.startsWith("virtual:")) {
    // conta fixa: grava a ocorrência do mês como paga (o mesmo "Confirmar" do app)
    const [, modId, mes] = id.split(":");
    const m = await sb(`lancamentos_caixa?id=eq.${q(modId)}&${filtroLoja}&select=*`);
    const mod = m.dados?.[0];
    if (!mod) return { erro: "conta não encontrada" };
    const ja = await sb(`lancamentos_caixa?recorrencia_origem_id=eq.${q(modId)}&data_prevista=gte.${mes}-01&data_prevista=lte.${mes}-31&select=id`);
    if (ja.dados?.length) return { texto: "essa conta já estava confirmada no app" };
    const dia = Math.min(Number(String(mod.data_prevista).slice(8, 10)), new Date(Number(mes.slice(0, 4)), Number(mes.slice(5, 7)), 0).getDate());
    const prevista = `${mes}-${String(dia).padStart(2, "0")}`;
    const linha = {
      loja_id: mod.loja_id, tipo: mod.tipo, descricao: mod.descricao, categoria: mod.categoria, canal_id: mod.canal_id, valor: mod.valor,
      data_prevista: prevista, data_realizada: prevista < hoje ? prevista : hoje, recorrencia: "nenhuma", recorrencia_origem_id: modId,
      carteira: mod.carteira || "loja", pago_com: pagoCom,
    };
    let g = await sb("lancamentos_caixa", { method: "POST", body: linha });
    if (g.erro && /pago_com|carteira/.test(g.erro)) {
      delete linha.pago_com;
      delete linha.carteira;
      g = await sb("lancamentos_caixa", { method: "POST", body: linha });
    }
    return g.erro ? { erro: g.erro } : { texto: `${mod.descricao} — paga` };
  }
  const corpo = { data_realizada: hoje, pago_com: pagoCom };
  let g = await sb(`lancamentos_caixa?id=eq.${q(id)}&${filtroLoja}&data_realizada=is.null`, { method: "PATCH", body: corpo, prefer: "return=representation" });
  if (g.erro && /pago_com/.test(g.erro)) g = await sb(`lancamentos_caixa?id=eq.${q(id)}&${filtroLoja}&data_realizada=is.null`, { method: "PATCH", body: { data_realizada: hoje }, prefer: "return=representation" });
  if (g.erro) return { erro: g.erro };
  if (!g.dados?.length) return { texto: "essa conta já estava paga no app" };
  return { texto: `${g.dados[0].descricao || "conta"} — paga` };
}

async function tratarBotao(cb) {
  const chat = cb.message?.chat?.id;
  const { data: hoje } = agoraSP();
  const retratos = await retratosDoChat(chat);
  const lojas = retratos.map((r) => r.loja_id);
  const [tipo, a, b] = String(cb.data || "").split("|");
  let resposta = "";
  if (!lojas.length) resposta = "Este chat não está ligado a nenhuma loja.";
  else if (tipo === "pg") {
    const r = await marcarPago(lojas, b, a === "B" ? "bolso" : "loja", hoje);
    resposta = r.erro ? `Não deu: ${r.erro}` : `✓ ${r.texto}${a === "B" ? " (do seu bolso)" : " (caixa da loja)"}`;
  } else if (tipo === "va") {
    // "Voltei o Ads": grava o ajuste no período com os valores de antes (o mesmo botão da aba Ads)
    const achou = acharAviso(retratos, a);
    const v = achou?.aviso?.ads;
    if (!v?.periodoId) resposta = "Esse aviso não está mais no app.";
    else {
      const p = await sb(`ads_periodos?id=eq.${q(v.periodoId)}&loja_id=eq.${q(achou.loja)}&select=id,ajustes`);
      const per = p.dados?.[0];
      if (!per) resposta = "Período de Ads não encontrado.";
      else {
        const ajustes = [...(Array.isArray(per.ajustes) ? per.ajustes : []), { data: hoje, orcamento: v.orcamento, meta: v.meta, motivo: v.motivo }];
        const g = await sb(`ads_periodos?id=eq.${q(per.id)}`, { method: "PATCH", body: { ajustes } });
        resposta = g.erro ? `Não deu: ${g.erro}` : "✓ Ajuste registrado no app (voltei ao que era)";
      }
    }
  } else if (tipo === "ig" || tipo === "l30") {
    const achou = acharAviso(retratos, a);
    if (!achou) resposta = "Esse aviso não está mais no app.";
    else {
      const r = tipo === "ig" ? await ignorarAviso(achou.loja, achou.aviso, hoje) : await adiarAviso(achou.loja, achou.aviso, hoje);
      resposta = r.erro ? `Não deu: ${r.erro}` : tipo === "ig" ? "✓ Aviso ignorado (volta se a situação mudar)" : "✓ Volta em 30 dias";
    }
  }
  await tg("answerCallbackQuery", { callback_query_id: cb.id, text: resposta.slice(0, 190) });
  if (resposta.startsWith("✓") && cb.message) {
    await tg("editMessageReplyMarkup", { chat_id: chat, message_id: cb.message.message_id, reply_markup: { inline_keyboard: [] } });
    await enviar(chat, esc(resposta));
  }
}

async function tratarMensagem(msg) {
  const chat = msg.chat.id;
  const texto = String(msg.text || "").trim();
  const start = texto.match(/^\/start(?:@\w+)?\s+(\S+)/i);
  if (start) return ligarChat(msg, start[1]);
  const retratos = await retratosDoChat(chat);
  if (!retratos.length) return enviar(chat, "Oi! Pra me ligar à sua loja: no app, abra <b>Configuração → Telegram</b>, gere um código e mande aqui <code>/start CÓDIGO</code>.");
  const cmd = comandoDoTexto(texto);
  if (cmd === "start" || cmd === "ajuda") return enviar(chat, textoAjuda());
  if (!cmd) return enviar(chat, "Essa eu ainda não sei responder por aqui — pergunte pro consultor da Sede no app. /ajuda mostra o que eu sei.");
  const { data: hoje } = agoraSP();
  for (const r of retratos) {
    if (!r.dados) {
      await enviar(chat, "Ainda não recebi os números do app — abra o app uma vez (o Início) pra eu ter o retrato.");
      continue;
    }
    for (const m of respostaComando(cmd, r.dados, hoje)) await enviar(chat, m.texto, m.botoes);
  }
}

// urgentes novos de uma loja (cada um uma vez só)
async function avisar(lojaId) {
  const r = await sb(`telegram_retrato?loja_id=eq.${q(lojaId)}&select=dados,enviados`);
  const ret = r.dados?.[0];
  if (!ret?.dados) return { enviados: 0 };
  const chats = await chatsDaLoja(lojaId);
  const enviados = ret.enviados || {};
  const { data: hoje } = agoraSP();
  const novos = (ret.dados.urgentes || []).filter((u) => !enviados[u.k]);
  const rotinas = (ret.dados.rotina || []).filter((u) => !enviados[u.k]);
  if (chats.length && (novos.length || rotinas.length)) {
    for (const chat of chats) {
      for (const u of novos.slice(0, MAX_URGENTES)) await enviar(chat, textoUrgente(ret.dados, u), botoesAviso(u, true));
      if (novos.length > MAX_URGENTES) await enviar(chat, `… e mais ${novos.length - MAX_URGENTES} urgentes — /urgentes`);
      for (const u of rotinas.slice(0, MAX_URGENTES)) await enviar(chat, textoRotina(ret.dados, u), botoesAviso(u, false));
      if (rotinas.length > MAX_URGENTES) await enviar(chat, `… e mais ${rotinas.length - MAX_URGENTES} avisos — /avisos`);
    }
  }
  // guarda só os que ainda existem (o que sumiu e voltar é mandado de novo)
  const atual = {};
  for (const u of [...(ret.dados.urgentes || []), ...(ret.dados.rotina || [])]) atual[u.k] = enviados[u.k] || hoje;
  await sb(`telegram_retrato?loja_id=eq.${q(lojaId)}`, { method: "PATCH", body: { enviados: atual } });
  return { enviados: chats.length ? novos.length + rotinas.length : 0 };
}

async function bomDiaGeral() {
  const { data: hoje } = agoraSP();
  const r = await sb(`telegram_retrato?select=loja_id,dados,bom_dia_em`);
  let n = 0;
  for (const ret of r.dados || []) {
    if (!ret.dados || ret.bom_dia_em === hoje) continue;
    const chats = await chatsDaLoja(ret.loja_id);
    if (!chats.length) continue;
    for (const chat of chats) await enviar(chat, textoBomDia(ret.dados, hoje));
    await sb(`telegram_retrato?loja_id=eq.${q(ret.loja_id)}`, { method: "PATCH", body: { bom_dia_em: hoje } });
    n++;
  }
  return n;
}

export default async function handler(req, res) {
  if (!TOKEN || !SB_URL || !SB_KEY) return res.status(500).json({ erro: "Falta configurar TELEGRAM_TOKEN (e as variáveis do Supabase) no Vercel." });
  try {
    const acao = req.query?.acao || req.body?.acao;
    if (req.method === "GET" && acao === "configurar") {
      if (!SEGREDO || req.query.segredo !== SEGREDO) return res.status(403).send("Segredo errado (é o TELEGRAM_SEGREDO do Vercel).");
      const url = `https://${req.headers["x-forwarded-host"] || req.headers.host}/api/telegram`;
      const w = await tg("setWebhook", { url, secret_token: SEGREDO, allowed_updates: ["message", "callback_query"] });
      const c = await tg("setMyCommands", { commands: COMANDOS.map((x) => ({ command: x.c, description: x.d.slice(0, 250) })) });
      const me = await tg("getMe", {});
      const linha = (nome, x) => `${nome}: ${x.ok ? "ok" : `erro ${x.error_code || ""} ${x.description || ""}`}`;
      res.setHeader("content-type", "text/plain; charset=utf-8");
      if (w.ok && c.ok) return res.status(200).send(`✓ Robô configurado${me.ok ? ` (@${me.result.username})` : ""}. Agora mande /start CÓDIGO pra ele no Telegram.`);
      const formato = /^\d{5,}:[A-Za-z0-9_-]{30,}$/.test(TOKEN) ? "ok (números:letras)" : `estranho — tem ${TOKEN.length} caracteres${/\s/.test(TOKEN) ? ", com espaço no meio" : ""}${/^bot/i.test(TOKEN) ? ', começa com "bot" (tire)' : ""}; o certo é 123456789:AAH…`;
      return res.status(200).send([`Formato da chave (TELEGRAM_TOKEN): ${formato}`, "", "Não deu. O que o Telegram respondeu:", linha("chave do robô (getMe)", me), linha("ligar ao app (setWebhook)", w), linha("atalhos (setMyCommands)", c), "", "Erro 401/404 na chave = o TELEGRAM_TOKEN está errado (copie de novo do BotFather e faça o Redeploy). Erro 5xx = o Telegram ficou instável: tente de novo em 1 minuto."].join("\n"));
    }
    if (req.method === "GET" && acao === "bomdia") {
      const cron = process.env.CRON_SECRET;
      const ok = (cron && req.headers.authorization === `Bearer ${cron}`) || (SEGREDO && req.query.segredo === SEGREDO);
      if (!ok) return res.status(403).json({ erro: "sem permissão" });
      return res.status(200).json({ lojas: await bomDiaGeral() });
    }
    if (req.method !== "POST") return res.status(405).json({ erro: "use POST" });
    // vindo do Telegram
    if (req.headers["x-telegram-bot-api-secret-token"]) {
      if (req.headers["x-telegram-bot-api-secret-token"] !== SEGREDO) return res.status(403).end();
      const u = req.body || {};
      if (u.callback_query) await tratarBotao(u.callback_query);
      else if (u.message?.text) await tratarMensagem(u.message);
      return res.status(200).json({ ok: true });
    }
    // vindo do app
    const lojaId = req.body?.loja_id;
    if (!lojaId) return res.status(400).json({ erro: "falta loja_id" });
    if (acao === "avisar") return res.status(200).json(await avisar(lojaId));
    if (acao === "teste") {
      const chats = await chatsDaLoja(lojaId);
      if (!chats.length) return res.status(200).json({ erro: "nenhum chat ligado a esta loja" });
      for (const c of chats) await enviar(c, "✓ Teste do Margem Real: o robô está falando com o app. /ajuda mostra os atalhos.");
      return res.status(200).json({ ok: true, chats: chats.length });
    }
    return res.status(400).json({ erro: "ação desconhecida" });
  } catch (e) {
    return res.status(500).json({ erro: String(e?.message || e) });
  }
}
