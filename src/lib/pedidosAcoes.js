// Gravações da aba Análise (schema v55) — lugar ÚNICO onde pedidos, vendas
// físicas, importações e o lançamento automático no Fluxo de Caixa são gravados.
import { supabase } from "./supabaseClient.js";
import { caixaDosPedidos, enriquecer, inicioSemana } from "./pedidos.js";

const FALTA_SQL = "Falta rodar o supabase/schema_v55.sql no Supabase (aba Análise)";
const erroMsg = (e) => (/pedidos_itens|importacoes|skus_ignorados|origem_import|schema cache|does not exist/.test(e?.message || "") ? FALTA_SQL : `Não foi possível salvar: ${e?.message}`);

export async function registrarImportacao({ lojaId, relatorio, arquivo = null, periodo = null, ok = true, resumo = "", dados = null }) {
  const { data, error } = await supabase.from("importacoes").insert({ loja_id: lojaId || null, relatorio, arquivo, periodo_de: periodo?.de || null, periodo_ate: periodo?.ate || null, ok, resumo, dados }).select("id").single();
  return error ? { ok: false, msg: erroMsg(error) } : { ok: true, id: data?.id || null };
}
/** Completa o registro do envio (resumo final, dados) depois de gravar. */
export async function atualizarImportacao(id, campos) {
  if (!id) return { ok: false };
  const { error } = await supabase.from("importacoes").update(campos).eq("id", id);
  return error ? { ok: false, msg: erroMsg(error) } : { ok: true };
}
/** Tira um registro de envio (gravação que falhou no meio). */
export async function apagarRegistroImportacao(id) {
  if (!id) return { ok: true };
  const { error } = await supabase.from("importacoes").delete().eq("id", id);
  return error ? { ok: false, msg: erroMsg(error) } : { ok: true };
}

/**
 * Grava (upsert pela chave) os itens de pedido já ligados ao catálogo.
 * importacaoId (v71): só os itens NOVOS (chave fora de `existentes`) guardam de
 * qual envio entraram — os que já existiam mantêm o envio de origem deles.
 * Sem a coluna (v71 não rodado) grava sem ela e devolve semControle.
 */
export async function gravarPedidos({ lojaId, linhas, importacaoId = null, existentes = null }) {
  if (!linhas.length) return { ok: true, n: 0 };
  const agora = new Date().toISOString();
  const base = linhas.map((l) => ({ ...l, loja_id: lojaId || null, atualizado_em: agora }));
  let comId = importacaoId ? base.filter((r) => !existentes?.has(r.chave)).map((r) => ({ ...r, importacao_id: importacaoId })) : [];
  const semId = importacaoId ? base.filter((r) => existentes?.has(r.chave)) : base;
  let semControle = !importacaoId;
  const enviar = async (rows) => {
    for (let i = 0; i < rows.length; i += 500) {
      const { error } = await supabase.from("pedidos_itens").upsert(rows.slice(i, i + 500), { onConflict: "loja_id,chave" });
      if (error) return error;
    }
    return null;
  };
  let e = comId.length ? await enviar(comId) : null;
  if (e && /importacao_id/.test(e.message || "")) {
    semControle = true;
    comId = comId.map(({ importacao_id: _x, ...r }) => r); // eslint-disable-line no-unused-vars
    e = await enviar(comId);
  }
  if (!e && semId.length) e = await enviar(semId);
  if (e) return { ok: false, msg: erroMsg(e) };
  return { ok: true, n: base.length, novos: semControle ? 0 : comId.length, semControle };
}

export async function ignorarSku({ lojaId, sku }) {
  const { error } = await supabase.from("skus_ignorados").upsert({ loja_id: lojaId || null, sku }, { onConflict: "loja_id,sku" });
  return error ? { ok: false, msg: erroMsg(error) } : { ok: true };
}

