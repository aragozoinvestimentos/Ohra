// Venda direta (out/2026, schema v43) — conta ÚNICA de ATACADO por faixas e
// de PERSONALIZAÇÃO. Varejo direto (canal próprio em markup) fica em
// escada.js (canalEmMarkup/precoPorMarkup/markupDoCanal).
//
// Atacado: faixas na loja (lojas.config_escada.atacado) — preço por peça =
// custo da peça × multiplicador da faixa (centavos), com trava: nunca abaixo
// do mínimo aceitável por peça (margem mínima da loja + % do canal, e o lucro
// mínimo por peça da faixa de atacado). Abaixo da 1ª faixa = varejo direto.
// Personalização: arte/preparação (fixo por pedido, isenta a partir de N
// peças se ligado) + adicional por peça (0 quando não aumenta tempo).

// Atacado (17/12/2026, combinado com o Gustavo — "o atacado estava barato"):
// o preço parte da REFERÊNCIA = o menor preço por peça que a loja já anuncia
// no canal escolhido (o maior kit/variação com preço salvo, preço de AGORA)
// × peças. Cada faixa dá dois preços: PEDIDA (referência − X%, arredondada
// pra BAIXO — o cliente vê a economia) e FECHA ATÉ (referência − Y%,
// arredondada pra CIMA — até onde descer negociando). Os dois nunca abaixo do
// PISO = custo + trabalho manual (hora × minutos por peça) + lucro mínimo do
// pedido (% do custo; padrão 100% = "gastou 95, lucra no mínimo 95").
// Arredondamento obrigatório: até R$ 100 de 5 em 5 · até R$ 300 de 10 em 10 ·
// acima de 50 em 50. Também compara com o LUCRO PELO ANÚNCIO (vender esse
// volume no melhor kit do canal, pagando a taxa em cada kit).
export const ATACADO_PADRAO = {
  faixas: [
    { min: 10, pedida: 0.1, fecha: 0.2 },
    { min: 50, pedida: 0.15, fecha: 0.3 },
    { min: 100, pedida: 0.2, fecha: 0.35 },
  ],
  horaValor: 30, // R$ por hora do seu trabalho
  minPeca: 1, // minutos de trabalho manual por peça (argola, embalar, separar)
  lucroMinPct: 1, // lucro mínimo do pedido = % do custo (1 = 100%)
  arte: 20, // R$ por pedido
  porPeca: 0.5, // R$ por peça personalizada
  isentarArte: false,
  isentarArteMin: 100,
};

const num = (v) => {
  const x = Number(v);
  return isFinite(x) ? x : 0;
};
const centavos = (v) => Math.round(v * 100) / 100;
const fracao = (v, padrao) => {
  if (v == null || v === "") return padrao;
  const x = num(v);
  return x > 1 ? x / 100 : x;
};

// Config da loja mesclada com o padrão. Faixas antigas ({ min, mult }, de
// antes de 17/12/2026) ganham os descontos padrão da mesma posição.
export function configAtacado(configLoja) {
  const a = { ...ATACADO_PADRAO, ...(configLoja?.atacado || {}) };
  const pad = ATACADO_PADRAO.faixas;
  const faixas = (Array.isArray(a.faixas) && a.faixas.length ? a.faixas : pad)
    .map((f, i) => {
      const p = pad[Math.min(i, pad.length - 1)];
      const pedida = Math.min(0.9, Math.max(0, fracao(f.pedida, p.pedida)));
      const fecha = Math.min(0.9, Math.max(pedida, fracao(f.fecha, p.fecha)));
      return { min: Math.round(num(f.min)), pedida, fecha };
    })
    .filter((f) => f.min > 0)
    .sort((x, y) => x.min - y.min);
  return {
    ...a,
    faixas: faixas.length ? faixas : pad,
    horaValor: Math.max(0, num(a.horaValor)),
    minPeca: Math.max(0, num(a.minPeca)),
    lucroMinPct: Math.max(0, fracao(a.lucroMinPct, 1)),
    arte: num(a.arte),
    porPeca: num(a.porPeca),
    isentarArte: !!a.isentarArte,
    isentarArteMin: Math.round(num(a.isentarArteMin)) || 100,
  };
}

