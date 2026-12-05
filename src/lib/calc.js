// Lógica de custo e precificação — mesma validada na planilha "Precificador Ohra 2.0"
// e no protótipo Claude. Mantida como funções puras para ser fácil de testar.
import { totalItens } from "../components/SeletorItens.jsx";

// Faixas oficiais Shopee (vendedor CNPJ) — conferido em 27/09/2026 direto no
// artigo oficial "Política de Comissão para vendedores CNPJ e CPF"
// (seller.shopee.com.br/edu/article/26839, atualizado 18/09/2026): a partir
// de 01/10/2026 o fixo até R$79,99 sobe de R$4,00 pra R$4,50 (já aplicado —
// preço definido agora vale pras vendas de outubro em diante) e acima de
// R$500 o fixo é R$26. Abaixo de R$9 o adicional vira metade do preço
// (tratado em resolverTaxasNoPreco). Não modela o adicional de R$3/item pra
// vendedor CPF com mais de 450 pedidos em 90 dias.
export const SHOPEE_TIERS = [
  { label: "Até R$79,99", min: 0, max: 79.99, pct: 0.2, fixo: 4.5 },
  { label: "R$80,00–99,99", min: 80, max: 99.99, pct: 0.14, fixo: 16 },
  { label: "R$100,00–199,99", min: 100, max: 199.99, pct: 0.14, fixo: 20 },
  { label: "R$200,00–499,99", min: 200, max: 499.99, pct: 0.14, fixo: 26 },
  { label: "Acima de R$500,00", min: 500, max: 9999999, pct: 0.14, fixo: 26 },
];

// Comissão por categoria no Mercado Livre — oficialmente Clássico varia de 10%
// a 14% e Premium de 15% a 19% dependendo da categoria (mercadolivre.com.br/
// ajuda/quanto-custa-vender-um-produto_1338, validado 06/09/2026). Os valores
// abaixo são os percentuais específicos de "Casa, Móveis e Decoração" (onde
// produtos impressos em 3D tipicamente se encaixam); "Beleza" fica de fora
// dessa validação oficial e mantém uma estimativa dentro da faixa divulgada.
export const ML_CATEGORY_PCT = {
  "Casa & Decoração": { classico: 0.13, premium: 0.18 },
  Beleza: { classico: 0.135, premium: 0.185 },
};

// Mercado Livre: desde 02/03/2026 NÃO existe mais taxa fixa por venda — toda
// venda paga a tarifa % da categoria + o "custo dos Envios", que depende do
// PESO (embalagem final) e da FAIXA DE PREÇO, mesmo quando o comprador paga o
// frete (abaixo de R$79 inclui o frete grátis padrão; a partir de R$79 inclui
// o frete grátis rápido obrigatório). Tabela oficial conferida em 27/09/2026
// em mercadolivre.com.br/ajuda/custos-envio-reputacao-verde-mercado-lider_40538
// (MercadoLíder, reputação verde ou sem reputação — já com o desconto da
// reputação verde; envios Full/Coleta/Agências). Produtos abaixo de R$19
// pagam no máximo metade do preço. Kit vendido como um anúncio paga UM custo.
export const ML_ENVIO_FAIXAS_PRECO = [
  { label: "R$0–18,99", min: 0, max: 18.99 },
  { label: "R$19–48,99", min: 19, max: 48.99 },
  { label: "R$49–78,99", min: 49, max: 78.99 },
  { label: "R$79–99,99", min: 79, max: 99.99 },
  { label: "R$100–119,99", min: 100, max: 119.99 },
  { label: "R$120–149,99", min: 120, max: 149.99 },
  { label: "R$150–199,99", min: 150, max: 199.99 },
  { label: "A partir de R$200", min: 200, max: 9999999 },
];
// [peso máximo em kg, valores por faixa de preço (mesma ordem acima)]
export const ML_ENVIO_TABELA = [
  [0.3, [5.65, 6.85, 8.15, 12.95, 14.95, 16.95, 19.05, 21.65]],
  [0.5, [5.95, 6.95, 8.25, 13.85, 16.15, 18.15, 20.45, 23.25]],
  [1, [6.05, 7.15, 8.45, 14.45, 16.85, 19.05, 21.35, 24.45]],
  [1.5, [6.15, 7.35, 8.65, 14.75, 17.15, 19.45, 21.75, 25.45]],
  [2, [6.25, 7.45, 8.75, 15.05, 17.65, 19.85, 22.25, 25.55]],
  [3, [6.35, 8.65, 9.15, 16.45, 19.15, 21.65, 24.35, 27.05]],
  [4, [6.45, 8.75, 9.75, 17.85, 20.75, 23.35, 26.35, 29.25]],
  [5, [6.55, 8.85, 10.25, 19.75, 22.85, 26.05, 29.25, 32.45]],
  [6, [6.65, 8.95, 10.35, 25.95, 29.15, 33.35, 36.45, 40.85]],
  [7, [6.75, 9.05, 10.45, 27.55, 31.65, 36.75, 40.85, 45.25]],
  [8, [6.85, 9.25, 10.55, 29.45, 34.35, 39.25, 44.15, 49.35]],
  [9, [6.95, 9.35, 10.65, 30.25, 35.25, 40.35, 45.35, 50.75]],
  [10, [7.05, 9.45, 10.85, 38.25, 45.05, 51.95, 58.75, 65.85]],
  [11, [7.05, 9.65, 11.05, 41.65, 48.55, 55.45, 62.35, 69.35]],
  [13, [7.15, 10.05, 11.45, 42.55, 49.75, 56.85, 63.85, 70.95]],
  [15, [7.25, 10.25, 11.65, 45.55, 52.95, 60.55, 68.15, 75.65]],
  [17, [7.35, 10.45, 11.85, 48.95, 56.55, 64.05, 71.35, 79.35]],
  [20, [7.45, 10.65, 12.05, 55.15, 64.35, 73.55, 82.75, 91.95]],
  [25, [7.65, 11.05, 12.25, 64.55, 75.75, 85.45, 96.25, 106.85]],
  [30, [7.75, 11.25, 12.45, 66.45, 76.05, 86.25, 97.15, 107.85]],
];
// Sem peso cadastrado, o app assume a faixa mais leve (até 0,3 kg) e avisa.
export const ML_PESO_PADRAO_G = 300;

