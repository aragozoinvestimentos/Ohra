// Rendimento por impressora (10/12/2026, aprovado pelo Gustavo, sem SQL).
//
// Conta ÚNICA, PURA. Pelos pedidos válidos dos últimos 30 dias, só dos produtos
// FABRICADOS (revenda não passa pela impressora):
//  - faturado por impressora = faturado ÷ impressoras ativas
//  - lucro bruto por impressora = lucro (pago − plataformas − imposto − custo) ÷ impressoras
//  - uso = horas de impressão que as vendas pediram ÷ horas disponíveis (ativas × horas/dia × 30)
//  - lucro por hora de máquina = lucro das vendas com tempo cadastrado ÷ horas delas
//  - por produto: lucro por hora de impressora (qual produto ocupa a máquina e rende pouco)
// Réguas editáveis em Configuração → Regras (lojas.config_escada.rendimentoFarm). As
// faixas são REFERÊNCIA (fontes de fora variam muito), não média oficial. Só informa.
import { horasDoItem, origemDaLinha } from "./pedidos.js";
import { lucroDaLinha } from "./resumoLoja.js";

export const DIAS_RENDIMENTO = 30;
// limites: abaixo do 1º = fraco · até o 2º = ok · até o 3º = bom · acima = excelente
export const REGRAS_RENDIMENTO = {
  faturado: [800, 1600, 2500], // R$ por impressora por mês (R$ 1.600 = "bom", referência do vídeo)
  lucroHora: [3, 6, 10], // R$ de lucro bruto por hora de impressora
};
export const NIVEIS_RENDIMENTO = [
  { chave: "fraco", nome: "fraco", estado: "atencao" },
  { chave: "ok", nome: "ok", estado: "info" },
  { chave: "bom", nome: "bom", estado: "oportunidade" },
  { chave: "excelente", nome: "excelente", estado: "oportunidade" },
];
const USO_CHEIA = 0.8;
const USO_FOLGA = 0.5;