/** Venda física (balcão, feira, encomenda por Pix): vira um "pedido" entregue. */
// Venda física com UM ou VÁRIOS itens (05/12/2026): todos no mesmo pedido "F-…" —
// assim contam como 1 pedido (ticket, comprados juntos) e saem juntos do caixa.
export async function registrarVendaFisica({ lojaId, item = null, quantidade, preco, itens = null, data, pagamento = null, observacao = null }) {
  const pedido = `F-${Date.now().toString(36)}`;
  const lista = itens?.length ? itens : [{ item, quantidade, preco }];
  const linhas = lista.map((x, i) => ({
    loja_id: lojaId || null,
    chave: `${pedido}|${x.item.sku || x.item.id}|${i + 1}`,
    origem: "fisico",
    plataforma: "fisico",
    pedido,
    data,
    situacao: "Entregue",
    sku: x.item.sku || null,
    descricao: x.item.nome,
    item_tipo: { p: "produto", v: "variacao", k: "kit" }[x.item.id[0]],
    item_id: x.item.id.slice(2),
    quantidade: x.quantidade,
    valor_unitario: x.preco,
    pagamento,
    observacao,
  }));
  const { data: salvas, error } = await supabase.from("pedidos_itens").insert(linhas).select();
  if (error) return { ok: false, msg: erroMsg(error) };
  const novas = salvas?.length ? salvas : linhas;
  return { ok: true, linha: novas[0], linhas: novas };
}
/** Exclui a venda física (um id ou a lista de ids do mesmo pedido). */
export async function excluirVendaFisica(ids) {
  const lista = Array.isArray(ids) ? ids : [ids];
  const { error } = await supabase.from("pedidos_itens").delete().in("id", lista).eq("origem", "fisico");
  return error ? { ok: false, msg: erroMsg(error) } : { ok: true };
}

/**
 * Fluxo de Caixa: uma entrada por plataforma × semana com os pedidos
 * ENTREGUES (o que a plataforma repassa) e uma por semana das vendas físicas,
 * marcadas com `origem_import` — reenviar atualiza a mesma linha. Linhas
 * geradas que não existem mais (pedido cancelado/devolvido) saem. A receber não
 * vira lançamento. Proteção: entrada de venda lançada À MÃO na mesma semana e
 * canal → devolve um aviso (não bloqueia).
 * pedidos = todos os pedidos da loja (crus); ctx = { itens, canais, cfgDoProduto }.
 */
export async function sincronizarCaixa({ lojaId, pedidos, ctx }) {
  const { lancamentos } = caixaDosPedidos(enriquecer(pedidos, ctx));
  let q = supabase.from("lancamentos_caixa").select("id, origem_import, tipo, categoria, canal_id, data_prevista, data_realizada, descricao, valor");
  if (lojaId) q = q.eq("loja_id", lojaId);
  const { data: existentes, error } = await q;
  if (error) return { ok: false, msg: erroMsg(error) };
  const avisos = [];
  let semCarteira = false;
  const manuais = (existentes || []).filter((l) => !l.origem_import && l.tipo === "entrada" && ["venda", "encomenda"].includes(l.categoria));
  for (const x of lancamentos) {
    const ja = (existentes || []).some((l) => l.origem_import === x.origem_import);
    if (!ja) {
      const dup = manuais.find((m) => inicioSemana(String(m.data_realizada || m.data_prevista).slice(0, 10)) === x.semana && (!x.canal_id || !m.canal_id || m.canal_id === x.canal_id));
      if (dup) avisos.push(`Já existe no caixa a entrada “${dup.descricao}” na mesma semana — confira se não está contando duas vezes com “${x.descricao}”.`);
    }
    const row = { loja_id: lojaId || null, origem_import: x.origem_import, tipo: "entrada", categoria: "venda", canal_id: x.canal_id, descricao: x.descricao, valor: Math.max(0, x.valor), data_prevista: x.data, data_realizada: x.data, observacao: "lançado pela aba Análise (pedidos importados)" };
    // Carteira (v67): pedidos da plataforma ficam na carteira dela; venda física cai na Conta da loja.
    const carteira = x.plataforma === "fisico" || x.plataforma === "olist" ? "loja" : x.plataforma;
    let r = await supabase.from("lancamentos_caixa").upsert(semCarteira ? row : { ...row, carteira }, { onConflict: "loja_id,origem_import" });
    if (r.error && !semCarteira && /carteira/.test(r.error.message || "")) {
      semCarteira = true;
      r = await supabase.from("lancamentos_caixa").upsert(row, { onConflict: "loja_id,origem_import" });
    }
    if (r.error) return { ok: false, msg: erroMsg(r.error) };
  }
  const vivas = new Set(lancamentos.map((x) => x.origem_import));
  const sobrando = (existentes || []).filter((l) => l.origem_import && l.origem_import.startsWith("pedidos|") && !vivas.has(l.origem_import));
  for (const l of sobrando) await supabase.from("lancamentos_caixa").delete().eq("id", l.id);
  return { ok: true, avisos, n: lancamentos.length, total: lancamentos.reduce((t, x) => t + x.valor, 0) };
}