export function custoEnvioML(pesoG, preco) {
  const kg = Number(pesoG) > 0 ? Number(pesoG) / 1000 : ML_PESO_PADRAO_G / 1000;
  const linha = ML_ENVIO_TABELA.find(([max]) => kg <= max) || ML_ENVIO_TABELA[ML_ENVIO_TABELA.length - 1];
  const p = Number(preco) || 0;
  let idx = ML_ENVIO_FAIXAS_PRECO.findIndex((f) => p >= f.min && p <= f.max);
  if (idx < 0) idx = p < 19 ? 0 : ML_ENVIO_FAIXAS_PRECO.length - 1;
  const v = linha[1][idx];
  return p > 0 && p < 19 ? Math.min(v, p / 2) : v;
}

// Faixas do ML no formato das outras (min/max/fixo) pra um peso — o "fixo" é
// o custo dos Envios daquela faixa de preço.
export function mlFaixas(pesoG) {
  return ML_ENVIO_FAIXAS_PRECO.map((f) => ({ label: f.label, min: f.min, max: f.max, fixo: custoEnvioML(pesoG, f.min > 0 ? f.min : 18.99) }));
}

// Taxas do TikTok Shop Brasil vigentes desde 15/jul/2026 — só duas faixas,
// definidas pelo preço do item já com desconto aplicado (não por categoria).
// + "Taxa de serviço do SFP" de 6% sobre o item com desconto (programa de frete
// do TikTok) — conferida na liquidação do 1º pedido real (21/10/2026: R$ 17,90 →
// comissão R$ 1,79 + SFP R$ 1,07 + R$ 4 por item = R$ 6,86). `pct` = comissão + SFP.
export const TIKTOK_SFP = 0.06;
export const TIKTOK_TIERS = [
  { label: "Abaixo de R$50,00", min: 0, max: 49.99, comissao: 0.1, sfp: TIKTOK_SFP, pct: 0.1 + TIKTOK_SFP, fixo: 4 },
  { label: "A partir de R$50,00", min: 50, max: 9999999, comissao: 0.06, sfp: TIKTOK_SFP, pct: 0.06 + TIKTOK_SFP, fixo: 6 },
];

// Comissão da Shein Marketplace Brasil — conferida em 27/09/2026 direto na
// página oficial br.shein.com/SHEIN-Commission-Policy-a-1420.html: "Outras
// Categorias — pedidos criados após 1º de março de 2026: taxa ajustada de 16%
// para 18%" (vestuário feminino é 20%, irrelevante pra impressos em 3D). Sem
// taxa fixa por venda e sem variação por faixa de preço.
export const SHEIN_TIERS = [{ label: "Padrão (todas as faixas de preço)", min: 0, max: 9999999, pct: 0.18, fixo: 0 }];

// Valores padrão dos campos de Custo de Produção — usados tanto na primeira
// vez que a aba abre quanto quando alguém preenche o detalhamento de um
// produto antigo que foi cadastrado sem essa informação (ver Produtos.jsx).
export const DEFAULTS_PRODUCAO = {
  comprimento: 5,
  diametro: 1.75,
  densidade: 1.24,
  tempo: 35,
  kwh: 1.05,
  consumo: 350,
  falhasPct: 10,
  manutencaoPct: 15,
  acabamentoPct: 10,
  consumiveisItens: [],
  maquina: 3198,
  prazoMeses: 12,
  horasDia: 6,
  diasMes: 26,
  modelagem: 0,
};