// Faixa em que a quantidade cai (null = abaixo da 1ª → varejo direto).
export function faixaAtacado(qtd, cfgA) {
  let f = null;
  for (const x of cfgA.faixas) if (num(qtd) >= x.min) f = x;
  return f;
}
export function proximaFaixa(qtd, cfgA) {
  return cfgA.faixas.find((x) => x.min > num(qtd)) || null;
}
// "10–49 un." / "100+ un."
export function rotuloFaixa(f, cfgA) {
  const i = cfgA.faixas.indexOf(f);
  const prox = cfgA.faixas[i + 1];
  return prox ? `${f.min}–${prox.min - 1} un.` : `${f.min}+ un.`;
}

// Arredondamento obrigatório do total das peças.
export function passoAtacado(v) {
  return v <= 100 ? 5 : v <= 300 ? 10 : 50;
}
export function arredBaixo(v) {
  const x = num(v);
  if (!(x > 0)) return 0;
  const p = passoAtacado(x);
  const r = Math.floor(x / p + 1e-9) * p;
  return r > 0 ? r : p;
}
export function arredCima(v) {
  const x = num(v);
  if (!(x > 0)) return 0;
  const p = passoAtacado(x);
  return Math.ceil(x / p - 1e-9) * p;
}

// Referência de um item: o menor preço por peça entre as opções anunciadas
// no canal (opcoes = [{ nome, pecas, preco, lucro }], preço de agora).
export function melhorOpcao(opcoes) {
  let melhor = null;
  for (const o of opcoes || []) {
    const pc = num(o.pecas) || 1;
    if (!(num(o.preco) > 0)) continue;
    const porPeca = num(o.preco) / pc;
    if (!melhor || porPeca < melhor.porPeca - 1e-9) melhor = { ...o, pecas: pc, porPeca, lucroPeca: o.lucro != null ? num(o.lucro) / pc : null };
  }
  return melhor;
}

// Piso do pedido (valor das peças): lucro ≥ custo × lucroMinPct e margem ≥ a
// mínima da loja, depois do % do pedido e do trabalho.
export function pisoAtacado({ custo, trabalho = 0, totalPct = 0, margemMin = 0, lucroMinPct = 1 }) {
  const c = num(custo);
  const t = num(trabalho);
  const den1 = 1 - num(totalPct);
  const den2 = 1 - num(totalPct) - num(margemMin);
  const a = den1 > 0 ? (c * (1 + num(lucroMinPct)) + t) / den1 : Infinity;
  const b = den2 > 0 ? (c + t) / den2 : Infinity;
  return Math.max(a, b);
}

// Os preços da faixa: referência, pedida, fecha até e piso (todos do valor
// das PEÇAS — personalização, arte e frete entram por cima).
export function precosDaFaixa({ referencia, faixa, piso }) {
  const ref = num(referencia);
  const pisoA = arredCima(piso);
  if (!faixa || !(ref > 0)) return { referencia: ref, piso: pisoA, pedida: pisoA, fecha: pisoA, noPiso: true };
  let pedida = Math.max(arredBaixo(ref * (1 - faixa.pedida)), pisoA);
  let fecha = Math.max(arredCima(ref * (1 - faixa.fecha)), pisoA);
  if (fecha > pedida) fecha = pedida;
  return { referencia: ref, piso: pisoA, pedida, fecha, noPiso: pedida <= pisoA };
}

// Personalização do pedido: adicional por peça + arte (isenta a partir de N).
export function personalizacaoDoPedido(pecas, p) {
  if (!p?.ativa) return { adicional: 0, arte: 0, arteIsenta: false };
  const pc = num(pecas);
  const arteIsenta = !!p.isentarArte && pc >= num(p.isentarArteMin);
  return { adicional: centavos(num(p.porPeca) * pc), arte: arteIsenta ? 0 : centavos(num(p.arte)), arteIsenta };
}

