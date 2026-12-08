// Contas do mês (Dinheiro → Lançamentos e contas → Contas a pagar).
// PURO. Conta ÚNICA de "o que falta pagar no mês" e "já comprometido nos
// próximos meses" (08/12/2026, aprovado pela prévia).
import { lancamentosReais, mesDe, ocorrenciasRecorrentes, somarMeses } from "./fluxoCaixa.js";
import { ehTransferencia } from "./carteiras.js";

const num = (v) => Number(v) || 0;
const soma = (arr) => arr.reduce((t, l) => t + num(l.valor), 0);

// Domingo da semana de `hoje` (YYYY-MM-DD).
export function domingoDe(hoje) {
  const d = new Date(`${hoje}T12:00:00`);
  const dia = d.getDay(); // 0 = domingo
  d.setDate(d.getDate() + (dia === 0 ? 0 : 7 - dia));
  return d.toISOString().slice(0, 10);
}

export const tipoDaConta = (l) => (l.parcela_grupo ? "parcela" : l.modeloId || l.recorrencia_origem_id ? "fixa" : "avulsa");

// Saídas do mês: as reais (sem transferência, sem modelo) + as ocorrências
// virtuais das contas fixas ainda não confirmadas. Mês = o do pagamento
// (se pago) ou o do vencimento. No mês atual entram também as atrasadas
// de meses anteriores (ainda devidas).
export function contasDoMes({ lancamentos = [], mes, hoje, filtro = "tudo" }) {
  const base = lancamentos.filter((l) => l.tipo === "saida" && !ehTransferencia(l));
  const mesHoje = mesDe(hoje);
  const reais = lancamentosReais(base).filter((l) => {
    const m = mesDe(l.data_realizada || l.data_prevista);
    if (m === mes) return true;
    return mes === mesHoje && !l.data_realizada && mesDe(l.data_prevista) < mes;
  });
  const virtuais = ocorrenciasRecorrentes(base, mes, mes);
  let todas = [...reais, ...virtuais].map((l) => ({ ...l, tipoConta: tipoDaConta(l), pago: !!l.data_realizada }));
  if (filtro === "fixas") todas = todas.filter((l) => l.tipoConta !== "avulsa");
  todas.sort((a, b) => (a.data_prevista || "").localeCompare(b.data_prevista || ""));

  const pagas = todas.filter((l) => l.pago);
  const abertas = todas.filter((l) => !l.pago);
  const domingo = domingoDe(hoje);
  const atrasadas = abertas.filter((l) => l.data_prevista < hoje);
  const semana = abertas.filter((l) => l.data_prevista >= hoje && l.data_prevista <= domingo);
  const resto = abertas.filter((l) => l.data_prevista > domingo);
  const total = soma(todas);
  const pago = soma(pagas);
  return {
    todas,
    pagas,
    abertas,
    grupos: [
      { chave: "atrasadas", titulo: "Atrasadas", linhas: atrasadas, total: soma(atrasadas) },
      { chave: "semana", titulo: "Esta semana", ate: domingo, linhas: semana, total: soma(semana) },
      { chave: "resto", titulo: "Resto do mês", linhas: resto, total: soma(resto) },
    ].filter((g) => g.linhas.length),
    total,
    pago,
    falta: total - pago,
    atrasado: soma(atrasadas),
    nAtrasadas: atrasadas.length,
    bolso: soma(pagas.filter((l) => l.pago_com === "bolso")),
    domingo,
  };
}

// Caixa cobre o que falta? (Conta da loja × falta pagar)
export function caixaCobre(falta, contaLoja) {
  const sobra = num(contaLoja) - num(falta);
  return { cobre: sobra >= 0, sobra, faltam: sobra < 0 ? -sobra : 0 };
}

// Contas fixas + parcelas dos próximos `n` meses (depois de `mesAtual`).
export function comprometidoProximos(lancamentos = [], mesAtual, n = 3) {
  const base = lancamentos.filter((l) => l.tipo === "saida" && !ehTransferencia(l));
  const out = [];
  for (let i = 1; i <= n; i++) {
    const mes = somarMeses(mesAtual, i);
    const fixasReais = lancamentosReais(base).filter((l) => l.recorrencia_origem_id && !l.parcela_grupo && mesDe(l.data_prevista) === mes);
    const fixas = soma(ocorrenciasRecorrentes(base, mes, mes)) + soma(fixasReais);
    const parc = lancamentosReais(base).filter((l) => l.parcela_grupo && mesDe(l.data_prevista) === mes);
    out.push({
      mes,
      fixas,
      parcelas: soma(parc),
      total: fixas + soma(parc),
      nomes: parc.map((l) => `${String(l.descricao || "").replace(/\s*\(\d+\/\d+\)\s*$/, "")} ${l.parcela_num || "?"}/${l.parcela_total || "?"}`),
    });
  }
  return out;
}