// Quando "Peças por placa" (pecasPorPlaca) é maior que 1, comprimento e
// tempo de impressão são tratados como o TOTAL gasto pra imprimir a chapa
// inteira de uma vez (várias peças juntas, aproveitando o espaço da mesa) —
// daí o custo de material/energia/manutenção/falhas/acabamento/ROI da
// chapa é dividido pelo número de peças pra chegar no custo de cada uma.
// Consumíveis e modelagem continuam por peça (já têm sua própria
// quantidade em SeletorItens), não entram nessa divisão.
// Como o produto é impresso (30/10/2026) — producao_detalhe.impressao:
// "uma" (padrão, a conta de sempre), "ams" (uma mesa, a impressora troca de
// cor: ams.filamentos [{materialNome, gramas}] + ams.purga em g) ou "varias"
// (partes impressas separadas: mesas [{nome, materialNome, comprimento (m),
// tempo (min), rende, leva}] — cada mesa rende N partes e 1 unidade leva M).
export function modoImpressao(d) {
  return d?.impressao === "ams" || d?.impressao === "varias" ? d.impressao : "uma";
}

// Nome de 1 unidade do produto (peça, kit, conjunto…) — só pros rótulos.
export function nomeDaUnidade(d) {
  const u = d?.unidade;
  return u?.tipo === "kit" ? String(u.nome || "").trim() || "kit" : "peça";
}

// Gramas por metro de filamento (mesma fórmula do peso da chapa).
export function gramasPorMetro(diametro, densidade) {
  return Math.PI * Math.pow((Number(diametro) || 0) / 2, 2) * (Number(densidade) || 0);
}

// Mesas do detalhamento em formato de conta: [{ nome, fils: [{nome, pesoG,
// precoKg}], tempo, rende, leva }]. `precoDe(nomeDoFilamento)` dá o preço/kg
// de cada filamento (preço ao vivo). "uma" = null (a conta antiga continua).
export function mesasDoDetalhe(d, precoDe, pecas = 1) {
  const modo = modoImpressao(d);
  if (modo === "uma") return null;
  const n = (v) => {
    const x = Number(String(v ?? "").replace(",", "."));
    return isFinite(x) ? x : 0;
  };
  if (modo === "ams") {
    const fils = (d.ams?.filamentos || [])
      .filter((f) => n(f.gramas) > 0)
      .map((f) => ({ nome: f.materialNome || d.materialNome, pesoG: n(f.gramas), precoKg: precoDe(f.materialNome || d.materialNome) }));
    const purga = n(d.ams?.purga);
    if (purga > 0) fils.push({ nome: "purga", purga: true, pesoG: purga, precoKg: precoDe(fils[0]?.nome || d.materialNome) });
    return [{ nome: "Mesa (AMS)", fils, tempo: n(d.tempo), rende: Math.max(1, n(pecas) || 1), leva: 1 }];
  }
  const gm = gramasPorMetro(d.diametro, d.densidade);
  return (d.mesas || []).map((m, idx) => ({
    nome: String(m.nome || "").trim() || `Mesa ${idx + 1}`,
    fils: [{ nome: m.materialNome || d.materialNome, pesoG: n(m.comprimento) * gm, precoKg: precoDe(m.materialNome || d.materialNome) }],
    tempo: n(m.tempo),
    rende: Math.max(1, n(m.rende) || 1),
    leva: m.leva === "" || m.leva == null ? 1 : n(m.leva),
  }));
}

// Campos "de compatibilidade" do detalhamento em AMS/várias mesas: o resto do
// app (Registro de impressões, capacidade, Otimização, planejar kit) lê
// producao_detalhe.tempo/comprimento/materialNome e pecas_por_impressao como
// UMA mesa. Aqui vira o lote equivalente: tempo e filamento por unidade × peças
// do lote (várias mesas = o "rende" da 1ª mesa). Puro.
export function derivarDetalhe(d, pecas) {
  const modo = modoImpressao(d);
  const n = (v) => {
    const x = Number(String(v ?? "").replace(",", "."));
    return isFinite(x) ? x : 0;
  };
  if (modo === "uma") return { detalhe: d, pecas };
  const gm = gramasPorMetro(d.diametro, d.densidade) || 1;
  if (modo === "ams") {
    const fils = d.ams?.filamentos || [];
    const g = fils.reduce((t, f) => t + n(f.gramas), 0) + n(d.ams?.purga);
    return { detalhe: { ...d, comprimento: Math.round((g / gm) * 100) / 100, materialNome: fils[0]?.materialNome || d.materialNome }, pecas };
  }
  const mesas = d.mesas || [];
  if (!mesas.length) return { detalhe: d, pecas };
  // lote equivalente = conjuntos que UMA rodada de todas as mesas fecha (05/12/2026: o
  // Ore e Confie tem letras rendendo 60 e chaveiro 24 → 24, não 60). O custo e o tempo por
  // unidade não mudam (tempo/comprimento do lote são escalados por ele).
  const lote = Math.max(1, Math.min(...mesas.map((m) => Math.floor((n(m.rende) || 1) / Math.max(1e-9, m.leva === "" || m.leva == null ? 1 : n(m.leva) || 1)))) || 1);
  let tempoUn = 0;
  let metrosUn = 0;
  for (const m of mesas) {
    const f = (m.leva === "" || m.leva == null ? 1 : n(m.leva)) / Math.max(1, n(m.rende) || 1);
    tempoUn += n(m.tempo) * f;
    metrosUn += n(m.comprimento) * f;
  }
  return {
    detalhe: { ...d, tempo: Math.round(tempoUn * lote * 10) / 10, comprimento: Math.round(metrosUn * lote * 100) / 100, materialNome: mesas[0].materialNome || d.materialNome },
    pecas: lote,
  };
}