// Orçamento de um pedido direto (Encomenda em volume). linhas = [{ id, nome,
// custo (por unidade, sem frete), qtd, ref (referência da linha, R$ total),
// lucroAnuncio (R$ total ou null), semRef }]. A faixa é pelo TOTAL de peças;
// abaixo da 1ª faixa cada linha usa o varejo direto (varejoDe(linha) → valor
// total). precoPecas = o preço escolhido pras peças (vazio = a pedida). Frete
// repassado (entra no total, não no lucro); personalização e arte entram no
// total e no lucro, descontado o % do pedido. Trabalho manual só no atacado.
export function orcarPedido({ linhas, cfgA, totalPct = 0, margemMin = 0, pers = null, frete = 0, varejoDe, precoPecas = null, minPeca = null }) {
  const validas = (linhas || []).filter((l) => num(l.qtd) > 0 && num(l.custo) >= 0);
  const pecas = validas.reduce((s, l) => s + num(l.qtd) * (num(l.pecasUn) || 1), 0);
  if (!(pecas > 0)) return null;
  const faixa = faixaAtacado(pecas, cfgA);
  const custo = validas.reduce((s, l) => s + num(l.custo) * num(l.qtd), 0);
  const p = personalizacaoDoPedido(pecas, pers);
  const extras = p.adicional + p.arte;
  let valorPecas;
  let porLinha;
  let atacado = null;
  let trabalho = 0;
  let horas = 0;
  if (faixa) {
    const mp = minPeca != null && minPeca !== "" ? Math.max(0, num(minPeca)) : cfgA.minPeca;
    horas = (pecas * mp) / 60;
    trabalho = centavos(horas * cfgA.horaValor);
    const referencia = centavos(validas.reduce((s, l) => s + num(l.ref), 0));
    const piso = pisoAtacado({ custo, trabalho, totalPct, margemMin, lucroMinPct: cfgA.lucroMinPct });
    atacado = precosDaFaixa({ referencia, faixa, piso });
    const temAnuncio = validas.every((l) => l.lucroAnuncio != null);
    atacado.lucroAnuncio = temAnuncio ? centavos(validas.reduce((s, l) => s + num(l.lucroAnuncio), 0)) : null;
    atacado.semRef = validas.some((l) => l.semRef);
    valorPecas = num(precoPecas) > 0 ? centavos(num(precoPecas)) : atacado.pedida;
    const baseRef = referencia > 0 ? referencia : custo || 1;
    porLinha = validas.map((l) => {
      const peso = referencia > 0 ? num(l.ref) : num(l.custo) * num(l.qtd);
      const sub = centavos((valorPecas * peso) / baseRef);
      return { ...l, subtotal: sub, precoPeca: sub / num(l.qtd), varejo: false };
    });
  } else {
    porLinha = validas.map((l) => {
      const sub = num(varejoDe?.(l)) || 0;
      return { ...l, precoPeca: sub / num(l.qtd), subtotal: centavos(sub), varejo: true };
    });
    valorPecas = centavos(porLinha.reduce((s, l) => s + l.subtotal, 0));
  }
  const receita = valorPecas + extras;
  const total = centavos(receita + num(frete));
  const lucro = receita * (1 - num(totalPct)) - custo - trabalho;
  const r = {
    pecas,
    faixa,
    linhas: porLinha,
    valorPecas,
    custo,
    trabalho,
    horas,
    ganhoHora: horas > 0 ? (lucro + trabalho) / horas : null,
    personalizacao: p.adicional,
    arte: p.arte,
    arteIsenta: p.arteIsenta,
    frete: num(frete),
    total,
    lucro,
    margem: receita > 0 ? lucro / receita : null,
    atacado,
  };
  if (atacado) {
    r.economia = atacado.referencia > 0 ? atacado.referencia - valorPecas : null;
    r.economiaPct = atacado.referencia > 0 ? 1 - valorPecas / atacado.referencia : null;
    r.abaixoPiso = valorPecas < atacado.piso - 0.004;
    r.perdeProAnuncio = atacado.lucroAnuncio != null && lucro < atacado.lucroAnuncio;
  }
  return r;
}
