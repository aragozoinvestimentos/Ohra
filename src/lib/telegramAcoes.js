// Robô do Telegram — gravações do app (13/12/2026, schema v78). O retrato do Início
// vai pra telegram_retrato; quando aparece um urgente novo o app chama a função do
// Vercel (/api/telegram) pra mandar na hora. Sem o v78 nada quebra: só não grava.
import { supabase } from "./supabaseClient.js";
import { assinaturaRetrato } from "./telegramRetrato.js";

export const SQL_TELEGRAM = "Rode o supabase/schema_v78.sql no Supabase pra ligar o robô do Telegram.";
const QUINZE_MIN = 15 * 60 * 1000;
const ultimo = new Map(); // lojaId → { sig, em, urg }
let semTabela = false;

export async function gravarRetrato(lojaId, retrato) {
  if (!lojaId || !retrato || semTabela) return;
  const sig = assinaturaRetrato(retrato);
  const ant = ultimo.get(lojaId);
  if (ant && ant.sig === sig && Date.now() - ant.em < QUINZE_MIN) return;
  const urg = [...(retrato.urgentes || []), ...(retrato.rotina || [])].map((u) => u.k).sort().join(",");
  ultimo.set(lojaId, { sig, em: Date.now(), urg });
  const r = await supabase.from("telegram_retrato").upsert({ loja_id: lojaId, dados: retrato, atualizado_em: retrato.em }, { onConflict: "loja_id" });
  if (r.error) {
    if (/telegram_retrato|does not exist|schema cache/i.test(r.error.message || "")) semTabela = true;
    return;
  }
  // urgente ou rotina nova → o robô manda agora (ele mesmo não repete o que já mandou)
  if (urg && (!ant || ant.urg !== urg)) {
    try {
      await fetch("/api/telegram", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ acao: "avisar", loja_id: lojaId }) });
    } catch {
      /* sem rede ou fora do Vercel: o Bom dia leva os urgentes */
    }
  }
}

// Prioridade do app (14/12/2026, "o app ficou lento"): o retrato NÃO é montado a cada
// mudança do Início. Fica agendado: com urgente/rotina novo, em ~2 s; senão no máximo a cada
// 5 min. Só com a aba visível e quando o navegador está ocioso (requestIdleCallback) —
// clique e digitação sempre vêm antes. `montar` é sempre o mais recente (números de agora).
const INTERVALO_RETRATO = 5 * 60 * 1000;
const agenda = new Map(); // lojaId → { quando, timer, montar, urg, feito }
const ocioso = (fn) => (typeof window !== "undefined" && window.requestIdleCallback ? window.requestIdleCallback(fn, { timeout: 15000 }) : setTimeout(fn, 200));

export function agendarRetrato(lojaId, chaveUrgente, montar) {
  if (!lojaId || semTabela) return;
  const a = agenda.get(lojaId) || { quando: 0, timer: null, montar: null, urg: null, feito: 0 };
  a.montar = montar;
  const mudou = a.urg !== chaveUrgente;
  const quando = mudou ? Date.now() + 2000 : Math.max(Date.now() + 20000, a.feito + INTERVALO_RETRATO);
  agenda.set(lojaId, a);
  if (a.timer && a.quando <= quando) return; // já tem um marcado antes disso
  if (a.timer) clearTimeout(a.timer);
  a.quando = quando;
  a.timer = setTimeout(() => {
    a.timer = null;
    if (typeof document !== "undefined" && document.hidden) {
      a.feito = Date.now() - INTERVALO_RETRATO + 60000; // tenta de novo ~1 min depois de voltar
      return;
    }
    ocioso(() => {
      try {
        const r = a.montar?.();
        a.urg = chaveUrgente;
        a.feito = Date.now();
        if (r) gravarRetrato(lojaId, r);
      } catch {
        /* retrato é extra: nunca atrapalha o app */
      }
    });
  }, Math.max(0, quando - Date.now()));
}

/** Código pra ligar o chat à loja (vale 24 horas). */
export async function gerarCodigoTelegram(lojaId) {
  const letras = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let codigo = "";
  const a = new Uint32Array(6);
  crypto.getRandomValues(a);
  for (const x of a) codigo += letras[x % letras.length];
  const r = await supabase.from("preferencias_loja").upsert({ loja_id: lojaId, chave: "telegram:codigo", valor: { codigo, em: new Date().toISOString() } }, { onConflict: "loja_id,chave" });
  return r.error ? { error: r.error } : { codigo };
}

export async function listarChatsTelegram(lojaId) {
  const r = await supabase.from("telegram_chats").select("*").eq("loja_id", lojaId).order("criado_em");
  return r.error ? { error: r.error, chats: [] } : { chats: r.data || [] };
}

export async function lerRetratoTelegram(lojaId) {
  const r = await supabase.from("telegram_retrato").select("atualizado_em, bom_dia_em").eq("loja_id", lojaId).maybeSingle();
  return r.error ? null : r.data;
}

export const ligarChatTelegram = (id, ativo) => supabase.from("telegram_chats").update({ ativo }).eq("id", id);
export const excluirChatTelegram = (id) => supabase.from("telegram_chats").delete().eq("id", id);

/** Mensagem de teste pros chats ligados (pela função do Vercel). */
export async function testarTelegram(lojaId) {
  try {
    const r = await fetch("/api/telegram", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ acao: "teste", loja_id: lojaId }) });
    const j = await r.json().catch(() => ({}));
    return r.ok ? j : { erro: j.erro || `a função respondeu ${r.status}` };
  } catch (e) {
    return { erro: String(e?.message || e) };
  }
}

// Propostas da Sede (consultor, equipe e ideias) pro robô — 14/12/2026. Grava só quando muda.
const ultimasPropostas = new Map();
export async function gravarPropostasTelegram(lojaId, lista) {
  if (!lojaId || semTabela) return;
  const sig = JSON.stringify((lista || []).map((p) => [p.k, p.titulo]));
  if (ultimasPropostas.get(lojaId) === sig) return;
  ultimasPropostas.set(lojaId, sig);
  const r = await supabase.from("telegram_retrato").upsert({ loja_id: lojaId, propostas: lista || [], propostas_em: new Date().toISOString() }, { onConflict: "loja_id" });
  if (r.error) return;
  try {
    await fetch("/api/telegram", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ acao: "avisar", loja_id: lojaId }) });
  } catch {
    /* fora do Vercel */
  }
}