/** Lote de um produto cadastrado: { pecas, tempo } (várias mesas = a rodada completa, mesmo com o valor gravado antigo). */
export function loteDoProduto(p) {
  const gravado = Number(p?.pecas_por_impressao) || 1;
  const d = p?.producao_detalhe;
  if (!d || d.impressao !== "varias" || !d.mesas?.length) return { pecas: gravado, tempo: Number(d?.tempo) || null };
  const r = derivarDetalhe(d, gravado);
  return { pecas: r.pecas || gravado, tempo: Number(r.detalhe?.tempo) || null };
}
export const pecasDoLote = (p) => loteDoProduto(p).pecas;
/** "chapa de 12" / "2 mesas · 24 por rodada". */
export function textoChapa(p) {
  const ms = p?.producao_detalhe?.impressao === "varias" ? p.producao_detalhe.mesas || [] : [];
  return ms.length > 1 ? `${ms.length} mesas · ${pecasDoLote(p)} por rodada` : `chapa de ${Math.max(1, pecasDoLote(p))}`;
}

// Conta por mesa (AMS / várias mesas): cada filamento com o preço dele, cada
// mesa dividida pelo que rende × o que 1 unidade leva.
function calcPorMesas(i) {
  const roiHora = i.custoHoraMaquina != null ? i.custoHoraMaquina : i.maquina / ((i.horasDia * i.diasMes * i.prazoMeses) || 1);
  const extras = (i.manutencaoPct ?? 0.15) + i.falhasPct + (i.acabamentoPct ?? 0.1);
  let material = 0;
  let peso = 0;
  let tempoUn = 0;
  const mesas = [];
  for (const m of i.mesas) {
    const fator = m.leva / Math.max(1, m.rende);
    const matMesa = m.fils.reduce((t, f) => t + (f.pesoG / 1000) * f.precoKg, 0);
    const pesoMesa = m.fils.reduce((t, f) => t + f.pesoG, 0);
    const enerMesa = ((i.kwh / 1000) * i.consumo) * (m.tempo / 60);
    const maqMesa = (roiHora / 60) * m.tempo;
    const custoMesa = matMesa * (1 + extras) + enerMesa + maqMesa;
    material += matMesa * fator;
    peso += pesoMesa * fator;
    tempoUn += m.tempo * fator;
    mesas.push({ nome: m.nome, rende: m.rende, leva: m.leva, tempo: m.tempo, pesoG: pesoMesa, custoMesa, porUnidade: custoMesa * fator, fils: m.fils });
  }
  const energia = ((i.kwh / 1000) * i.consumo) * (tempoUn / 60);
  const roiPeca = (roiHora / 60) * tempoUn;
  const manutencao = material * (i.manutencaoPct ?? 0.15);
  const falhas = material * i.falhasPct;
  const acabamento = material * (i.acabamentoPct ?? 0.1);
  const artesanal = Number(i.artesanal) || 0;
  const total = material + energia + manutencao + falhas + acabamento + i.consumiveis + roiPeca + i.modelagem + artesanal;
  return { peso: peso + (Number(i.pesoArtesanal) || 0), peso3d: peso, material, energia, manutencao, falhas, acabamento, roiPeca, consumiveis: i.consumiveis, modelagem: i.modelagem, artesanal, total, precoRapido: total * (1 + i.markupRapido), tempoUn, mesas };
}