const num = (v) => {
  const x = Number(v);
  return Number.isFinite(x) ? x : 0;
};
const somarDias = (iso, n) => {
  const d = new Date(`${iso}T12:00:00`);
  d.setDate(d.getDate() + n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

/** Réguas da loja (config_escada.rendimentoFarm), com o padrão no que faltar. */
export function regrasRendimento(cfgLoja) {
  const r = cfgLoja?.rendimentoFarm || {};
  const ok = (a, pad) => (Array.isArray(a) && a.length === 3 && a.every((x) => num(x) > 0) ? a.map(num).sort((x, y) => x - y) : pad);
  return { faturado: ok(r.faturado, REGRAS_RENDIMENTO.faturado), lucroHora: ok(r.lucroHora, REGRAS_RENDIMENTO.lucroHora) };
}

/** Nível do valor na régua [a, b, c]. */
export function nivelRendimento(valor, faixas) {
  if (valor == null || !Number.isFinite(valor)) return null;
  const i = valor < faixas[0] ? 0 : valor < faixas[1] ? 1 : valor < faixas[2] ? 2 : 3;
  return NIVEIS_RENDIMENTO[i];
}

/**
 * → null (sem impressora ativa) | { ativas, horasDia, dias, faturado, lucro, porImpressora:
 *   { faturado, lucro }, horas, capacidade, uso, lucroHora, semTempo (vendas sem tempo
 *   cadastrado), produtos: [...], nivelFaturado, nivelHora, leitura: { tipo, texto } }
 */
export function rendimentoDaFarm({ pedidos = [], produtos = [], impressoras = [], farmConfig = null, hoje, regras = REGRAS_RENDIMENTO, dias = DIAS_RENDIMENTO }) {
  const ativas = (impressoras || []).filter((i) => i.ativa !== false).length;
  if (!ativas || !hoje) return null;
  const horasDia = num(farmConfig?.horas_dia_operacao) || 8;
  const de = somarDias(hoje, -(dias - 1));
  const porId = new Map((produtos || []).map((p) => [p.id, p]));
  let faturado = 0;
  let lucro = 0;
  let horas = 0;
  let lucroComTempo = 0;
  let semTempo = 0;
  const grupos = new Map();
  for (const l of pedidos || []) {
    if (!l.valido || !l.item) continue;
    const d = String(l.data).slice(0, 10);
    if (d < de || d > hoje) continue;
    if (origemDaLinha(l, porId) === "revenda") continue;
    const it = l.item;
    const q = num(l.q);
    const pago = num(l.pago);
    const lc = lucroDaLinha(l);
    faturado += pago;
    lucro += lc;
    const h = horasDoItem(it, produtos);
    const chave = it.id.startsWith("k:") ? it.id : `p:${it.id.startsWith("p:") ? it.id.slice(2) : it.produtoId}`;
    let g = grupos.get(chave);
    if (!g) {
      const nome = it.id.startsWith("k:") ? it.nome : porId.get(chave.slice(2))?.nome || it.nome;
      g = { id: chave, nome, kit: it.id.startsWith("k:"), unidades: 0, faturado: 0, lucro: 0, horas: 0, lucroComTempo: 0, semTempo: 0 };
      grupos.set(chave, g);
    }
    g.unidades += q;
    g.faturado += pago;
    g.lucro += lc;
    if (h > 0) {
      horas += h * q;
      lucroComTempo += lc;
      g.horas += h * q;
      g.lucroComTempo += lc;
    } else {
      semTempo += q;
      g.semTempo += q;
    }
  }
  const capacidade = ativas * horasDia * dias;
  const uso = capacidade > 0 ? horas / capacidade : 0;
  const lucroHora = horas > 0 ? lucroComTempo / horas : null;
  const prodLista = [...grupos.values()]
    .map((g) => {
      const lh = g.horas > 0 ? g.lucroComTempo / g.horas : null;
      return { ...g, lucroHora: lh, parteHoras: horas > 0 ? g.horas / horas : 0, nivel: nivelRendimento(lh, regras.lucroHora) };
    })
    .sort((a, b) => b.horas - a.horas || b.lucro - a.lucro);
  const porImpressora = { faturado: faturado / ativas, lucro: lucro / ativas };
  const nivelFaturado = nivelRendimento(porImpressora.faturado, regras.faturado);
  const nivelHora = nivelRendimento(lucroHora, regras.lucroHora);
  return {
    ativas,
    horasDia,
    dias,
    de,
    faturado,
    lucro,
    porImpressora,
    horas,
    capacidade,
    uso,
    lucroHora,
    semTempo,
    produtos: prodLista,
    nivelFaturado,
    nivelHora,
    leitura: leituraRendimento({ uso, lucroHora, nivelHora, horas, produtos: prodLista, regras }),
  };
}

const R = (v) => `R$ ${num(v).toFixed(2).replace(".", ",")}`;

/** A frase do quadro: o problema é o mix de produtos ou falta de venda? */
export function leituraRendimento({ uso, lucroHora, nivelHora, horas, produtos = [], regras = REGRAS_RENDIMENTO }) {
  if (!(horas > 0)) return { tipo: "sem-dados", texto: "Ainda sem vendas de produtos com tempo de impressão cadastrado nos últimos 30 dias." };
  const fracos = produtos.filter((p) => p.lucroHora != null && p.lucroHora < regras.lucroHora[0] && p.parteHoras >= 0.1);
  const baixo = nivelHora && (nivelHora.chave === "fraco" || nivelHora.chave === "ok");
  if (uso >= USO_CHEIA && baixo)
    return {
      tipo: "mix",
      texto: `Impressora cheia (${Math.round(uso * 100)}% das horas) e lucro de ${R(lucroHora)} por hora: o problema é o mix de produtos, não falta de venda.${fracos.length ? ` Comece por ${fracos.slice(0, 2).map((p) => p.nome).join(" e ")}: ocupam a máquina e rendem pouco por hora.` : ""}`,
    };
  if (uso >= USO_CHEIA) return { tipo: "cheia", texto: `Impressora cheia (${Math.round(uso * 100)}% das horas) rendendo bem por hora. Pra crescer, só com mais máquina ou produto que dê mais por hora.` };
  if (uso < USO_FOLGA && !baixo) return { tipo: "vender", texto: `Sobra máquina (as vendas usam ${Math.round(uso * 100)}% das horas) e cada hora rende bem: o problema é vender mais, não o mix.` };
  if (uso < USO_FOLGA) return { tipo: "vender-mix", texto: `Sobra máquina (${Math.round(uso * 100)}% das horas usadas) e o lucro por hora está baixo: vender mais ajuda, mas priorize os produtos que rendem mais por hora.` };
  return { tipo: "meio", texto: `As vendas usam ${Math.round(uso * 100)}% das horas da farm. ${baixo ? "O lucro por hora está baixo: veja quais produtos rendem pouco." : "O lucro por hora está bom."}` };
}