export function calcProducao(i) {
  if (!i.sem3d && Array.isArray(i.mesas) && i.mesas.length) return calcPorMesas(i);
  // Produto só artesanal (detalhe.sem3d): a parte impressa some — sobra a parte
  // artesanal (custo e peso por peça, já divididos pelo lote — custoArtesanal).
  if (i.sem3d) {
    const art = Number(i.artesanal) || 0;
    const z = 0;
    return { peso: Number(i.pesoArtesanal) || 0, material: z, energia: z, manutencao: z, falhas: z, acabamento: z, roiPeca: z, consumiveis: z, modelagem: z, artesanal: art, total: art, precoRapido: art * (1 + (i.markupRapido || 0)) };
  }
  const pecas = Math.max(1, Number(i.pecasPorPlaca) || 1);
  const pesoChapa = Math.PI * Math.pow(i.diametro / 2, 2) * i.comprimento * i.densidade;
  const materialChapa = (i.precoKg / 1000) * pesoChapa;
  const energiaChapa = ((i.kwh / 1000) * i.consumo) * (i.tempo / 60);
  const manutencaoChapa = materialChapa * (i.manutencaoPct ?? 0.15);
  const falhasChapa = materialChapa * i.falhasPct;
  const acabamentoChapa = materialChapa * (i.acabamentoPct ?? 0.1);
  // Máquina: com a farm configurada (v47) vem pronta da impressora (valor
  // pago ÷ vida útil + manutenção/h); sem ela, a conta antiga por prazo.
  const roiHora = i.custoHoraMaquina != null ? i.custoHoraMaquina : i.maquina / ((i.horasDia * i.diasMes * i.prazoMeses) || 1);
  const roiPecaChapa = (roiHora / 60) * i.tempo;
  const peso = pesoChapa / pecas;
  const material = materialChapa / pecas;
  const energia = energiaChapa / pecas;
  const manutencao = manutencaoChapa / pecas;
  const falhas = falhasChapa / pecas;
  const acabamento = acabamentoChapa / pecas;
  const roiPeca = roiPecaChapa / pecas;
  const artesanal = Number(i.artesanal) || 0;
  const total = material + energia + manutencao + falhas + acabamento + i.consumiveis + roiPeca + i.modelagem + artesanal;
  const precoRapido = total * (1 + i.markupRapido);
  return { peso: peso + (Number(i.pesoArtesanal) || 0), peso3d: peso, material, energia, manutencao, falhas, acabamento, roiPeca, consumiveis: i.consumiveis, modelagem: i.modelagem, artesanal, total, precoRapido, tempoUn: i.tempo / pecas, pesoChapa };
}

// Entrada do calcProducao a partir do detalhamento salvo (producao_detalhe).
// `maquina` = produto._maquina (lib/farm.js): energia e máquina vêm da
// impressora/farm; sem ela, dos campos antigos do detalhamento.
export function entradaDoDetalhe(detalhe, { precoKg = 0, consumiveis = 0, pecasPorPlaca = 1, maquina = null, markupRapido = 0, artesanal = null, materiais = null } = {}) {
  const n = (v) => {
    const x = Number(v);
    return isFinite(x) ? x : 0;
  };
  const d = detalhe || {};
  return {
    comprimento: n(d.comprimento),
    diametro: n(d.diametro),
    densidade: n(d.densidade),
    tempo: n(d.tempo),
    precoKg,
    kwh: maquina ? maquina.tarifa : n(d.kwh),
    consumo: maquina ? maquina.potencia : n(d.consumo),
    falhasPct: n(d.falhasPct) / 100,
    manutencaoPct: n(d.manutencaoPct) / 100,
    acabamentoPct: n(d.acabamentoPct) / 100,
    consumiveis,
    maquina: n(d.maquina),
    prazoMeses: n(d.prazoMeses),
    horasDia: n(d.horasDia),
    diasMes: n(d.diasMes),
    custoHoraMaquina: maquina ? maquina.custoHoraMaquina : null,
    modelagem: n(d.modelagem),
    markupRapido,
    pecasPorPlaca: n(pecasPorPlaca) || 1,
    sem3d: !!d.sem3d,
    artesanal: artesanal ? artesanal.porPeca : 0,
    pesoArtesanal: artesanal ? artesanal.pesoPorPeca : 0,
    mesas: mesasDoDetalhe(d, precoDoFilamento(materiais, precoKg), pecasPorPlaca),
  };
}

// Preço/kg de um filamento pelo nome (materiais ao vivo); sem lista ou sem o
// filamento = o preço do filamento principal.
export function precoDoFilamento(materiais, precoKg = 0) {
  const fil = (materiais || []).filter((m) => (m.tipo || "filamento") === "filamento");
  return (nome) => {
    const m = nome ? fil.find((x) => x.nome === nome) : null;
    return m ? Number(m.preco) || 0 : precoKg;
  };
}

// Parte ARTESANAL do produto (22/10/2026 — vela, suporte de cimento, molde…):
// producao_detalhe.artesanal = { itens: [{itemId, quantidade}] (Materiais →
// Consumíveis, preço ao vivo), avulsos: [{nome, valor}] (valor digitado), lote
// (a receita rende N peças; padrão 1), peso (g da parte artesanal por peça) }.
// Só custo: sem falhas, sem mão de obra. Soma no custo de produção da peça.
export function custoArtesanal(detalhe, materiais) {
  const a = detalhe?.artesanal;
  if (!a) return null;
  const n = (v) => {
    const x = Number(String(v ?? "").replace(",", "."));
    return isFinite(x) ? x : 0;
  };
  const cat = (materiais || []).filter((m) => m.tipo === "consumivel");
  const linhas = [];
  for (const it of a.itens || []) {
    const m = cat.find((c) => c.id === it.itemId);
    if (!m) continue;
    linhas.push({ nome: m.nome, quantidade: n(it.quantidade), unidade: m.unidade, preco: n(m.preco), custo: n(m.preco) * n(it.quantidade) });
  }
  for (const av of a.avulsos || []) {
    if (!String(av.nome || "").trim() && !n(av.valor)) continue;
    linhas.push({ nome: av.nome || "item avulso", avulso: true, custo: n(av.valor) });
  }
  const lote = Math.max(1, n(a.lote) || 1);
  const totalLote = linhas.reduce((t, l) => t + l.custo, 0);
  return { linhas, lote, totalLote, porPeca: totalLote / lote, pesoPorPeca: n(a.peso), vazio: !linhas.length };
}

// Custo de produção por peça de um produto JÁ CADASTRADO (com detalhamento
// salvo), recalculado ao vivo com o preço ATUAL do material — mesma fórmula
// usada em Produtos.jsx e Custo de Produção, só que reaproveitável por
// qualquer tela que precise só do número final (ex: Registro de Impressões).
// Retorna null se o produto não tiver detalhamento de produção salvo.
export function custoProdutoPorPeca(produto, materiais) {
  const detalhe = produto?.producao_detalhe;
  if (!detalhe) return null;
  const n = (v) => {
    const x = Number(v);
    return isFinite(x) ? x : 0;
  };
  const filamentos = (materiais || []).filter((m) => (m.tipo || "filamento") === "filamento");
  const material = filamentos.find((m) => m.nome === detalhe.materialNome) || filamentos[0] || null;
  const consumiveisCatalogo = (materiais || [])
    .filter((m) => m.tipo === "consumivel")
    .map((m) => ({ id: m.id, nome: m.nome, preco: m.preco, unidade: m.unidade }));
  const custoConsumiveis = totalItens(consumiveisCatalogo, detalhe.consumiveisItens || []);
  return calcProducao(entradaDoDetalhe(detalhe, {
    precoKg: material?.preco ?? 0,
    consumiveis: custoConsumiveis,
    pecasPorPlaca: n(produto.pecas_por_impressao) || 1,
    maquina: produto._maquina,
    artesanal: custoArtesanal(detalhe, materiais),
    materiais,
  }));
}

// comissao/fixo já resolvidos (pct 0-1, fixo em R$); min/max só existem quando a faixa é conhecida (Shopee/ML)
export function calcCanal({ imposto, comissaoPct, taxaFixa, custosFixosPct, lucratividadePct, custoProduto, frete, embalagem, min, max }) {
  const custoTotal = custoProduto + frete + embalagem;
  const totalPct = imposto + comissaoPct + custosFixosPct;
  // Se comissão + imposto + custos fixos + lucratividade desejada passar de
  // 100%, não existe preço que feche a conta — vira "—" na tela em vez de um
  // preço negativo sem aviso.
  const denom = 1 - (totalPct + lucratividadePct);
  const markup = denom > 0 ? 1 / denom : null;
  const preco = markup != null ? (custoTotal + taxaFixa) * markup : null;
  const lucro = preco != null ? preco * (1 - totalPct) - taxaFixa - custoTotal : null;
  const margem = preco != null && preco > 0 ? lucro / preco : null;
  const faixaOk = min == null ? null : preco != null && preco >= min && preco <= max;
  const lucroEm = (p) => (p > 0 ? p * (1 - totalPct) - taxaFixa - custoTotal : null);
  return { custoTotal, totalPct, markup, preco, lucro, margem, faixaOk, lucroEm };
}

// Anúncio patrocinado (Shopee Ads / Mercado Ads): o preço no anúncio não muda,
// só o lucro daquela venda específica cai pelo % investido em Ads sobre o preço.
export function aplicarAds(resultadoCanal, adsPct) {
  const pct = adsPct || 0;
  const custoAds = resultadoCanal.preco * pct;
  const lucroComAds = resultadoCanal.lucro - custoAds;
  const margemComAds = resultadoCanal.preco > 0 ? lucroComAds / resultadoCanal.preco : null;
  return { custoAds, lucroComAds, margemComAds };
}

// Testa as faixas da Shopee em ordem e fica com a primeira que "fecha"
// (preço calculado cai dentro da própria faixa usada pra calcular).
// Faixas pra CALCULAR preço (não pra exibir): inclui o trecho de item barato,
// onde o adicional é metade do preço (entra como +50% de comissão, sem fixo).
function faixasCalculoShopee() {
  const [primeira, ...resto] = SHOPEE_TIERS;
  return [{ label: "Abaixo de R$9 (adicional = metade do preço)", min: 0, max: 8.99, pct: primeira.pct + 0.5, fixo: 0 }, { ...primeira, min: 9 }, ...resto];
}
function faixasCalculoML(pesoG) {
  const faixas = mlFaixas(pesoG);
  const f0 = faixas[0];
  const corte = Math.min(18.99, 2 * f0.fixo);
  // abaixo de R$19 o ML cobra no máx. metade do preço: até 2× o valor da tabela é proporcional
  return [{ label: `${f0.label} (metade do preço)`, min: 0, max: corte - 0.01, fixo: 0, meiaPreco: true }, { ...f0, min: corte }, ...faixas.slice(1)];
}

export function resolverFaixaShopee(base) {
  for (const tier of faixasCalculoShopee()) {
    const resultado = calcCanal({ ...base, comissaoPct: tier.pct, taxaFixa: tier.fixo, min: tier.min, max: tier.max });
    if (resultado.faixaOk) return { tier, resultado };
  }
  const tier = SHOPEE_TIERS[SHOPEE_TIERS.length - 1];
  return { tier, resultado: calcCanal({ ...base, comissaoPct: tier.pct, taxaFixa: tier.fixo, min: tier.min, max: tier.max }) };
}

// Mesma ideia pro TikTok Shop — só duas faixas, sem categoria.
export function resolverFaixaTikTok(base) {
  for (const tier of TIKTOK_TIERS) {
    const resultado = calcCanal({ ...base, comissaoPct: tier.pct, taxaFixa: tier.fixo, min: tier.min, max: tier.max });
    if (resultado.faixaOk) return { tier, resultado };
  }
  const tier = TIKTOK_TIERS[TIKTOK_TIERS.length - 1];
  return { tier, resultado: calcCanal({ ...base, comissaoPct: tier.pct, taxaFixa: tier.fixo, min: tier.min, max: tier.max }) };
}

// Mesma ideia para o Mercado Livre, dada a categoria e o tipo de anúncio
// (Clássico ou Premium — Premium cobra mais mas permite parcelamento sem
// juros pro comprador).
export function resolverFaixaML(categoria, base, tipoAnuncio = "classico", pesoG = null) {
  const pcts = ML_CATEGORY_PCT[categoria] ?? { classico: 0.13, premium: 0.18 };
  const comissaoPct = tipoAnuncio === "premium" ? pcts.premium : pcts.classico;
  const faixas = faixasCalculoML(pesoG);
  for (const tier of faixas) {
    const resultado = calcCanal({ ...base, comissaoPct: comissaoPct + (tier.meiaPreco ? 0.5 : 0), taxaFixa: tier.fixo, min: tier.min, max: tier.max });
    if (resultado.faixaOk) return { tier, resultado };
  }
  const tier = faixas[faixas.length - 1];
  return { tier, resultado: calcCanal({ ...base, comissaoPct, taxaFixa: tier.fixo, min: tier.min, max: tier.max }) };
}

// Única fonte da comissão/taxa fixa da Shein (faixa única, sem categoria) —
// qualquer lugar que precise só do valor "cru" (sem montar um preço via
// calcCanal) chama isso em vez de indexar SHEIN_TIERS[0] direto, pra não
// duplicar a mesma faixa espalhada pelos componentes (Precificação por
// Canal, resolverFaixaShein logo abaixo, resolverTaxasNoPreco).
export function resolverTaxasShein() {
  return SHEIN_TIERS[0];
}

// Shein: uma faixa só, sem categoria — resolve trivial, mas mantido no
// mesmo formato de resolverFaixaX pra encaixar direto onde os outros três
// já são usados (Ranking, Comparativo, Promoções, Taxas Marketplace).
export function resolverFaixaShein(base) {
  const tier = resolverTaxasShein();
  return { tier, resultado: calcCanal({ ...base, comissaoPct: tier.pct, taxaFixa: tier.fixo, min: tier.min, max: tier.max }) };
}

// Comissão/taxa fixa que REALMENTE valem pra um preço já definido (editado à
// mão, com desconto aplicado, preço de um kit/combo etc.) — as resolverFaixaX
// acima acham a faixa a partir do preço TEÓRICO (calculado por custo + margem
// desejada); reaproveitar esse totalPct/taxaFixa (via `.lucroEm(outroPreco)`)
// só dá o resultado certo se os dois preços caírem na MESMA faixa. Shopee, ML
// e TikTok têm comissão e/ou taxa fixa diferentes por faixa de preço final —
// essa função acha a faixa certa pro preço informado, não pra um preço
// diferente calculado antes. Shein tem faixa única (16%, sem taxa fixa) —
// sem risco de cair na faixa errada, mas ainda assim resolvida aqui (e não
// deixada pro "usa a taxa fixa do canal") porque o canal Shein cadastrado
// não guarda comissao_pct/taxa_fixa na tabela `canais` (esses campos só
// existem de verdade pra canal "custom" — Shein usa SHEIN_TIERS direto,
// igual Shopee/ML/TikTok, ver useRankingData.js); devolver null aqui fazia
// `resultadoNoPreco` cair no fallback `canal?.comissao_pct || 0`, ou seja,
// 0% de comissão pra Shein em qualquer lugar que reavalie um preço (clonar
// preço pra outro canal, Promoções, editar preço em Preços por Canal). Só
// canal customizado de verdade não tem faixa nenhuma — devolve null só pra
// esse (quem chama usa a taxa fixa cadastrada no próprio canal).
export function resolverTaxasNoPreco(canalTipo, preco, mlCategoria, mlTipoAnuncio = "classico", pesoG = null) {
  if (canalTipo === "shopee") {
    const tier = SHOPEE_TIERS.find((t) => preco >= t.min && preco <= t.max) || SHOPEE_TIERS[SHOPEE_TIERS.length - 1];
    // abaixo de R$9 o adicional por item é metade do preço (regra oficial)
    return { comissaoPct: tier.pct, taxaFixa: preco > 0 && preco < 9 ? Math.min(tier.fixo, preco / 2) : tier.fixo };
  }
  if (canalTipo === "ml") {
    const pcts = ML_CATEGORY_PCT[mlCategoria] ?? { classico: 0.13, premium: 0.18 };
    return { comissaoPct: mlTipoAnuncio === "premium" ? pcts.premium : pcts.classico, taxaFixa: custoEnvioML(pesoG, preco) };
  }
  if (canalTipo === "tiktok") {
    const tier = TIKTOK_TIERS.find((t) => preco >= t.min && preco <= t.max) || TIKTOK_TIERS[TIKTOK_TIERS.length - 1];
    return { comissaoPct: tier.pct, taxaFixa: tier.fixo };
  }
  if (canalTipo === "shein") {
    const tier = resolverTaxasShein();
    return { comissaoPct: tier.pct, taxaFixa: tier.fixo };
  }
  return null;
}

// Lucro/margem de um preço já definido, com a faixa certa pra ESSE preço (ver
// resolverTaxasNoPreco) — usar no lugar de `.lucroEm(outroPreco)` sempre que o
// preço avaliado pode ser bem diferente do preço que resolveu a faixa
// original (desconto grande, kit com várias unidades, preço editado à mão…).
// `canal` só precisa ter `.tipo` e, quando for canal customizado, `comissao_pct`/`taxa_fixa`.
export function resultadoNoPreco(canal, base, preco, mlCategoria, mlTipoAnuncio = "classico", pesoG = null) {
  if (!(preco > 0)) return null;
  const taxas = resolverTaxasNoPreco(canal?.tipo, preco, mlCategoria, mlTipoAnuncio, pesoG);
  const comissaoPct = taxas ? taxas.comissaoPct : canal?.comissao_pct || 0;
  const taxaFixa = taxas ? taxas.taxaFixa : canal?.taxa_fixa || 0;
  const totalPct = (base.imposto || 0) + comissaoPct + (base.custosFixosPct || 0);
  const custoTotal = base.custoProduto + base.frete + base.embalagem;
  const lucro = preco * (1 - totalPct) - taxaFixa - custoTotal;
  const margem = preco > 0 ? lucro / preco : null;
  return { preco, lucro, margem, comissaoPct, taxaFixa, totalPct, custoTotal };
}

// Canal customizado (Site Próprio, TikTok Shop etc.): comissão/taxa fixas, sem faixas.
export function calcCanalCustom(canal, base) {
  return calcCanal({
    ...base,
    comissaoPct: canal.comissao_pct || 0,
    taxaFixa: canal.taxa_fixa || 0,
    min: null,
    max: null,
  });
}

// Reserva de produção por peça (falhas + manutenção + acabamento) — já está
// DENTRO do custo de produção; o app só mostra quanto é, pra no fechamento do
// mês separar esse valor num fundo (lote perdido, peças da máquina, lixa/tinta).
// Não muda preço. null se o produto não tiver detalhamento do Custo de Produção.
export function reservaProducao(produto, materiais) {
  const r = custoProdutoPorPeca(produto, materiais);
  if (!r) return null;
  const falhas = Number(r.falhas) || 0;
  const manutencao = Number(r.manutencao) || 0;
  const acabamento = Number(r.acabamento) || 0;
  return { falhas, manutencao, acabamento, total: falhas + manutencao + acabamento };
}

// Reserva de produção de um item do catálogo (p:/v:/k:) — produto = a dele;
// variação = a do produto × quantidade; kit = soma das peças × qtd. Sem
// detalhamento do Custo de Produção = null.
export function reservaDoItem(item, produtos, materiais) {
  if (!item) return null;
  const umProduto = (pid) => reservaProducao((produtos || []).find((p) => p.id === pid), materiais);
  if (item.id.startsWith("p:")) return umProduto(item.id.slice(2));
  if (item.id.startsWith("v:")) {
    const r = umProduto(item.produtoId);
    return r ? { total: r.total * (Number(item.pecas || item.quantidade) || 1) } : null;
  }
  if (item.id.startsWith("k:")) {
    let total = 0;
    let algum = false;
    for (const c of item.componentes || []) {
      const r = umProduto(c.produtoId);
      if (r) {
        total += r.total * (Number(c.quantidade) || 0);
        algum = true;
      }
    }
    return algum ? { total } : null;
  }
  return null;
}
