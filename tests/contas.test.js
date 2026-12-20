import { estadoAntesDe } from "../src/lib/ads.js";
import { rendimentoDaFarm, nivelRendimento, REGRAS_RENDIMENTO } from "../src/lib/rendimentoFarm.js";
import { contasDoMes, comprometidoProximos, caixaCobre, domingoDe } from "../src/lib/contasMes.js";
import { telasSemUso } from "../src/lib/telasSemUso.js";
import { saldosCaixinhas } from "../src/lib/caixinhas.js";
import { aplicarCrescer, estadoCrescer } from "../src/lib/ads.js";
import { efeitoDaMudanca } from "../src/lib/efeito.js";
import { cascataDoPeriodo, comoEstaALoja, fraseDoResultado, lucroDaLinha, variacaoSegura } from "../src/lib/resumoLoja.js";
import { aliquotaEfetiva, aliquotaDaVenda, rbt12, dasDoMes } from "../src/lib/simples.js";
import { fiscalDoItem, sugerirSku, produtosParecidos, faltasDoCadastro } from "../src/lib/revenda.js";
import { interpretarDanfe, partesDaChave } from "../src/lib/danfe.js";
import { comparaSemana, notasDaSemana, semanaDe } from "../src/lib/sedeNotas.js";
import { estrelasDaEquipe, prontosPraPromocao, promover, proximoNivel, destaqueDaSemana, opinioesDosGerentes } from "../src/lib/sedeEquipe.js";
import { caixasDoDia, destinosDoArquivo, momentoDaAgenda, novidadeRecente, textoDaTV } from "../src/lib/sedeAgenda.js";
// Testes das contas principais do app (24/10/2026, pedido do Gustavo: "é
// sempre bom garantir a funcionalidade das coisas"). Rodam com `npm test`
// antes de cada envio. Casos reais anotados no CLAUDE.md.
import { describe, expect, it } from "vitest";
import { resultadoNoPreco, resolverTaxasNoPreco } from "../src/lib/calc.js";
import { calcularAnuncio, calcularEscada, configEscada, lucroNoPreco, precoPorMarkup, r5090perto, r90perto, r90up } from "../src/lib/escada.js";
import { anuncioNoRiscado } from "../src/lib/rampaAnuncio.js";
import { quebraLucro } from "../src/lib/precoAgora.js";
import { assinaturaAlerta, estaIgnorado } from "../src/lib/alertasIgnorados.js";
import { avaliarAds, degrauAnterior, economiaRealAds, numerosDoPeriodo, textoMudancaPreco, passoDaEscada, periodoAjustado, primeiroDiaFraco, tetoPorFaixas, reguasRoas, sobraDoAds, pegaFimDeMes, classesDeAds, tetoDoMes } from "../src/lib/ads.js";
import { interpretarAds, juntarAds, somarJanelasAds } from "../src/lib/relatorioShopee.js";
import { BACKUP_DIAS, TABELAS_BACKUP, estadoBackup } from "../src/lib/backup.js";
import { revisoesPrecoDireto } from "../src/lib/revisarPreco.js";
import { ateDoEnvioPedidos } from "../src/lib/pedidos.js";
import { custoDosItens, custoMedioRevenda, estoqueDoProduto, lerNfe, limiteMei, situacaoEstoque, vendasPorProduto } from "../src/lib/revenda.js";
import { pessoaDoAviso, salaDoAviso, salasDaLoja, partesDaLoja } from "../src/lib/sede.js";
import { montarCena } from "../src/lib/sedeCena.js";

const semCusto = { custoProduto: 0, frete: 0, embalagem: 0 };
const perto = (v, alvo) => expect(Math.round(v * 100) / 100).toBe(alvo);

describe("taxas dos marketplaces", () => {
  it("TikTok: 1º pedido real de R$ 17,90 recebe R$ 11,04 (10% + SFP 6% + R$ 4)", () => {
    const r = resultadoNoPreco({ tipo: "tiktok" }, semCusto, 17.9);
    perto(r.lucro, 11.04);
  });
  it("Shopee até R$ 79,99: 20% + R$ 4,50", () => {
    perto(resultadoNoPreco({ tipo: "shopee" }, semCusto, 50).lucro, 35.5);
  });
  it("Shopee abaixo de R$ 9: o fixo é no máximo metade do preço", () => {
    const t = resolverTaxasNoPreco("shopee", 8);
    perto(t.taxaFixa, 4);
    perto(resultadoNoPreco({ tipo: "shopee" }, semCusto, 8).lucro, 2.4);
  });
  it("Shopee R$ 80–99,99: 14% + R$ 16 · R$ 100–199,99: 14% + R$ 20", () => {
    perto(resultadoNoPreco({ tipo: "shopee" }, semCusto, 90).lucro, 61.4);
    perto(resultadoNoPreco({ tipo: "shopee" }, semCusto, 100).lucro, 66);
  });
  it("Shein: 18% sem fixo", () => {
    perto(resultadoNoPreco({ tipo: "shein" }, semCusto, 100).lucro, 82);
  });
  it("Mercado Livre: sem taxa fixa, mas cobra o custo dos Envios", () => {
    const t = resolverTaxasNoPreco("ml", 50, undefined, "classico", 300);
    expect(t.taxaFixa).toBeGreaterThan(0);
  });
  it("o custo sai do lucro", () => {
    const r = resultadoNoPreco({ tipo: "shopee" }, { custoProduto: 3, frete: 0, embalagem: 1 }, 50);
    perto(r.lucro, 31.5);
  });
});

describe("recebe − repor = lucro", () => {
  it("recebe = lucro + custo", () => {
    const q = quebraLucro(50, 31.5, 4);
    perto(q.recebe, 35.5);
    perto(q.repor, 4);
  });
});

describe("anúncio (preço original e promo)", () => {
  it("R$ 11,90 com 30% → original R$ 17,00, promo 30%", () => {
    const a = calcularAnuncio(11.9, 0.3);
    perto(a.original, 17);
    expect(a.promo).toBe(30);
    perto(a.clientePaga, 11.9);
  });
  it("riscado fixo: só a promo muda", () => {
    const a = anuncioNoRiscado(12, 17);
    expect(a.promo).toBe(29);
    expect(a.clientePaga).toBeGreaterThanOrEqual(12);
  });
  it("preço acima do riscado nunca troca o riscado sozinho", () => {
    const a = anuncioNoRiscado(18, 17);
    expect(a.acimaDoRiscado).toBe(true);
    perto(a.original, 17);
  });
});

describe("arredondamentos", () => {
  it(",90 mais próximo e pra cima", () => {
    perto(r90perto(10.3), 9.9);
    perto(r90up(10.3), 10.9);
  });
  it("venda direta: ,50 ou ,90 mais próximo", () => {
    perto(r5090perto(7.62), 7.5);
    perto(r5090perto(7.75), 7.9);
    perto(r5090perto(14.6), 14.5);
  });
  it("markup: custo 3 × 2,5 = 7,50; custo 1,50 × 2,5 = 3,90", () => {
    perto(precoPorMarkup(3, 2.5), 7.5);
    perto(precoPorMarkup(1.5, 2.5), 3.9);
  });
});

describe("escada de kits (curva de desconto)", () => {
  const canal = { tipo: "shopee" };
  const cfg = configEscada({ descontoMax: 0.3, margemMin: 0, lucroMinimo: 0 });
  const esc = calcularEscada({
    canal,
    p1: 10.3,
    base1: { custo: 2, peso: 100 },
    kits: [2, 3, 4].map((n) => ({ n, custo: 2 * n, peso: 100 * n })),
    cfg,
  });
  const preco = (n) => esc.linhas.find((l) => l.n === n)?.sugerido;
  it("Shopee, avulso 10,30, 30% → kit 2 17,90 · kit 3 24,90 · kit 4 31,90", () => {
    perto(preco(2), 17.9);
    perto(preco(3), 24.9);
    perto(preco(4), 31.9);
  });
  it("o lucro do kit sempre sobe com a quantidade", () => {
    const lucros = [1, 2, 3, 4].map((n) => esc.linhas.find((l) => l.n === n).lucro);
    for (let i = 1; i < lucros.length; i++) expect(lucros[i]).toBeGreaterThan(lucros[i - 1]);
  });
  it("o preço por peça cai", () => {
    expect(preco(2) / 2).toBeLessThan(10.3);
    expect(preco(3) / 3).toBeLessThan(preco(2) / 2);
  });
  it("lucroNoPreco bate com a conta das taxas", () => {
    perto(lucroNoPreco(canal, 50, 0, 0, cfg), 35.5);
  });
});

describe("Ads", () => {
  it("escada do aumento: < 1,2× mantém · 1,2–2× +20% · ≥ 2× +30%", () => {
    expect(passoDaEscada(0.9)).toBe(0);
    expect(passoDaEscada(1.1)).toBe(0);
    expect(passoDaEscada(1.5)).toBe(0.2);
    expect(passoDaEscada(2.5)).toBe(0.3);
  });
  it("descer por nível: volta pro orçamento anterior, nunca abaixo de R$ 15", () => {
    expect(degrauAnterior({ orcamento_diario: 15, ajustes: [{ orcamento: 18 }] }, 18)).toBe(15);
    expect(degrauAnterior({ orcamento_diario: 25, ajustes: [] }, 25)).toBe(20);
    expect(degrauAnterior({ orcamento_diario: 16, ajustes: [] }, 16)).toBe(15);
  });
  it("três réguas de ROAS (calculadora do Luan: margem 46% → 2,18 · 3,23 · 6,26)", () => {
    const r = reguasRoas(100, 46);
    expect(r.minimo).toBe(2.18);
    expect(r.ideal).toBe(3.23);
    expect(r.excelente).toBe(6.25);
    const k = reguasRoas(100, 28.5, 0.15);
    expect(k.minimo).toBe(3.51);
    expect(k.ideal).toBe(7.41);
    expect(k.excelente).toBe(null);
    expect(reguasRoas(100, 12, 0.15).naoIndicado).toBe(true);
    const alto = reguasRoas(100, 32); // excelente = 1 ÷ 0,02 = 50 → passa do máximo da Shopee (30)
    expect(alto.excelente).toBe(null);
    expect(alto.acimaMax.excelente).toBe(true);
    expect(alto.ideal).toBe(5.89);
    expect(Math.round(sobraDoAds(100, 46, 3.23).margem * 100)).toBe(15);
  });
  it("decisão de 7 dias pelo método do Luan (4 casos + vermelho)", () => {
    const hoje = "2026-11-20";
    const mk = (gastoDia, vendasTot, shopeeTot) => {
      const hist = [];
      for (let d = 1; d <= 19; d++) {
        const ate = `2026-11-${String(d).padStart(2, "0")}`;
        hist.push({ ate, gasto: gastoDia * d, cliques: 30 * d, vendas: Math.round((vendasTot * d) / 19), em: ate });
      }
      const last = hist.pop();
      const p = { id: 1, item_tipo: "produto", item_id: "x", canal_id: "c", inicio: "2026-11-01", tipo: "normal", orcamento_diario: 30, meta_roas: 3.7, ajustes: [], parcial: { ...last, historico: hist } };
      p.parcialShopee = { ...p.parcial, vendas: shopeeTot, historico: hist.map((h) => ({ ...h, vendas: Math.round((shopeeTot * Number(h.ate.slice(8))) / 19) })) };
      return p;
    };
    const av = (g, v, s) => avaliarAds({ preco: 30.68, lucro: 8.75, periodos: [mk(g, v, s)], hoje, margemMin: 0.15 });
    // 30/11/2026: sobe só com retorno ≥ 1,3× (72 vendas = retorno ~1,1× → manter)
    expect(av(29, 72, 77).chave).toBe("manter");
    const a = av(29, 82, 85);
    expect(a.chave).toBe("aumentar");
    expect(a.novoOrcamento).toBe(36);
    expect(a.novaMeta).toBe(4.5);
    expect(av(10, 25, 27).chave).toBe("pouca-procura"); // 3,7 − 10% = 3,3 < mínimo 3,51 → não baixa
    expect(av(29, 54, 55).chave).toBe("abaixo-minimo");
    expect(av(29, 65, 66).caso.chave).toBe("amarelo");
    expect(av(12, 27, 27).caso.chave).toBe("teto");
  });
  it("ignorar alerta: volta só se a situação mudar (números não contam)", () => {
    expect(assinaturaAlerta("Preço mudou · dia 2 de 7")).toBe(assinaturaAlerta("Preço mudou · dia 5 de 7"));
    expect(assinaturaAlerta("Ads no prejuízo — R$ 54,84 gastos")).toBe(assinaturaAlerta("Ads no prejuízo — R$ 60,10 gastos"));
    expect(assinaturaAlerta("Preço mudou · dia 2 de 7")).not.toBe(assinaturaAlerta("Aumentar: orçamento R$ 36,00/dia"));
    expect(estaIgnorado({ a: { sig: assinaturaAlerta("Preço mudou · dia 2 de 7") } }, "a", "Preço mudou · dia 6 de 7")).toBe(true);
  });
  it("fim de mês: dia 25 ao penúltimo dia", () => {
    expect(pegaFimDeMes("2026-11-20", "2026-11-26")).toBe(true);
    expect(pegaFimDeMes("2026-11-10", "2026-11-16")).toBe(false);
    expect(pegaFimDeMes("2026-11-30", "2026-12-06")).toBe(false);
  });
  it("campeão × reserva: curva A, ≥ 1/dia e ≥ 3× a média dos outros", () => {
    const c = classesDeAds([
      { chave: "a", canalId: 1, lucro90: 500, ritmo14: 3 },
      { chave: "b", canalId: 1, lucro90: 100, ritmo14: 0.5 },
      { chave: "c", canalId: 1, lucro90: 50, ritmo14: 0.5 },
    ]);
    expect(c.a.classe).toBe("campeao");
    expect(c.b.classe).toBe("reserva");
  });
  it("teto da loja: R$ 150 fixo até 1 mil; acima, 12% só no pedaço", () => {
    expect(tetoPorFaixas(500)).toBe(150);
    expect(tetoPorFaixas(2000)).toBe(270);
  });
});

describe("backup", () => {
  it("lista todas as tabelas de dado e nenhuma apagada", () => {
    for (const t of ["pedidos_itens", "rampas_preco", "ads_periodos", "lives", "consultor_registros", "preferencias_loja"]) expect(TABELAS_BACKUP).toContain(t);
    for (const t of ["produtos", "kanban_cards", "publicacoes_olist"]) expect(TABELAS_BACKUP).not.toContain(t);
  });
  it(`lembra a cada ${BACKUP_DIAS} dias`, () => {
    expect(estadoBackup(null, "2026-10-24").vencido).toBe(true);
    expect(estadoBackup({ data: "2026-10-20" }, "2026-10-24").vencido).toBe(false);
    expect(estadoBackup({ data: "2026-10-09" }, "2026-10-24").vencido).toBe(true);
  });
});

describe("relatórios do consultor", async () => {
  const { semanaPassada, relatoriosDevidos, produtosParados, relatorioFechamento } = await import("../src/lib/relatorios.js");
  it("semana passada = segunda a domingo completos", () => {
    expect(semanaPassada("2026-10-24")).toBe("2026-10-12"); // sábado → semana de 12 a 18
    expect(semanaPassada("2026-10-26")).toBe("2026-10-19"); // segunda → a semana que acabou ontem
  });
  it("oferece fechamento/Ads do mês que fechou e a reunião da semana até gerar", () => {
    expect(relatoriosDevidos({}, "2026-11-01").map((d) => d.k)).toEqual(["fechamento", "ads", "semana"]);
    expect(relatoriosDevidos({ fechamento: "2026-10", ads: "2026-10", semana: "2026-10-19" }, "2026-11-01")).toEqual([]);
  });
  it("produto parado: tem preço salvo e não vende há 30 dias", () => {
    const pedidos = [{ valido: true, item: { id: "p:a" }, data: "2026-10-20", q: 1, pago: 10 }, { valido: true, item: { id: "p:b" }, data: "2026-08-01", q: 1, pago: 10 }];
    const precos = ["a", "b", "c"].map((id) => ({ item_tipo: "produto", item_id: id, preco: 10 }));
    const lista = produtosParados({ pedidos, produtos: [{ id: "a", nome: "A" }, { id: "b", nome: "B" }, { id: "c", nome: "C" }], precos, hoje: "2026-10-24" });
    expect(lista.map((x) => x.nome).sort()).toEqual(["B", "C"]);
  });
  it("fechamento: lucro líquido = lucro − Ads − contas fixas", () => {
    const pedidos = [{ valido: true, pedido: "1", item: { id: "p:a" }, data: "2026-09-10", q: 1, pago: 100, lucro: 40, recebe: 70, custo: 30 }];
    const lancamentos = [{ recorrencia: "mensal", tipo: "saida", categoria: "aluguel", valor: 15, data_prevista: "2026-01-05" }];
    const r = relatorioFechamento({ pedidos, linhasAds: null, lancamentos, hoje: "2026-10-24", nomeDe: () => "A" }, "2026-09");
    const kpi = (rot) => r.blocos[0].itens.find((i) => i.rotulo === rot).valor.replace(/\s/g, " ");
    expect(kpi("Sobrou pra você")).toBe("R$ 25,00");
  });
});

describe("Vale revisar o preço? (Orgânico)", () => {
  // Caso real 24/10/2026: kit cadastrado só no Orgânico, salvo hoje com a
  // embalagem do Orgânico (R$ 6,00); o custo de marketplace (R$ 15,40, com
  // caixa/etiqueta/frete) fazia aparecer "custo subiu 157%".
  const canal = { id: "org", tipo: "custom", modo_preco: "markup", nome: "Orgânico" };
  const item = { id: "k:1", nome: "Kit Decoração", custoTotal: 15.4 };
  const precos = [{ id: "x", item_tipo: "kit", item_id: "1", canal_id: "org", preco: 15, custo_total: 6, atualizado_em: "2026-10-24T12:00:00Z" }];
  it("usa o custo do canal (embalagem do Orgânico)", () => {
    const itemNoCanal = (it) => ({ ...it, custoTotal: 6 });
    expect(revisoesPrecoDireto({ itens: [item], canais: [canal], precos, hoje: "2026-10-24", itemNoCanal })).toHaveLength(0);
  });
  it("avisa quando o custo do canal sobe 10%", () => {
    const itemNoCanal = (it) => ({ ...it, custoTotal: 6.7 });
    const r = revisoesPrecoDireto({ itens: [item], canais: [canal], precos, hoje: "2026-10-24", itemNoCanal });
    expect(r[0].motivos[0].texto).toBe("custo subiu 12% desde que salvou");
  });
});

describe("Pedidos da Olist: até onde o envio cobre", () => {
  // Caso real 24/10/2026: arquivo enviado hoje, último pedido de 22/10 —
  // o dia 23 não teve venda, mas está coberto.
  it("cobre até a véspera do envio", () => {
    expect(ateDoEnvioPedidos({ periodo_ate: "2026-10-22", criado_em: "2026-10-24T12:00:00Z" })).toBe("2026-10-23");
  });
  it("arquivo de período antigo não cobre a semana de hoje", () => {
    expect(ateDoEnvioPedidos({ periodo_ate: "2026-09-30", criado_em: "2026-10-24T12:00:00Z" })).toBe("2026-09-30");
  });
});

describe("Revenda: nota de compra (XML), custo e estoque", () => {
  // NF-e mínima no formato oficial (2 itens, frete na nota, ST no 1º, DIFAL possível no 2º)
  const xml = `<?xml version="1.0"?><nfeProc><NFe><infNFe Id="NFe35261000000000000100550010000047301000047300" versao="4.00">
<ide><serie>1</serie><nNF>4730</nNF><dhEmi>2026-10-24T10:00:00-03:00</dhEmi></ide>
<emit><CNPJ>00000000000100</CNPJ><xNome>Distribuidora Beleza LTDA</xNome><enderEmit><UF>MG</UF></enderEmit></emit>
<dest><enderDest><UF>SP</UF></enderDest></dest>
<det nItem="1"><prod><cProd>10233</cProd><cEAN>7891234567895</cEAN><xProd>BATOM MATTE NUDE 3,5G</xProd><uCom>UN</uCom><qCom>24.0000</qCom><vUnCom>10.50</vUnCom><vProd>252.00</vProd><cEANTrib>7891234567895</cEANTrib></prod>
<imposto><ICMS><ICMS10><vICMS>30.24</vICMS><pICMS>12.00</pICMS><vICMSST>15.60</vICMSST></ICMS10></ICMS><IPI><IPITrib><vIPI>12.60</vIPI></IPITrib></IPI></imposto></det>
<det nItem="2"><prod><cProd>20410</cProd><cEAN>SEM GTIN</cEAN><xProd>MASCARA CILIOS CX12</xProd><uCom>CX</uCom><qCom>2</qCom><vUnCom>108.00</vUnCom><vProd>216.00</vProd></prod>
<imposto><ICMS><ICMS00><vICMS>25.92</vICMS><pICMS>12.00</pICMS></ICMS00></ICMS></imposto></det>
<total><ICMSTot><vProd>468.00</vProd><vST>15.60</vST><vFrete>12.00</vFrete><vIPI>12.60</vIPI><vDesc>0</vDesc><vNF>508.20</vNF></ICMSTot></total>
<cobr><dup><nDup>001</nDup><dVenc>2026-11-24</dVenc><vDup>254.10</vDup></dup><dup><nDup>002</nDup><dVenc>2026-12-24</dVenc><vDup>254.10</vDup></dup></cobr>
</infNFe></NFe></nfeProc>`;
  it("lê a nota", () => {
    const n = lerNfe(xml);
    expect(n.numero).toBe("4730");
    expect(n.emissao).toBe("2026-10-24");
    expect(n.chave).toHaveLength(44);
    expect(n.emitente.uf).toBe("MG");
    expect(n.itens[0].ean).toBe("7891234567895");
    expect(n.itens[1].ean).toBe(null);
    expect(n.duplicatas).toHaveLength(2);
    expect(lerNfe("<x/>").erro).toBeTruthy();
  });
  it("custo final por unidade: preço + IPI + ST + frete rateado; caixa vira unidades; DIFAL só sem ST", () => {
    const n = lerNfe(xml);
    const [a, b] = custoDosItens(n, { fatores: { 2: 12 }, difal: { ligado: true, aliquotaInterna: 0.18 } });
    // batom: 252 + 12,60 + 15,60 + frete 12 × 252/468 = 6,46 → 286,66 / 24
    expect(a.custoUn).toBeCloseTo(11.944, 2);
    expect(a.difal).toBe(0);
    // máscara: 216 + frete 5,54 + DIFAL (216 × 18% − 25,92 = 12,96) → 234,50 / 24 un
    expect(b.quantidade).toBe(24);
    expect(b.difal).toBeCloseTo(12.96, 2);
    expect(b.custoUn).toBeCloseTo(9.771, 2);
  });
  it("custo médio das 3 últimas notas, ponderado", () => {
    const m = custoMedioRevenda([
      { emissao: "2026-10-01", custo_un: 10, quantidade: 10 },
      { emissao: "2026-10-10", custo_un: 12, quantidade: 10 },
      { emissao: "2026-10-20", custo_un: 11, quantidade: 20 },
      { emissao: "2026-10-24", custo_un: 13, quantidade: 10 },
    ]);
    expect(m.preco).toBe(11.75); // (12×10 + 11×20 + 13×10) ÷ 40
  });
  it("estoque começa na 1ª nota; venda antes não baixa; kit baixa as peças", () => {
    const itens = [{ id: "k:1", componentes: [{ produtoId: "B", quantidade: 2 }] }, { id: "v:9", produtoId: "B", quantidade: 3 }];
    const pedidos = [
      { valido: true, id_item: "p:B", q: 1, data: "2026-10-01" }, // antes da 1ª nota: não conta
      { valido: true, id_item: "k:1", q: 1, data: "2026-10-21" },
      { valido: true, id_item: "v:9", q: 1, data: "2026-10-22" },
      { valido: false, id_item: "p:B", q: 5, data: "2026-10-22" }, // cancelado
    ];
    const vendas = vendasPorProduto(pedidos, itens).get("B");
    const est = estoqueDoProduto({ movimentos: [{ data: "2026-10-20", tipo: "entrada", quantidade: 12 }, { data: "2026-10-23", tipo: "ajuste", quantidade: -1 }], vendas, hoje: "2026-10-24" });
    expect(est.inicio).toBe("2026-10-20");
    expect(est.saldo).toBe(6); // 12 − 2 − 3 − 1
    // 5 un vendidas em 7 dias de base = 0,71/dia → dura ~8,4 dias
    expect(situacaoEstoque(est, { prazo: 5, folga: 3 }, "2026-10-24").tipo).toBe("ok");
    const s = situacaoEstoque(est, { prazo: 7, folga: 3 }, "2026-10-24");
    expect(s.tipo).toBe("repor");
    expect(s.comprar).toBe(21); // 0,714 × (7 + 30) = 26,4 → 27 − 6
  });
  it("limite do MEI: faturamento do ano e quando passa", () => {
    const pedidos = [{ valido: true, data: "2026-10-01", pago: 9000 }, { valido: true, data: "2026-03-01", pago: 60000 }, { valido: false, data: "2026-10-02", pago: 999 }];
    const r = limiteMei({ pedidos, limite: 81000, hoje: "2026-10-24" });
    expect(r.faturado).toBe(69000);
    expect(r.atencao).toBe(true);
  });
});

describe("Revenda: unidades por caixa (palpite)", () => {
  it("pela unidade tributável da nota e pelo nome", async () => {
    const { palpiteFator } = await import("../src/lib/revenda.js");
    expect(palpiteFator({ qtd: 2, unidade: "CX", qtdTrib: 24, unidadeTrib: "UN" })).toBe(12);
    expect(palpiteFator({ qtd: 2, unidade: "CX", descricao: "MASCARA CILIOS CX12" })).toBe(12);
    expect(palpiteFator({ qtd: 3, unidade: "PCT", descricao: "ELASTICO C/ 6 UN" })).toBe(6);
    expect(palpiteFator({ qtd: 24, unidade: "UN", descricao: "BATOM CX12" })).toBe(null);
  });
});

describe("Relatório de Ads com lucro real (26/10/2026)", () => {
  it("usa o lucro dos pedidos, corta vendas do CSV acima dos pedidos pagos e mostra o que sobrou", async () => {
    const { relatorioAds } = await import("../src/lib/relatorios.js");
    const { BRL } = await import("../src/lib/format.js");
    const periodo = (id, gasto, vendas, extra = {}) => ({ item_tipo: "produto", item_id: id, canal_id: "c1", inicio: "2026-10-05", parcial: { ate: "2026-10-20", gasto, vendas }, ...extra });
    const linhasAds = {
      linhas: [
        { tipo: "produto", id: "a", canal: { id: "c1", nome: "Shopee" }, item: { nome: "Chaveiro" }, lucro: 5, periodos: [periodo("a", 76, 4, { motivo_fim: "pausei" })], semanas: [] },
        { tipo: "produto", id: "b", canal: { id: "c1", nome: "Shopee" }, item: { nome: "Natal" }, lucro: 20, periodos: [periodo("b", 50, 5)], semanas: [] },
      ],
    };
    const ped = (id, lucro, data = "2026-10-15") => ({ valido: true, canal_id: "c1", data, q: 1, lucro, an: id });
    const pedidos = [ped("a", 1.8), ped("a", 1.8), ped("b", 14), ped("b", 14), ped("b", 14), ped("b", 14), ped("b", 14), ped("b", 14, "2026-10-21")];
    const r = relatorioAds({ linhasAds, hoje: "2026-10-26", pedidos, anuncioDoPedido: (p) => ({ tipo: "produto", id: p.an }) }, "2026-10");
    const t = r.blocos.find((b) => b.tipo === "tabela").linhas;
    const chaveiro = t.find((l) => l[0].startsWith("Chaveiro"));
    expect(chaveiro[1]).toBe("encerrado");
    expect(chaveiro[3]).toBe("2 (CSV 4)"); // só 2 pedidos pagos até o fim do CSV
    expect(chaveiro[5]).toBe(BRL(3.6)); // 2 × R$ 1,80 dos pedidos, não 4 × R$ 5 do preço de hoje
    expect(chaveiro[10]).toBe("parado ✓");
    const natal = t.find((l) => l[0].startsWith("Natal"));
    expect(natal[1]).toBe("ligado");
    expect(natal[5]).toBe(BRL(70)); // 5 × R$ 14 reais
    expect(natal[6]).toBe(BRL(20));
    expect(natal[10]).toBe("manter");
  });
});

describe("Consultor: queda por Ads pausado e produto novo de época", () => {
  it("não propõe análise quando a queda veio do Ads", async () => {
    const { sugerirConsultorias } = await import("../src/lib/consultor.js");
    const ped = (data) => ({ valido: true, data, q: 1, pago: 10, lucro: 2, id_item: "p:x", item: { id: "p:x", nome: "Chaveiro" } });
    const pedidos = ["2026-10-01", "2026-10-02", "2026-10-03", "2026-10-04", "2026-10-05", "2026-10-06", "2026-10-20"].map(ped);
    const semAds = sugerirConsultorias({ pedidos, linhasAds: { linhas: [] }, hoje: "2026-10-26" });
    expect(semAds.some((c) => c.chave.startsWith("queda|"))).toBe(true);
    const linhasAds = { linhas: [{ tipo: "produto", id: "x", periodos: [{ item_tipo: "produto", item_id: "x", canal_id: "c", inicio: "2026-09-29", fim: "2026-10-08", parcial: { ate: "2026-10-08", gasto: 60, vendas: 5 } }], semanas: [] }] };
    const comAds = sugerirConsultorias({ pedidos, linhasAds, hoje: "2026-10-26" });
    expect(comAds.some((c) => c.chave.startsWith("queda|"))).toBe(false);
  });
});

describe("Repasse dos pedidos = Minha Renda da Shopee (26/10/2026)", () => {
  it("recebe = pago − comissão − taxa fixa; imposto do canal só sai do lucro", async () => {
    const { enriquecer, caixaDosPedidos } = await import("../src/lib/pedidos.js");
    const canais = [{ id: "s", tipo: "shopee", imposto_pct: 0.02, custos_fixos_pct: 0 }, { id: "t", tipo: "tiktok", imposto_pct: 0.02 }];
    const itens = [{ id: "p:ch", custoTotal: 2, peso: 30 }];
    const ped = (pedido, canal_id, unit, desc, situacao) => ({ pedido, canal_id, item_tipo: "produto", item_id: "ch", quantidade: 1, valor_unitario: unit, desconto_pedido: desc, situacao, data: "2026-10-06" });
    const ls = enriquecer([ped("a", "s", 10.59, 0.22, "Entregue"), ped("b", "s", 19.96, 0.4, "Enviado"), ped("c", "t", 17.9, 0, "Entregue")], { itens, canais });
    expect(ls[0].recebe).toBeCloseTo(3.8, 2); // chaveiro real: rendeu R$ 3,79/3,80
    expect(ls[1].recebe).toBeCloseTo(11.15, 2); // kit 2 real: R$ 11,15
    expect(ls[2].recebe).toBeCloseTo(11.04, 2); // TikTok, liquidação real 21/10
    expect(ls[0].imposto).toBeCloseTo(0.2074, 3);
    expect(ls[0].lucro).toBeCloseTo(3.8 - 2 - 0.2074, 2); // lucro continua descontando o imposto
    const c = caixaDosPedidos(ls);
    expect(c.aReceber[0].descricao).toContain("pagos, ainda não entregues");
  });
});

describe("Carteiras do Caixa (26/10/2026)", () => {
  it("separa liberado × a liberar pelo extrato e o saque não muda o total nem o resultado", async () => {
    const { resumoCarteiras, interpretarExtratoShopee, carteiraDe } = await import("../src/lib/carteiras.js");
    const { realDoMes, saldoRealizado } = await import("../src/lib/fluxoCaixa.js");
    const ext = interpretarExtratoShopee([
      ["Relatório"], ["De", "2026-07-26"], ["Para", "2026-10-26"],
      ["Data", "Tipo de transação", "Descrição", "ID do pedido", "Direção do dinheiro", "Valor", "Status", "Balança após as transações", "Valor a Ser Ajustado"],
      ["2026-10-22 14:29:22", "Renda do pedido", "Renda do pedido #X1", "X1", "Entrada", "10.32", "Transação completa", "47.78", "0.00"],
      ["2026-10-09 15:40:21", "Renda do pedido", "Renda do pedido #X0", "X0", "Entrada", "3.79", "Transação completa", "3.79", "0.00"],
    ]);
    expect(ext.ok).toBe(true);
    expect(ext.transacoes).toHaveLength(2);
    const extrato = ext.transacoes.map((t) => ({ ...t, plataforma: "shopee" }));
    const L = [
      { tipo: "entrada", categoria: "venda", valor: 60, data_prevista: "2026-10-20", data_realizada: "2026-10-20", origem_import: "pedidos|shopee|2026-10-19" },
      { tipo: "entrada", categoria: "venda", valor: 14, data_prevista: "2026-10-20", data_realizada: "2026-10-20", origem_import: "pedidos|fisico|2026-10-19" },
      { tipo: "saida", categoria: "transferencia", carteira: "shopee", valor: 20, data_prevista: "2026-10-23", data_realizada: "2026-10-23" },
      { tipo: "entrada", categoria: "transferencia", carteira: "loja", valor: 20, data_prevista: "2026-10-23", data_realizada: "2026-10-23" },
    ];
    expect(carteiraDe(L[0])).toBe("shopee");
    expect(carteiraDe(L[1])).toBe("loja"); // venda física cai direto na Conta da loja
    const r = resumoCarteiras({ lancamentos: L, canais: [{ tipo: "shopee" }], hoje: "2026-10-26", aReceber: [{ plataforma: "shopee", valor: 8 }], extrato });
    const sh = r.carteiras.find((c) => c.id === "shopee");
    expect(sh.saldo).toBe(40);
    expect(sh.liberado).toBe(27.78); // 47,78 do extrato − saque de 20 registrado depois dele
    expect(sh.aLiberar).toBe(12.22); // entregue no app e ainda não liberado
    expect(r.carteiras.find((c) => c.id === "loja").saldo).toBe(34);
    expect(r.total).toBe(74);
    expect(r.aCaminho).toBe(8);
    expect(saldoRealizado(L, "2026-10-26")).toBe(74);
    expect(realDoMes(L, "2026-10").resultado).toBe(74); // o saque não é venda nem gasto
  });
});

describe("Sede nova em perspectiva (27/10/2026)", () => {
  it("cada aviso vai pra sala e pra pessoa certa", () => {
    const av = (id, aba, sub) => ({ id, ir: { aba, pedido: sub ? { sub } : undefined } });
    expect(salaDoAviso(av("farm-manut|1", "farm"))).toBe("operacao");
    expect(pessoaDoAviso(av("farm-manut|1", "farm"))).toBe("ivo");
    expect(salaDoAviso(av("analise|importar", "importar"))).toBe("recepcao");
    expect(pessoaDoAviso(av("analise|importar", "importar"))).toBe("ze");
    expect(pessoaDoAviso(av("caixa|atrasados", "caixa"))).toBe("bia");
  });
  it("só a Live fica fechada sem live; impressoras e revenda acendem dentro da Operação", () => {
    expect(salasDaLoja({ canais: [{ tipo: "shopee" }], lives: [] }).live).toBeTruthy();
    expect(salasDaLoja({ canais: [{ tipo: "shopee" }], lives: [{ id: 1 }] }).live).toBeUndefined();
    expect(partesDaLoja({ impressoras: [{ ativa: true }, { ativa: true }] })).toEqual({ impressoras: 2, revenda: false });
    expect(partesDaLoja({ produtos: [{ origem: "revenda" }] }).revenda).toBe(true);
  });
  it("a cena tem lugar pra todo mundo, sem móvel em cima de quem senta", () => {
    const c = montarCena({ impressoras: 2, revenda: true });
    for (const id of ["ceo1", "ceo2", "consultor", "bia", "lia", "kai", "celia", "rafa", "nina", "leo", "teo", "ivo", "duda", "rui", "ze"]) {
      const l = c.lugares[id];
      expect(l, id).toBeTruthy();
      expect(c.livre(l.x, l.y), id).toBe(true);
    }
    // corredor ↔ Comercial só pela porta; corredor ↔ Diretoria só pela porta da mureta
    expect(c.passa(20, 16, 20, 17)).toBe(true);
    expect(c.passa(5, 16, 5, 17)).toBe(false);
    expect(c.passa(3, 12, 3, 11)).toBe(false);
    expect(c.passa(7, 12, 7, 11)).toBe(true);
    expect(c.placas).toHaveLength(8);
  });
});

describe("Sede — agenda viva (etapa B)", () => {
  const ag = (data, hm) => {
    const [h, m] = hm.split(":").map(Number);
    return { data, h, m, dow: new Date(`${data}T12:00:00Z`).getUTCDay(), minutos: h * 60 + m };
  };
  it("momentos do dia pelo relógio de São Paulo", () => {
    expect(momentoDaAgenda(ag("2026-10-28", "09:05")).k).toBe("bomdia");
    expect(momentoDaAgenda(ag("2026-10-26", "10:10")).k).toBe("semana"); // segunda
    expect(momentoDaAgenda(ag("2026-12-01", "10:10")).k).toBe("fechamento"); // dia 1 (terça)
    expect(momentoDaAgenda(ag("2026-10-28", "12:40")).turno).toBe("b");
    expect(momentoDaAgenda(ag("2026-10-28", "14:05"))).toBeNull();
    expect(momentoDaAgenda(ag("2026-10-28", "14:05"), { novidade: { data: "2026-10-27" } }).k).toBe("treinamento");
    expect(momentoDaAgenda(ag("2026-10-28", "16:10")).k).toBe("coleta");
    expect(momentoDaAgenda(ag("2026-10-31", "17:30")).k).toBe("festa"); // sábado, último dia
    expect(momentoDaAgenda(ag("2026-10-31", "09:05"))).toBeNull();
  });
  it("pallet, arquivos e TV", () => {
    expect(caixasDoDia(11)).toBe(3);
    expect(caixasDoDia(100)).toBe(8);
    expect(destinosDoArquivo("pedidos:olist")).toEqual(["celia", "bia", "duda"]);
    expect(destinosDoArquivo("shopee:ads")).toEqual(["leo"]);
    expect(textoDaTV({ momento: null, agora: ag("2026-10-28", "08:00") }).ata).toBe(false);
    expect(textoDaTV({ momento: null, agora: ag("2026-10-28", "11:00") }).titulo).toBe("Reunião de hoje às 9h ✓");
    const tv = textoDaTV({ momento: { k: "bomdia" }, agora: ag("2026-10-28", "09:05"), bom: { ontem: "2026-10-27", pedidos: null, faltando: [] }, top3: ["A"] });
    expect(tv.linhas[0]).toContain("aguardando arquivo");
    expect(novidadeRecente([{ data: "2026-10-10" }], "2026-10-28")).toBeNull();
  });
});

describe("Sede — equipe (etapa C)", () => {
  const reg = (chave, de, hist, res = []) => ({ tipo: "consultoria", chave, dados: { de, titulo: chave, historico: hist, resultados: res } });
  const regs = [
    reg("ideia|kit|a", "ze", [{ status: "quero", data: "2026-10-20" }], [{ status: "resolveu", em: "2026-10-24" }]),
    reg("ideia|kit|b", "ze", [{ status: "quero", data: "2026-10-21" }], [{ status: "resolveu", em: "2026-10-23" }]),
    reg("ideia|capa|c", "ze", [{ status: "agora-nao", data: "2026-10-21" }]),
    reg("proposta|x", "nina", [{ status: "quero", data: "2026-10-22" }], [{ status: "continuou", em: "2026-10-27" }]),
    reg("queda|y", null, [{ status: "quero", data: "2026-10-22" }]),
    reg("relatorio|semana", null, [{ status: "quero", data: "2026-10-22" }]),
  ];
  it("estrelas: +1 aprovada, +3 deu certo, 0 tentada; relatório não conta", () => {
    const e = estrelasDaEquipe(regs);
    expect(e.ze.estrelas).toBe(8);
    expect(e.ze.deram).toBe(2);
    expect(e.ze.ideias).toBe(3);
    expect(e.nina.estrelas).toBe(1);
    expect(e.nina.tentadas).toBe(1);
    expect(e.consultor.estrelas).toBe(1);
  });
  it("Zé: Estagiário → Analista com 5★ + 2 que deram certo; promoção aprovada sobe o nível", () => {
    const e = estrelasDaEquipe(regs);
    expect(proximoNivel("ze", e, {}).pronto).toBe(true);
    expect(prontosPraPromocao(["ze", "nina"], e, {}, "2026-10-28").map((x) => x.para)).toEqual(["Analista"]);
    const eq = promover({}, "ze", 1, "2026-10-28");
    expect(proximoNivel("ze", e, eq).nome).toBe("Analista sênior");
    expect(proximoNivel("consultor", e, eq)).toBeNull();
  });
  it("destaque da semana e opinião dos gerentes", () => {
    const e = estrelasDaEquipe(regs);
    expect(destaqueDaSemana(e, "2026-10-28").id).toBe("ze"); // semana 19–25/10
    const op = opinioesDosGerentes({ financeiro: [{ grupo: "resolver", titulo: "2 contas atrasadas" }], comercial: [], operacao: [] });
    expect(op[0].texto).toContain("Antes de tudo");
    expect(op[1].texto).toContain("✓");
  });
});

describe("Sede — nota por setor (etapa D)", () => {
  it("Financeiro sem falso 100%: contas em dia mas 90% do bolso", () => {
    const lanc = [
      { tipo: "saida", valor: 90, data_prevista: "2026-10-10", data_realizada: "2026-10-10", pago_com: "bolso", categoria: "filamento" },
      { tipo: "saida", valor: 10, data_prevista: "2026-10-12", data_realizada: "2026-10-12", pago_com: "loja", categoria: "embalagem" },
    ];
    const n = notasDaSemana({ hoje: "2026-10-28", lancamentos: lanc, saldoCaixa: 500, bom: { faltando: [] }, porSala: {}, pedidos: [], linhasAds: [], cheias: {}, estoqueRepor: null });
    const f = n.setores.financeiro;
    expect(f.partes.find((p) => p.k === "contas").nota).toBe(10);
    expect(f.partes.find((p) => p.k === "sePaga").nota).toBe(1);
    expect(f.nota).toBeLessThan(8);
    expect(n.setores.operacao.partes.find((p) => p.k === "estoque").nota).toBeNull();
    expect(n.semana).toBe("2026-10-26");
  });
  it("semana e seta", () => {
    expect(semanaDe("2026-11-01")).toBe("2026-10-26");
    expect(comparaSemana([{ setor: "comercial", semana: "2026-10-19", nota: 6 }], "comercial", "2026-10-26", 7).seta).toBe("↑");
  });
});

describe("Nota de compra pelo PDF (DANFE)", () => {
  const I = (t, x, y, h = 6) => ({ t, x, y, w: t.length * 3, h });
  const pag = {
    itens: [
      I("RECEBEMOS DE LOJA X LTDA OS PRODUTOS CONSTANTES DA NOTA", 30, 30), I("DANFE", 250, 70), I("3524 1012 3456 7800 0190 5500 1000 0012 3410 0000 1234", 400, 80),
      I("DATA DA EMISSAO", 300, 130), I("15/10/2024", 300, 140),
      I("CALCULO DO IMPOSTO", 30, 210), I("VALOR TOTAL DOS PRODUTOS", 30, 220), I("90,00", 30, 230), I("VALOR TOTAL DA NOTA", 200, 220), I("90,00", 200, 230),
      I("DADOS DOS PRODUTOS / SERVICOS", 30, 300), I("CODIGO", 30, 310), I("DESCRICAO", 80, 310), I("QUANT", 350, 310), I("VALOR", 385, 310), I("UNIT", 385, 317), I("VALOR", 420, 310), I("TOTAL", 420, 317),
      I("7891234567895", 30, 330), I("COPO 500ML", 80, 330), I("6,0000", 350, 330), I("15,0000", 385, 330), I("90,00", 420, 330),
      I("2561", 30, 345), I("CANETA RR2200", 80, 345), I("12", 350, 345), I("10,50", 385, 345), I("126,00", 420, 345),
      I("*N. CONTROLE FCI: 67E62219", 58, 352), I("Cód. Barras: 7900083000665", 58, 359),
    ],
  };
  it("chave dá CNPJ, UF, número e série; tabela dá os itens", () => {
    expect(partesDaChave("35241012345678000190550010000012341000001234")).toMatchObject({ uf: "SP", cnpj: "12345678000190", numero: "1234", serie: "1" });
    const n = interpretarDanfe([pag]);
    expect(n.emitente).toMatchObject({ cnpj: "12345678000190", nome: "LOJA X LTDA", uf: "SP" });
    expect(n.emissao).toBe("2024-10-15");
    expect(n.itens[0]).toMatchObject({ ean: "7891234567895", qtd: 6, vUn: 15, vProd: 90, descricao: "COPO 500ML" });
    expect(n.totais.vNF).toBe(90);
    // nota real (28/10/2026): EAN na linha "Cód. Barras" embaixo do item, FCI fora da descrição
    expect(n.itens[1]).toMatchObject({ codigo: "2561", ean: "7900083000665", descricao: "CANETA RR2200", qtd: 12, vProd: 126 });
  });
  it("PDF sem texto ou que não é DANFE", () => {
    expect(interpretarDanfe([{ itens: [] }]).erro).toContain("imagem");
    expect(interpretarDanfe([{ itens: [I("Boleto", 1, 1)] }]).erro).toContain("não parece");
  });
});

describe("Nota de compra — fiscal, SKU e produto parecido (v69)", () => {
  it("nota real Union Medic: CFOP 5405 = ST, NCM 3304 = monofásico, origem pela CST", () => {
    const f = fiscalDoItem({ ncm: "33042010", cfop: "5405", cst: "260" });
    expect(f).toMatchObject({ st: true, monofasico: true, origem: "2" });
    expect(fiscalDoItem({ ncm: "39269090", cfop: "5102", cst: "000" })).toMatchObject({ st: false, monofasico: false });
  });
  it("SKU pela referência do fabricante, sem repetir", () => {
    expect(sugerirSku({ descricao: "CANETA DELINEADORA RR2200 MELU" }).sku).toBe("RR2200");
    expect(sugerirSku({ descricao: "SOMBRA DE SOBRANCELHA HBF572 RUBYROSE" }, new Set(["HBF572"])).sku).toBe("HBF572-2");
    expect(sugerirSku({ descricao: "COPO TERMICO INOX", codigo: "2561" }).sku).toBe("COPO-TERMICO-2561");
  });
  it("produto parecido: EAN, referência e SKU vendido na Olist", () => {
    const prods = [{ id: "a", nome: "Delineador Ruby", sku: "RR2200", ean: "" }, { id: "b", nome: "Outro", sku: "X", ean: "7900083000665" }];
    const r = produtosParecidos({ descricao: "CANETA DELINEADORA RR2200 MELU", ean: "7900083000665" }, prods, { skusVendidos: ["RR2200-PRETO"] });
    expect(r.candidatos.map((c) => c.produto.id)).toEqual(["b", "a"]);
    expect(r.skuVendido).toBe("RR2200-PRETO");
  });
  it("cadastro incompleto", () => {
    expect(faltasDoCadastro({ sku: "", peso_g: null, ncm: "" }, { temPreco: false })).toEqual(["SKU", "peso", "preço", "NCM"]);
  });
});

describe("Simples Nacional (estimativa)", () => {
  it("alíquota efetiva pela faixa: Anexo I com RBT12 de R$ 300 mil", () => {
    // (300.000 × 7,3% − 5.940) ÷ 300.000 = 5,32%
    expect(aliquotaEfetiva("I", 300000)).toBeCloseTo(0.0532, 4);
    expect(aliquotaEfetiva("II", 0)).toBe(0.045);
  });
  it("ST tira o ICMS e monofásico tira PIS/COFINS da alíquota da venda", () => {
    const cheia = aliquotaDaVenda({ anexo: "I", rbt: 100000 });
    expect(cheia).toBeCloseTo(0.04, 6);
    expect(aliquotaDaVenda({ anexo: "I", rbt: 100000, st: true })).toBeCloseTo(0.04 * 0.66, 6);
    expect(aliquotaDaVenda({ anexo: "I", rbt: 100000, st: true, monofasico: true })).toBeCloseTo(0.04 * (1 - 0.34 - 0.0276 - 0.1274), 6);
  });
  it("RBT12 proporcional no início e DAS do mês separado por tipo", () => {
    const ped = (data, pago, item) => ({ valido: true, data, pago, item });
    const pedidos = [ped("2026-08-10", 1000, { id: "p:a" }), ped("2026-09-10", 2000, { id: "p:b" }), ped("2026-10-05", 500, { id: "p:a" }), ped("2026-10-06", 500, { id: "p:b" })];
    expect(rbt12({ pedidos, mes: "2026-10" })).toMatchObject({ valor: 18000, meses: 2, origem: "proporcional" });
    const d = dasDoMes({ pedidos, mes: "2026-10", cfgLoja: { impostos: { regime: "simples" } }, produtos: [{ id: "a", origem: "revenda", imposto_st: true, monofasico: true }, { id: "b", origem: "fabricado" }] });
    expect(d.faturamento).toBe(1000);
    expect(d.linhas.find((l) => l.tipo === "st-mono").imposto).toBeCloseTo(500 * 0.04 * (1 - 0.34 - 0.0276 - 0.1274), 2);
    expect(d.linhas.find((l) => l.anexo === "II").imposto).toBeCloseTo(500 * 0.045, 2);
  });
});

describe("Do faturamento ao lucro (cascata)", () => {
  it("fecha linha por linha até o lucro líquido", () => {
    const canal = { id: "s", nome: "Shopee" };
    const pedidos = [{ valido: true, data: "2026-10-10", pedido: "1", pago: 90, bruto: 100, recebe: 70, imposto: 0, custo: 30, lucro: 40, canal }];
    const lancamentos = [{ tipo: "saida", recorrencia: "mensal", categoria: "taxas", descricao: "DAS MEI", valor: 80, data_prevista: "2026-01-20" }];
    const c = cascataDoPeriodo({ pedidos, linhasAds: { linhas: [] }, lancamentos, de: "2026-10-01", ate: "2026-10-31" }).total;
    expect(c).toMatchObject({ bruto: 100, descontos: 10, pago: 90, taxas: 20, custo: 30, lucroBruto: 40, ads: 0, depoisAds: 40, fixas: 80, liquido: -40 });
  });
});

describe("estoque: sai no Enviado (28/10/2026)", () => {
  it("pago e não enviado fica a enviar; enviado tira do físico", async () => {
    const { vendasPorProduto, estoqueDoProduto } = await import("../src/lib/revenda.js");
    const { ehSaiu } = await import("../src/lib/pedidos.js");
    expect(ehSaiu("Enviado")).toBe(true);
    expect(ehSaiu("Entregue")).toBe(true);
    expect(ehSaiu("Pronto para envio")).toBe(false);
    expect(ehSaiu("Cancelado")).toBe(false);
    const pedidos = [
      { valido: true, id_item: "p:a", q: 2, data: "2026-10-20", pedido: "1", saiu: true },
      { valido: true, id_item: "p:a", q: 3, data: "2026-10-21", pedido: "2", saiu: false },
    ];
    const v = vendasPorProduto(pedidos, [], null).get("a");
    const e = estoqueDoProduto({ movimentos: [{ tipo: "entrada", quantidade: 10, data: "2026-10-01" }, { tipo: "producao", quantidade: 4, data: "2026-10-02" }], vendas: v, hoje: "2026-10-22" });
    expect(e.saldo).toBe(12);
    expect(e.reservado).toBe(3);
    expect(e.disponivel).toBe(9);
  });
});

describe("comissão da loja pra afiliados (29/10/2026)", () => {
  it("sugerida = metade do lucro dos mais vendidos; teto = lucro mínimo", async () => {
    const { comComissao, sugestaoComissaoLoja, maisVendidos, simularComissaoLoja } = await import("../src/lib/comissaoLoja.js");
    const L = (chave, base, lucro, lucroMin, vendas) => ({ chave, item: { nome: chave }, base, lucro, lucroMin, vendas, preco: base });
    const linhas = [L("a", 30, 9, 2, 50), L("b", 10, 2.4, 2, 40), L("c", 40, 12, 2, 1)];
    expect([...maisVendidos(linhas)].sort()).toEqual(["a", "b"]); // 80% das vendas
    expect(comComissao(linhas[0], 0.1)).toMatchObject({ comissao: 3, lucroCom: 6, situacao: "ok" });
    const s = sugestaoComissaoLoja(linhas);
    // b: 2,40 − 10×p ≥ 1,20 → p ≤ 12%; a: 9 − 30p ≥ 4,5 → p ≤ 15% → 12%, mas o teto (4%) manda
    expect(s.sugerida).toBe(4);
    // teto: b: 2,40 − 10p ≥ 2 → p ≤ 4% ... a: 9 − 30p ≥ 2 → 23% → 4%
    expect(s.teto).toBe(4);
    const sim = simularComissaoLoja(linhas, 0.11);
    expect(sim.abaixo).toBe(1); // b fica com 1,30 < 2
  });
});

describe("Ads — dia 3 só com o dia fechado e 1º dia fraco fora (29/10/2026)", () => {
  // Árvore de Natal: período começou 27/10, R$ 10/dia; 27/10 gastou R$ 1 (quase não divulgou).
  const per = (parcial) => ({ id: "a", item_tipo: "produto", item_id: "x", canal_id: "c", inicio: "2026-10-27", orcamento_diario: 10, meta_roas: 3, ajustes: [], parcial });
  const parcial = { ate: "2026-10-29", gasto: 21, cliques: 60, vendas: 0, historico: [{ ate: "2026-10-27", gasto: 1, cliques: 2, vendas: 0 }, { ate: "2026-10-28", gasto: 11, cliques: 30, vendas: 0 }] };
  it("1º dia com menos de 30% do orçamento não conta", () => {
    expect(primeiroDiaFraco(per(parcial), 10)).toBe(true);
    expect(primeiroDiaFraco(per({ ...parcial, historico: [{ ate: "2026-10-27", gasto: 6 }] }), 10)).toBe(false);
  });
  it("no 3º dia (aberto) só pede pra conferir à noite; sem pausar por cliques", () => {
    // 1º dia fraco → conta de 28/10: 28, 29, 30 → em 30/10 o 3º dia ainda está aberto
    const av = avaliarAds({ preco: 30, lucro: 10, periodos: [per(parcial)], hoje: "2026-10-30" });
    expect(av.chave).toBe("dia3-noite");
    const av2 = avaliarAds({ preco: 30, lucro: 10, periodos: [per(parcial)], hoje: "2026-10-29" });
    expect(["pausar-revisar", "sem-venda-dia3"]).not.toContain(av2.chave);
  });
});

describe("afiliados: comissão própria, teste de 15 dias e avisos (29/10/2026)", () => {
  it("própria substitui a da loja, teste só sugere subir com resposta 'ninguém' e dentro do seguro", async () => {
    const { simularComissaoLoja, estadoTeste, maxSeguroDoItem, avisosComissaoLoja } = await import("../src/lib/comissaoLoja.js");
    const L = (chave, base, lucro, propria = null) => ({ chave, tipo: "produto", id: chave, item: { nome: chave }, base, preco: base, lucro, lucroMin: 2, vendas: 1, propria });
    const a = L("a", 30, 9);
    const b = L("b", 10, 2.4, 0.02); // própria 2%: 2,40 − 0,20 = 2,20
    const sim = simularComissaoLoja([a, b], 0.1);
    expect(sim.linhas.find((l) => l.chave === "b").comissao).toBe(0.2); // não soma os 10% da loja
    expect(maxSeguroDoItem(a)).toBe(15);
    expect(estadoTeste({ pct: 0.04, inicio: "2026-10-01" }, "2026-10-10", 15).estado).toBe("andamento");
    expect(estadoTeste({ pct: 0.04, inicio: "2026-10-01" }, "2026-10-16", 15).estado).toBe("avaliar");
    expect(estadoTeste({ pct: 0.04, inicio: "2026-10-01", resposta: "nao" }, "2026-10-16", 15)).toMatchObject({ estado: "subir", proximo: 5 });
    expect(estadoTeste({ pct: 0.15, inicio: "2026-10-01", resposta: "nao" }, "2026-10-16", 15).estado).toBe("maximo");
    // aviso: com 20% da loja, "a" (9 − 6 = 3 < 4,5) leva mais da metade → Atenção; nada de preço
    const av = avisosComissaoLoja({ linhas: [a], canal: { id: "c", nome: "Shopee" }, comissao: 0.2, hoje: "2026-10-29" });
    expect(av.map((x) => x.grupo)).toEqual(["rotina"]);
    expect(av[0].texto).not.toMatch(/preço/);
  });
});

describe("taxa de falha começa do zero (29/10/2026)", () => {
  it("sem registro 0%; depois falhas ÷ impressões", async () => {
    const { calcTaxaFalhaAtual } = await import("../src/lib/registroImpressao.js");
    expect(calcTaxaFalhaAtual([]).taxa).toBe(0);
    expect(calcTaxaFalhaAtual([{ status: "ok" }, { status: "ok" }, { status: "falha" }, { status: "ok" }]).taxa).toBe(0.25);
  });
});

// UpSeller (29/10/2026, arquivo real da Trebub): pedido com 2 itens (desconto só na 1ª linha,
// rateado), não pago, cancelado e "Enviado" recente × antigo.
import { interpretarPedidosUpseller, ehValido as ehValidoUp, valorPago as valorPagoUp } from "../src/lib/pedidos.js";
describe("pedidos da UpSeller", () => {
  const cab = ["Nº de Pedido da Plataforma", "Nº de Pedido", "Plataformas", "Estado do Pedido", "Hora do Pedido", "Hora do Pagamento", "Hora de Envio", "Pós-venda/Cancelado/Devolvido", "Razão do Cancelamento", "Valor Total de Produtos", "Descontos e Cupons", "SKU", "Preço de Produto", "Qtd. do Produto", "SKU (Armazém)"];
  const linhas = [
    cab,
    ["2607314BME78Y7", "UP1", "Shopee", "Enviado", "2026-07-30 19:32:16", "2026-07-30 19:33:15", "2026-07-31 18:47:22", "", "", "19.78", "-2.0", "MAS-PT", "6.89", "1.0", "MAS-PT"],
    ["2607314BME78Y7", "UP1", "Shopee", "Enviado", "2026-07-30 19:32:16", "2026-07-30 19:33:15", "2026-07-31 18:47:22", "", "", "", "", "ROLINHO-90-3PÇ", "12.89", "1.0", "ROLINHO-90-3PC"],
    ["26073148NPGP83", "UP2", "Shopee", "Outras", "2026-07-30 18:39:17", "", "", "Cancelado", "Unpaid Order", "6.89", "0.0", "FEM-PT", "6.89", "1.0", "FEM-PT"],
    ["585278270110598387", "UP3", "TikTok Shop", "Outras", "2026-07-29 10:00:00", "2026-07-29 10:01:00", "", "Cancelado", "Others", "14.72", "", "FEM-PT", "14.72", "1.0", "FEM-PT"],
    ["GSH18D30F002Q4P", "UP4", "Shein", "Enviado", "2026-10-27 10:00:00", "2026-10-27 10:01:00", "2026-10-28 09:00:00", "", "", "21.79", "", "CART-PT", "21.79", "2.0", "CART-PT"],
  ];
  const { itens, periodo } = interpretarPedidosUpseller(linhas, "2026-10-29");
  it("lê plataforma, situação e o desconto rateado", () => {
    expect(itens.length).toBe(5);
    expect(periodo).toEqual({ de: "2026-07-29", ate: "2026-10-27" });
    const [a, b, c, d, e] = itens;
    expect([a.plataformaArquivo, d.plataformaArquivo, e.plataformaArquivo]).toEqual(["shopee", "tiktok", "shein"]);
    expect(a.situacao).toBe("Entregue");
    expect(b.sku).toBe("ROLINHO-90-3PC");
    expect(b.skuPlataforma).toBe("ROLINHO-90-3PÇ");
    expect(a.desconto_pedido + b.desconto_pedido).toBeCloseTo(2, 2);
    expect(valorPagoUp(a) + valorPagoUp(b)).toBeCloseTo(17.78, 2);
    expect(c.situacao).toBe("Não pago");
    expect(d.situacao).toBe("Cancelado");
    expect(e.situacao).toBe("Enviado");
    expect(itens.filter(ehValidoUp).length).toBe(3);
  });
  it("recusa arquivo que não é da UpSeller", () => {
    expect(() => interpretarPedidosUpseller([["ID", "Data"]], "2026-10-29")).toThrow(/UpSeller/);
  });
});

describe("afiliados por anúncio (30/10/2026)", () => {
  // L = linha por item (linhasDaLoja). Produto P com 1 un. (R$ 10, lucro 3) e Kit 2 (R$ 18, lucro 5).
  const L = (tipo, id, preco, lucro, vendas, extra = {}) => ({ chave: `${tipo}|${id}|c`, tipo, id, item: { id: `${tipo === "variacao" ? "v" : tipo === "kit" ? "k" : "p"}:${id}`, nome: id, custoTotal: 5, ...extra.item }, canal: { id: "c" }, preco, base: preco, lucro, lucroMin: 1, vendas, propria: null, propriaRow: extra.row || null });
  it("agrupa variações no anúncio do pai e usa as 2 mais apertadas sem vendas", async () => {
    const { anunciosDaLoja, maxSeguroDoItem, maxDoAnuncio } = await import("../src/lib/comissaoLoja.js");
    const un = L("produto", "P", 10, 3, 2);
    const k2 = L("variacao", "K2", 18, 5, 1, { item: { produtoId: "P" } });
    const k5 = L("variacao", "K5", 40, 14, 0, { item: { produtoId: "P" } });
    const fora = L("variacao", "K9", 70, 20, 0, { item: { produtoId: "P", fora: true } });
    const [a] = anunciosDaLoja({ linhas: [un, k2, k5, fora], itens: [{ id: "p:P", nome: "Produto P" }], canalId: "c", anunciado: (it) => !it.fora });
    expect(a.chave).toBe("produto|P|c");
    expect(a.variacoes.map((v) => v.id)).toEqual(["P", "K2", "K5"]); // K9 não anunciada
    // máx. de cada: 1 un. 15% (3 − 10p ≥ 1,5), kit 2 13% (5 − 18p ≥ 2,5), kit 5 17% → média das 2 menores = 14
    expect([maxSeguroDoItem(un), maxSeguroDoItem(k2)]).toEqual([15, 13]);
    expect(maxDoAnuncio(a.variacoes).regra).toBe("apertadas");
    expect(maxSeguroDoItem(a)).toBe(14);
  });
  it("com 10+ vendas usa o mix e a trava nunca deixa variação abaixo do mínimo", async () => {
    const { maxDoAnuncio, comComissao } = await import("../src/lib/comissaoLoja.js");
    const un = L("produto", "P", 10, 3, 9); // máx 15, trava 20
    const k2 = L("variacao", "K2", 18, 2, 1, { item: { produtoId: "P" } }); // máx 5, trava 5
    const m = maxDoAnuncio([un, k2]);
    expect(m.regra).toBe("vendas");
    expect(m.max).toBe(5); // média pelo mix 14 → a trava do kit 2 (5%) segura
    const a = { variacoes: [un, k2], _max: m.max, _porVendas: true };
    expect(comComissao(a, 0.06).situacao).toBe("abaixo");
    expect(comComissao(a, 0.05).situacao).toBe("ok");
  });
  it("% antigo numa variação aparece pra passar pro anúncio", async () => {
    const { anunciosDaLoja } = await import("../src/lib/comissaoLoja.js");
    const row = { id: "r1", comissao: 0.08 };
    const [a] = anunciosDaLoja({ linhas: [L("produto", "P", 10, 3, 0), L("variacao", "K2", 18, 5, 0, { item: { produtoId: "P" }, row })], itens: [], canalId: "c" });
    expect(a.propria).toBe(null);
    expect(a.antigas.map((x) => x.pct)).toEqual([0.08]);
  });
});

describe("afiliado desligado no anúncio (30/10/2026)", () => {
  it("desligado não paga comissão, sai da sugestão e dos avisos", async () => {
    const { anunciosDaLoja, simularComissaoLoja, sugestaoComissaoLoja, avisosComissaoLoja } = await import("../src/lib/comissaoLoja.js");
    const L = (id, preco, lucro, vendas) => ({ chave: `produto|${id}|c`, tipo: "produto", id, item: { id: `p:${id}`, nome: id, custoTotal: 5 }, canal: { id: "c" }, preco, base: preco, lucro, lucroMin: 1, vendas, propria: null, propriaRow: null });
    const config = [{ id: "r", canal_id: "c", item_tipo: "produto", item_id: "B", ativo: false, comissao: null }];
    const ans = anunciosDaLoja({ linhas: [L("A", 30, 9, 10), L("B", 10, 1.2, 20)], itens: [], canalId: "c", config });
    const b = ans.find((a) => a.id === "B");
    expect(b.desligado).toBe(true);
    const sim = simularComissaoLoja(ans, 0.1);
    expect(sim.desligado).toBe(1);
    expect(sim.linhas.find((l) => l.id === "B")).toMatchObject({ situacao: "desligado", comissao: 0 });
    expect(sugestaoComissaoLoja(ans).sugerida).toBe(15); // só o A decide (B tinha lucro apertado)
    const av = avisosComissaoLoja({ linhas: ans, canal: { id: "c", nome: "Shopee" }, comissao: 0.1, hoje: "2026-10-30" });
    expect(av.some((x) => /B/.test(x.texto))).toBe(false);
  });
});

import { calcProducao as calcProd, entradaDoDetalhe as entradaDet, derivarDetalhe as derivarDet, mesasDoDetalhe as mesasDet, gramasPorMetro as gpm } from "../src/lib/calc.js";

describe("Dados do fatiador: uma mesa, AMS e várias mesas", () => {
  const mats = [
    { nome: "PLA preto", tipo: "filamento", preco: 100 },
    { nome: "Silk dourado", tipo: "filamento", preco: 200 },
  ];
  const base = { diametro: 1.75, densidade: 1.24, falhasPct: 0, manutencaoPct: 0, acabamentoPct: 0, kwh: 1, consumo: 100, modelagem: 0 };
  const maquina = { tarifa: 1, potencia: 100, custoHoraMaquina: 0.6 };

  it("várias mesas com 1 mesa = a conta de uma mesa (nada muda pra quem converter)", () => {
    const uma = calcProd(entradaDet({ ...base, comprimento: 40, tempo: 240, materialNome: "PLA preto" }, { precoKg: 100, pecasPorPlaca: 4, maquina, materiais: mats }));
    const var1 = calcProd(entradaDet({ ...base, impressao: "varias", mesas: [{ nome: "A", materialNome: "PLA preto", comprimento: 40, tempo: 240, rende: 4, leva: 1 }] }, { precoKg: 100, pecasPorPlaca: 4, maquina, materiais: mats }));
    expect(var1.total).toBeCloseTo(uma.total, 6);
    expect(var1.peso).toBeCloseTo(uma.peso, 6);
    expect(uma.tempoUn).toBe(60);
  });

  it("cada mesa com o preço do filamento dela, dividida pelo que rende × o que leva", () => {
    const g = gpm(1.75, 1.24);
    const d = { ...base, impressao: "varias", mesas: [
      { nome: "Leões", materialNome: "PLA preto", comprimento: 40, tempo: 240, rende: 4, leva: 1 },
      { nome: "Coroas", materialNome: "Silk dourado", comprimento: 10, tempo: 120, rende: 2, leva: 1 },
    ] };
    const r = calcProd(entradaDet(d, { precoKg: 100, pecasPorPlaca: 4, maquina, materiais: mats }));
    const mat = (40 * g / 1000 * 100) / 4 + (10 * g / 1000 * 200) / 2;
    expect(r.material).toBeCloseTo(mat, 6);
    expect(r.tempoUn).toBe(60 + 60);
    expect(r.mesas).toHaveLength(2);
    // lote equivalente pras outras telas: a rodada completa (05/12/2026 — antes, a 1ª mesa)
    const der = derivarDet(d, 1);
    expect(der.pecas).toBe(2);
    expect(der.detalhe.tempo).toBe(240); // 120 min por unidade × 2
  });

  it("AMS: gramas de cada cor + purga no preço do 1º filamento", () => {
    const d = { ...base, impressao: "ams", tempo: 300, ams: { filamentos: [{ materialNome: "PLA preto", gramas: 100 }, { materialNome: "Silk dourado", gramas: 20 }], purga: 30 } };
    const ms = mesasDet(d, (n) => mats.find((m) => m.nome === n).preco, 2);
    expect(ms[0].fils.find((f) => f.purga).precoKg).toBe(100);
    const r = calcProd(entradaDet(d, { precoKg: 100, pecasPorPlaca: 2, maquina, materiais: mats }));
    expect(r.material).toBeCloseTo((0.1 * 100 + 0.02 * 200 + 0.03 * 100) / 2, 6);
    expect(r.peso).toBeCloseTo(75, 6);
  });
});

import { descontosForaDaLive, espacoNoItem, capDaCampanha, resumoDaCampanha, avisosCampanhas, sugestaoDeCampanha, vendasPorAnuncio } from "../src/lib/campanhas.js";

describe("Campanhas da loja: reserva da live", () => {
  const canal = { id: "t", tipo: "tiktok", nome: "TikTok" };
  const cfg = { margemMin: 0.15, margemDesejada: 0.3, lucroMinimo: 0 };
  const x = { canal, preco: 59.9, custo: 15, peso: 200, cfg };
  const hoje = "2026-10-31";
  const camp = { id: "a", tipo: "produto", pct: 10, itens: ["p:1"], fim: "2026-11-30" };

  it("soma campanha + cupom ativo + frete fora da live (a da LIVE fica de fora)", () => {
    const live = { id: "l", tipo: "relampago-live", pct: 20, itens: ["p:1"] };
    const frete = { id: "f", tipo: "frete", valor: 4, minimo: 30, todos: true };
    const f = descontosForaDaLive({ campanhas: [camp, live, frete], anuncioId: "p:1", preco: 59.9, faixas: [{ minimo: 40, tipo: "pct", valor: 5 }], hoje });
    expect(f.camp).toBe(10);
    expect(f.cupom).toBeCloseTo(53.91 * 0.05, 2);
    expect(f.frete).toBe(4);
  });

  it("sobra pra live diminui com a campanha e o cap guarda a reserva", () => {
    const sem = espacoNoItem(x, { camp: 0, cupom: 0, frete: 0 }, 10);
    const com = espacoNoItem(x, descontosForaDaLive({ campanhas: [camp], anuncioId: "p:1", preco: 59.9, hoje }), 10);
    expect(com.sobra).toBeLessThan(sem.sobra);
    expect(sem.sobra).toBe(sem.maxSem);
    const cap = capDaCampanha(x, { campanhas: [], anuncioId: "p:1", faixas: [], hoje, reserva: 10 });
    const noCap = espacoNoItem(x, { camp: cap, cupom: 0, frete: 0 }, 10);
    expect(noCap.sobra).toBeGreaterThanOrEqual(10);
    expect(espacoNoItem(x, { camp: cap + 1, cupom: 0, frete: 0 }, 10).sobra).toBeLessThan(10);
  });

  it("resumo diz quem tirar e o Início avisa quem come a live", () => {
    const linhas = [{ id: "p:1", nome: "A", cap: 15, estado: "ok", sobra: 12 }, { id: "p:2", nome: "B", cap: 4, estado: "come-live", sobra: 4 }];
    const r = resumoDaCampanha(linhas, 10);
    expect(r.capTodos).toBe(4);
    expect(resumoDaCampanha([...linhas, { id: "p:3", nome: "C", cap: -1 }], 10).capTodos).toBe(4);
    expect(r.tirar.map((l) => l.nome)).toEqual(["B"]);
    const av = avisosCampanhas({ campanhas: [{ ...camp, itens: ["p:1", "p:2"] }], linhas, canal, hoje });
    expect(av).toHaveLength(1);
    expect(av[0].titulo).toMatch(/sem espaço pro cupom da live/);
  });

  it("sugere o % pelas vendas da loja (80%), tira quem não aguenta e respeita o piso de 5%", () => {
    const pedidos = [
      { valido: true, canal_id: "t", id_item: "v:9", item: { produtoId: 1 }, q: 7, data: "2026-10-20" },
      { valido: true, canal_id: "t", id_item: "p:1", q: 1, data: "2026-10-21" },
      { valido: true, canal_id: "t", id_item: "p:2", q: 1, data: "2026-10-21" },
      { valido: true, canal_id: "s", id_item: "p:2", q: 50, data: "2026-10-21" },
    ];
    const vendas = vendasPorAnuncio(pedidos, "t", hoje);
    expect(vendas.get("p:1")).toBe(8);
    const linhas = [{ id: "p:1", nome: "A", cap: 12 }, { id: "p:2", nome: "B", cap: 3 }, { id: "p:3", nome: "C", cap: -1 }];
    const s = sugestaoDeCampanha(linhas, vendas);
    expect(s.pct).toBe(12); // A = 8 de 9,2 vendas (> 80%)
    expect(s.compensa).toBe(true);
    expect(s.itens).toEqual(["p:1"]);
    expect(s.fora.map((f) => f.nome)).toEqual(["B", "C"]);
    const pouca = sugestaoDeCampanha([{ id: "p:1", nome: "A", cap: 3 }], new Map());
    expect(pouca.compensa).toBe(false);
  });
});

import { listaImportacoes, podeExcluir, efeitoDaExclusao, pareceOutraLoja } from "../src/lib/importacoes.js";

describe("Últimas importações", () => {
  const imps = [
    { id: "o1", relatorio: "pedidos:olist", arquivo: "a.xls", criado_em: "2026-10-28T10:00:00Z", ok: true, periodo_de: "2026-10-01", periodo_ate: "2026-10-27" },
    { id: "s1", relatorio: "pedidos:shopee", arquivo: "a.xls", criado_em: "2026-10-28T10:00:30Z", ok: true, resumo: "3 pedidos" },
    { id: "t1", relatorio: "pedidos:tiktok", arquivo: "a.xls", criado_em: "2026-10-28T10:00:31Z", ok: true, resumo: "nenhum pedido no período" },
    { id: "o2", relatorio: "pedidos:olist", arquivo: "b.xls", criado_em: "2026-10-30T10:00:00Z", ok: true, dados: { controle: true }, periodo_ate: "2026-10-29" },
    { id: "s2", relatorio: "pedidos:shopee", arquivo: "b.xls", criado_em: "2026-10-30T10:00:05Z", ok: true, dados: { pai: "o2" }, resumo: "5 pedidos" },
    { id: "a1", relatorio: "shopee:ads", criado_em: "2026-10-29T10:00:00Z", ok: true },
    { id: "a2", relatorio: "shopee:ads", criado_em: "2026-10-30T11:00:00Z", ok: true },
  ];
  const lista = listaImportacoes(imps);

  it("agrupa os marcadores por plataforma no arquivo do ERP e só o mais novo de cada tipo sai", () => {
    expect(lista.map((e) => e.imp.id)).toEqual(["a2", "o2", "a1", "o1"]);
    const o1 = lista.find((e) => e.imp.id === "o1");
    expect(o1.filhos.map((f) => f.id).sort()).toEqual(["s1", "t1"]);
    expect(o1.plataformas).toEqual(["shopee"]);
    expect(podeExcluir(o1, lista).pode).toBe(false);
    expect(podeExcluir(lista.find((e) => e.imp.id === "o2"), lista).pode).toBe(true);
    expect(podeExcluir(lista.find((e) => e.imp.id === "a1"), lista).pode).toBe(false);
  });

  it("diz quantos pedidos saem e reconhece arquivo de outra loja", () => {
    const o2 = lista.find((e) => e.imp.id === "o2");
    const txt = efeitoDaExclusao(o2, lista, [{ importacao_id: "o2", pedido: "X" }, { importacao_id: "o2", pedido: "X" }, { importacao_id: null, pedido: "Y" }]);
    expect(txt[0]).toMatch(/Saem 1 pedido \(2 itens\)/);
    expect(txt[2]).toMatch(/até 27\/10/);
    const linhas = Array.from({ length: 12 }, (_, i) => ({ sku: `S${i}`, it: i < 2 ? {} : null }));
    expect(pareceOutraLoja(linhas)).toEqual({ total: 12, ligados: 2 });
    expect(pareceOutraLoja(linhas.map((l) => ({ ...l, it: {} })))).toBeNull();
  });
});

describe("dinheiro: uma conta só (31/10/2026)", () => {
  const ped = [
    { pedido: "A", data: "2026-10-05", valido: true, item: { id: "p:1" }, q: 1, pago: 100, bruto: 110, recebe: 70, imposto: 0, custo: 40 },
    // brinde que foi junto (R$ 0): desconta o custo
    { pedido: "A", data: "2026-10-05", valido: true, item: { id: "p:2" }, q: 1, pago: 0, bruto: 0, recebe: 0, imposto: 0, custo: 5.37 },
  ];
  it("lucroDaLinha = pago − plataformas − imposto − custo, brinde desconta o custo", () => {
    expect(lucroDaLinha(ped[0])).toBe(30);
    expect(lucroDaLinha(ped[1])).toBeCloseTo(-5.37, 2);
  });
  it("Início (comoEstaALoja) e a tabela dão o mesmo número", () => {
    const lanc = [{ recorrencia: "mensal", tipo: "saida", categoria: "outros", valor: 20, data_prevista: "2026-01-10" }];
    const c = cascataDoPeriodo({ pedidos: ped, linhasAds: null, lancamentos: lanc, de: "2026-10-01", ate: "2026-10-31" }).total;
    const l = comoEstaALoja({ pedidos: ped, linhasAds: null, hoje: "2026-10-31", lancamentos: lanc });
    expect(c.lucroBruto).toBeCloseTo(24.63, 2);
    expect(l.atual.lucro).toBeCloseTo(c.lucroBruto, 2);
    expect(l.atual.liquido).toBeCloseTo(c.liquido, 2);
    expect(c.liquido).toBeCloseTo(4.63, 2);
  });
  it("frase do resultado e variação só com base de verdade", () => {
    const f = fraseDoResultado({ pago: 710.34, lucroBruto: 203.84, ads: 272.04, fixas: 82.05, liquido: -150.25, depoisAds: -68.2 }, "Outubro");
    expect(f.tom).toBe("ruim");
    expect(f.titulo).toBe("Outubro: faltaram R$ 150,25");
    expect(f.texto).toContain("mais que o lucro dos produtos");
    expect(variacaoSegura(-150.25, 8.78, 14)).toBeNull();
    expect(variacaoSegura(120, 100, 500)).toBeCloseTo(0.2);
  });
});

describe("ROAS ajustado — vendas via Ads só as pagas (01/11/2026)", () => {
  const periodo = { id: "a", inicio: "2026-10-14", parcial: { ate: "2026-10-30", gasto: 149.4, cliques: 2292, vendas: 20, diretas: 15, historico: [{ ate: "2026-10-25", gasto: 100, vendas: 12, diretas: 9 }] } };
  const pagas = (de, ate) => (ate >= "2026-10-30" ? { un: 11, pago: 373.7, lucro: 116.97 } : { un: 7, pago: 240, lucro: 75 });
  it("caso real: CSV 20 (15 diretas) → 11 pagas; histórico também; o número da Shopee fica guardado", () => {
    const p = periodoAjustado(periodo, { pagas, cobre: () => true });
    expect(p.parcial.vendas).toBe(11);
    expect(p.parcial.historico[0].vendas).toBe(7);
    expect(p.parcial.ajuste).toMatchObject({ estado: "confirmado", shopee: 20, diretas: 15, pagas: 11, lucroReal: 116.97 });
    expect(p.parcialShopee.vendas).toBe(20);
  });
  it("diretas menores que as pagas: vale o direto (o resto foi orgânico)", () => {
    const p = periodoAjustado({ ...periodo, parcial: { ...periodo.parcial, diretas: 6, historico: [] } }, { pagas, cobre: () => true });
    expect(p.parcial.vendas).toBe(6);
  });
  it("pedido ainda sem pagamento nos últimos 2 dias = provisório (entra no teto); sem pedidos importados = insuficiente", () => {
    const pr = periodoAjustado(periodo, { pagas, pendentes: () => 2, cobre: () => true });
    expect(pr.parcial.vendas).toBe(13);
    expect(pr.parcial.ajuste.estado).toBe("provisorio");
    const ins = periodoAjustado(periodo, { pagas, cobre: () => false });
    expect(ins.parcial.vendas).toBe(20);
    expect(ins.parcial.ajuste.estado).toBe("insuficiente");
  });
  it("aumentar o orçamento só com o ajustado confirmado", () => {
    const base = { preco: 40, lucro: 14, hoje: "2026-10-31" };
    const p = { id: "x", inicio: "2026-10-01", orcamento_diario: 10, meta_roas: 3, tipo: "normal", ajustes: [], parcial: { ate: "2026-10-30", gasto: 100, cliques: 400, vendas: 12, historico: [], ajuste: { estado: "provisorio", pendentes: 1, shopee: 12, pagas: 12 } } };
    const av = avaliarAds({ ...base, periodos: [p] });
    expect(av.chave).not.toBe("aumentar");
  });
  it("lê a coluna Itens Vendidos Diretos do CSV e soma nas listas/janelas", () => {
    const linhas = [
      ["Período", "01/10/2026-07/10/2026"],
      ["Nome do Anúncio", "ID do produto", "Status", "Data de Início", "Cliques", "Itens Vendidos", "Itens Vendidos Diretos", "GMV", "Despesas"],
      ["Leão", "111", "Em Andamento", "01/10/2026 10:00", "50", "5", "3", "150", "20"],
    ];
    const r = interpretarAds(linhas, "x.csv");
    expect(r.porItem.get("111")).toMatchObject({ vendas: 5, diretas: 3 });
    const r2 = { ...interpretarAds([["Período", "08/10/2026-14/10/2026"], linhas[1], ["Leão", "111", "Em Andamento", "01/10/2026 10:00", "10", "2", "1", "60", "8"]], "y.csv"), arquivo: "y" };
    expect(somarJanelasAds([{ ...r, arquivo: "x" }, r2]).porItem.get("111")).toMatchObject({ vendas: 7, diretas: 4 });
    expect(juntarAds([{ ...r, arquivo: "x" }, { ...r, arquivo: "x2" }]).porItem.get("111")).toMatchObject({ vendas: 5, diretas: 3 });
  });
});

describe("Ads do anúncio inteiro pelos pedidos reais (Conjunto de Natal, 01/11/2026)", () => {
  it("11 vendas pagas do anúncio (6 + 3 + 2) → ROAS 2,5, equilíbrio ~3,2, retorno 0,78 e −R$ 32,43, igual ao Resumo", () => {
    const p0 = { id: "nat", inicio: "2026-10-14", parcial: { ate: "2026-10-30", gasto: 149.4, cliques: 2292, vendas: 20, historico: [] } };
    const p = periodoAjustado(p0, { pagas: () => ({ un: 6 + 3 + 2, pago: 373.7, lucro: 116.97 }), cobre: () => true });
    expect(p.parcial.vendas).toBe(11);
    const e = economiaRealAds([p], "2026-10-31", { preco: 39.98, lucro: 14.42 });
    expect(e.precoAds).toBeCloseTo(33.97, 2);
    expect(e.lucroAds).toBeCloseTo(10.63, 2);
    const empate = e.precoAds / e.lucroAds;
    expect(empate).toBeCloseTo(3.19, 1);
    const n = numerosDoPeriodo(p, [], e.precoAds, empate);
    expect(n.vendas).toBe(11);
    expect(n.roas).toBeCloseTo(2.5, 1);
    expect(n.retorno).toBeCloseTo(0.78, 2);
    expect(n.vendas * e.lucroAds - n.gasto).toBeCloseTo(-32.43, 1);
  });
  it("menos de 3 vendas pagas: vale o preço e o lucro de hoje", () => {
    const p = periodoAjustado({ id: "x", inicio: "2026-10-14", parcial: { ate: "2026-10-30", gasto: 20, vendas: 2, historico: [] } }, { pagas: () => ({ un: 2, pago: 60, lucro: 20 }), cobre: () => true });
    expect(economiaRealAds([p], "2026-10-31", { preco: 30, lucro: 10 })).toMatchObject({ precoAds: 30, lucroAds: 10, economiaReal: null });
  });
});

describe("Rampa × Ads: preço mudou no meio do período (A/B/C, 31/10/2026)", () => {
  const pagas = (de, ate) => {
    // antes de 25/10: 6 vendas a R$ 30 (lucro 9); a partir de 25/10: 4 a R$ 34 (lucro 12)
    const t = { un: 0, pago: 0, lucro: 0 };
    if (de < "2026-10-25") Object.assign(t, { un: 6, pago: 180, lucro: 54 });
    if (ate >= "2026-10-25") { t.un += 4; t.pago += 136; t.lucro += 48; }
    return t;
  };
  const p0 = { id: "r", inicio: "2026-10-10", fim: null, orcamento_diario: 10, meta_roas: 4, parcial: { ate: "2026-10-30", gasto: 90, cliques: 400, vendas: 10, historico: [] } };
  it("A: com 3+ vendas pagas depois da mudança, preço e lucro reais só delas", () => {
    const p = periodoAjustado(p0, { pagas, cobre: () => true, mudancas: ["2026-10-25"] });
    expect(p.mudancaPreco).toBe("2026-10-25");
    expect(p.parcial.ajuste.mudanca.antes.un).toBe(6);
    expect(p.parcial.ajuste.mudanca.depois.un).toBe(4);
    const e = economiaRealAds([p], "2026-10-31", { preco: 34, lucro: 12 });
    expect(e.precoAds).toBe(34);
    expect(e.lucroAds).toBe(12);
    expect(e.economiaReal.desdeMudanca).toBe(true);
  });
  it("A: menos de 3 depois da mudança → o período todo", () => {
    const p = periodoAjustado(p0, { pagas: (de, ate) => (ate >= "2026-10-29" && de >= "2026-10-29" ? { un: 1, pago: 34, lucro: 12 } : { un: 7, pago: 214, lucro: 66 }), cobre: () => true, mudancas: ["2026-10-29"] });
    const e = economiaRealAds([p], "2026-10-31", { preco: 34, lucro: 12 });
    expect(e.economiaReal.desdeMudanca).toBe(false);
    expect(e.precoAds).toBeCloseTo(214 / 7, 2);
  });
  it("C: texto antes × depois", () => {
    const p = periodoAjustado(p0, { pagas, cobre: () => true, mudancas: ["2026-10-25"] });
    expect(textoMudancaPreco(p.parcial.ajuste)).toBe("Preço mudou em 25/10 (rampa): vendas antes R$ 30,00 (6 pagas) · depois R$ 34,00 (4 pagas) — o retorno já usa só as vendas depois da mudança.");
  });
  it("B: mudança de preço há 2 dias = o Ads espera 7 dias pra decidir", () => {
    const p = periodoAjustado(p0, { pagas, cobre: () => true, mudancas: ["2026-10-29"] });
    const av = avaliarAds({ preco: 34, lucro: 12, periodos: [p], hoje: "2026-10-31" });
    expect(av.chave).toBe("aprendendo");
    expect(av.titulo).toMatch(/Preço mudou/);
    expect(av.decideEm).toBe("2026-11-05");
  });
});

describe("Surtiu efeito? (antes × depois da mudança)", () => {
  // medir: antes da mudança (data < 2026-10-20) sobrava `a` por dia; depois `d` por dia.
  const mk = ({ a, d, unA = 2, unD = 2 }) => (de, ate) => {
    const n = Math.round((new Date(`${ate}T12:00:00`) - new Date(`${de}T12:00:00`)) / 86400000) + 1;
    const depois = de > "2026-10-20";
    return { un: (depois ? unD : unA) * n, pago: (depois ? unD : unA) * n * 20, lucro: (depois ? d : a) * n, ads: 0 };
  };
  const mud = { data: "2026-10-20", tipo: "ads" };
  it("melhorou com vendas suficientes fecha no 7º dia", () => {
    const ef = efeitoDaMudanca({ mudanca: mud, hoje: "2026-10-28", medir: mk({ a: 10, d: 13 }) });
    expect(ef.estado).toBe("final");
    expect(ef.veredito).toBe("melhorou");
  });
  it("mediano espera 14 dias", () => {
    const ef = efeitoDaMudanca({ mudanca: mud, hoje: "2026-10-28", medir: mk({ a: 10, d: 10 }) });
    expect(ef.estado).toBe("confirmando");
    expect(ef.confirmaEm).toBe("2026-11-03");
  });
  it("prejuízo decide no 7º dia mesmo com poucas vendas", () => {
    const ef = efeitoDaMudanca({ mudanca: mud, hoje: "2026-10-28", medir: mk({ a: 10, d: -3, unD: 0.2 }) });
    expect(ef.estado).toBe("final");
    expect(ef.veredito).toBe("prejuizo");
  });
  it("amostra pequena espera 14 mesmo melhorando", () => {
    const ef = efeitoDaMudanca({ mudanca: mud, hoje: "2026-10-28", medir: mk({ a: 10, d: 13, unD: 0.5 }) });
    expect(ef.estado).toBe("confirmando");
  });
  it("temporada fecha no 7º dia e o antes é de 7 dias", () => {
    const ef = efeitoDaMudanca({ mudanca: mud, hoje: "2026-10-28", medir: mk({ a: 10, d: 10 }), sazonal: true });
    expect(ef.estado).toBe("final");
    expect(ef.antesDe).toBe("2026-10-13");
  });
  it("antes do 7º dia só coleta", () => {
    const ef = efeitoDaMudanca({ mudanca: mud, hoje: "2026-10-24", medir: mk({ a: 10, d: 13 }) });
    expect(ef.estado).toBe("coletando");
  });
});

describe("Crescer de propósito", () => {
  const av = { ativo: true, chave: "reduzir", estado: "atencao", titulo: "Voltar 1 degrau" };
  it("dentro do limite troca o freio por 'crescendo'", () => {
    const cr = estadoCrescer({ desde: "2026-10-20", limiteSemana: 30 }, "2026-10-25", 12);
    const r = aplicarCrescer(av, cr);
    expect(r.chave).toBe("crescer");
    expect(cr.ate).toBe("2026-11-03");
  });
  it("passou do limite vira Resolver", () => {
    const r = aplicarCrescer(av, estadoCrescer({ desde: "2026-10-20", limiteSemana: 30 }, "2026-10-25", 45));
    expect(r.chave).toBe("crescer-limite");
    expect(r.estado).toBe("resolver");
  });
  it("vence sozinho depois de 14 dias", () => {
    const r = aplicarCrescer(av, estadoCrescer({ desde: "2026-10-01", limiteSemana: 30 }, "2026-10-25", 0));
    expect(r.chave).toBe("reduzir");
  });
});

describe("Caixinha Insumos", () => {
  it("linha antiga (sem caixinha) e giro contam em Insumos; as outras ficam como antigas", () => {
    const s = saldosCaixinhas([{ tipo: "separar", valor: 100 }, { tipo: "usar", valor: 30 }, { tipo: "separar", valor: 20, caixinha: "giro" }, { tipo: "separar", valor: 50, caixinha: "prolabore" }]);
    expect(s.insumos).toBe(90);
    expect(s.antigas).toEqual({ prolabore: 50 });
    expect(s.total).toBe(140);
  });
});

describe("Telas sem uso", () => {
  it("lista as não abertas e diz se o registro já tem 30 dias", () => {
    const telas = [{ tab: "caixa", label: "Dinheiro → Caixa" }, { tab: "ranking", label: "Dinheiro → Ranking" }];
    const r = telasSemUso({ telas, usos: [{ chave: "2026-10-24|caixa" }], hoje: "2026-10-31" });
    expect(r.lista.map((t) => t.tab)).toEqual(["ranking"]);
    expect(r.completo).toBe(false);
  });
});

import { partesProntas, usarConjuntos, acertarPartes } from "../src/lib/partesMesas.js";
describe("partes prontas de várias mesas", () => {
  const mesas = [{ nome: "Leão", leva: 1 }, { nome: "Letreiro", leva: 1 }, { nome: "Coroa", leva: 2 }];
  const reg = (m, q, status = "sucesso") => ({ produto_id: "p1", produto_nome: `Leão de Judá — mesa ${m}`, quantidade_lote: q, status });
  it("soma as mesas e fecha conjuntos só quando todas têm partes", () => {
    const registros = [reg("Leão", 4), reg("Coroa", 4), reg("Letreiro", 3, "falha")];
    let r = partesProntas({ registros, produtoId: "p1", mesas });
    expect(r.conjuntos).toBe(0);
    expect(r.faltam).toEqual([{ nome: "Letreiro", falta: 1 }]);
    r = partesProntas({ registros, produtoId: "p1", mesas, extra: { mesa: "Letreiro", quantidade: 3 } });
    expect(r.conjuntos).toBe(2); // coroa leva 2 → 4 coroas = 2 conjuntos
    const desc = usarConjuntos({}, mesas, 2);
    r = partesProntas({ registros: [...registros, reg("Letreiro", 3)], produtoId: "p1", mesas, descontar: desc });
    expect(r.linhas.map((l) => l.prontas)).toEqual([2, 1, 0]);
    const ac = acertarPartes(registros, "p1", mesas, { Leão: 0, Letreiro: 0, Coroa: 0 });
    expect(partesProntas({ registros, produtoId: "p1", mesas, descontar: ac }).temAlguma).toBe(false);
  });
});

import { coresDoProduto, corPeloSku, corDaVenda, estoquePorCor, piorCor } from "../src/lib/estoqueCor.js";
import { estoqueDoProduto as estoqueP } from "../src/lib/revenda.js";
describe("estoque por cor", () => {
  const chaveiro = { sku: "CHAV", cores_anuncio: { variacoes: [{ nome: "Cor", opcoes: [{ nome: "Preto", sufixo: "-PT" }, { nome: "Vermelho", sufixo: "-VM" }] }] } };
  it("acha a cor pelo sufixo do SKU (avulso, variação e anúncio com vários itens)", () => {
    const cores = coresDoProduto(chaveiro);
    expect(cores.map((c) => c.nome)).toEqual(["Preto", "Vermelho"]);
    expect(corPeloSku("CHAV-VM", cores, "CHAV")).toBe("Vermelho");
    expect(corPeloSku("CHAV-2-PT", cores, "CHAV-2")).toBe("Preto");
    expect(corPeloSku("CHAV", cores, "CHAV")).toBe(null);
    expect(corPeloSku("KITNATAL-LN-VM", cores)).toBe("Vermelho");
    expect(corPeloSku("CHAV-VMX", cores, "CHAV")).toBe(null);
    expect(corDaVenda({ sku: "CHAV-PT", item: { sku: "CHAV" } }, chaveiro)).toBe("Preto");
    expect(corDaVenda({ sku: "X" }, { sku: "X" })).toBe(undefined);
  });
  it("separa o estoque por cor e a soma bate com o total", () => {
    const cores = coresDoProduto(chaveiro);
    const movimentos = [
      { data: "2026-10-20", tipo: "inventario", quantidade: 19 },
      { data: "2026-10-25", tipo: "inventario", quantidade: -19, motivo: "distribuído" },
      { data: "2026-10-25", tipo: "inventario", quantidade: 10, cor: "Preto" },
      { data: "2026-10-25", tipo: "inventario", quantidade: 9, cor: "Vermelho" },
    ];
    const vendas = [{ data: "2026-10-28", unidades: 2, cor: "Preto", saiu: true }, { data: "2026-10-29", unidades: 1, cor: "Vermelho", saiu: false }];
    const total = estoqueP({ movimentos, vendas, hoje: "2026-10-31" });
    const pc = estoquePorCor({ movimentos, vendas, hoje: "2026-10-31", cores, inicio: total.inicio, cfg: { fabricado: true } });
    expect(pc.map((x) => [x.cor, x.est.saldo, x.est.reservado])).toEqual([["Preto", 8, 0], ["Vermelho", 9, 1]]);
    expect(pc.reduce((t, x) => t + x.est.saldo, 0)).toBe(total.saldo);
    const zerado = estoquePorCor({ movimentos: movimentos.slice(0, 3), vendas, hoje: "2026-10-31", cores, inicio: total.inicio, cfg: { fabricado: true } });
    expect(piorCor(zerado).cor).toBe("Vermelho");
  });
});

describe("teto de Ads por mês (tetoDoMes)", () => {
  it("dia 1º zera o gasto e usa o mês anterior pra faixa", () => {
    const t = tetoDoMes({ hoje: "2026-11-01", atual: { faturamento: 50, lucro: 10, gasto: 5 }, anterior: { faturamento: 3000, lucro: 1000 } });
    expect(t.gasto).toBe(5);
    expect(t.base).toBe("anterior");
    expect(t.teto).toBeCloseTo(150 + 2000 * 0.12, 2); // 390, trava 500
    expect(t.acimaTeto).toBe(false);
    expect(t.diasRestantes).toBe(30);
  });
  it("do dia 7 em diante projeta o mês e vale o maior", () => {
    const t = tetoDoMes({ hoje: "2026-11-10", atual: { faturamento: 2000, lucro: 600, gasto: 100 }, anterior: { faturamento: 3000, lucro: 900 } });
    expect(t.base).toBe("projetado"); // 2000 × 30/10 = 6000
    expect(t.faturamento).toBeCloseTo(6000, 2);
  });
  it("passaria usa os dias que faltam do mês, sobre o ritmo de hoje", () => {
    const t = tetoDoMes({ hoje: "2026-11-21", atual: { faturamento: 700, lucro: 400, gasto: 105 }, anterior: { faturamento: 0, lucro: 0 } });
    // teto 150; ritmo 5/dia → 105 + 5×9 = 150; +1/dia × 10 dias passa
    expect(t.passaria(0)).toBe(false);
    expect(t.passaria(1)).toBe(true);
  });
});

import { reposicao, contasAte, partesDoTotal, proximosDias } from "../src/lib/dinheiroResumo.js";
describe("Dinheiro → Resumo", () => {
  const produtos = [{ id: "a" }, { id: "r", origem: "revenda" }];
  const itens = [{ id: "p:a", custoProducao: 3, embalagem: 1 }, { id: "p:r", custoProducao: 10, embalagem: 0.5 }];
  it("repor material = vendido − compras lançadas; revenda separada", () => {
    const pedidos = [
      { valido: true, data: "2026-10-01", q: 2, item: { id: "p:a", custoProducao: 3, embalagem: 1 } },
      { valido: true, data: "2026-10-02", q: 1, item: { id: "p:r", custoProducao: 10, embalagem: 0.5 } },
      { valido: true, data: "2026-10-03", q: 1, item: { id: "k:x", componentes: [{ produtoId: "a", quantidade: 2 }], embalagem: 2 } },
      { valido: false, data: "2026-10-03", q: 5, item: { id: "p:a", custoProducao: 3, embalagem: 1 } },
    ];
    const lancamentos = [
      { tipo: "saida", categoria: "filamento", valor: 5, data_prevista: "2026-10-05", data_realizada: "2026-10-05" },
      { tipo: "saida", categoria: "mercadoria", valor: 4, data_prevista: "2026-10-05", data_realizada: "2026-10-05" },
      { tipo: "saida", categoria: "filamento", valor: 7, data_prevista: "2026-12-05", parcela_grupo: "g" },
      { tipo: "saida", categoria: "outros", valor: 99, data_prevista: "2026-10-05", data_realizada: "2026-10-05" },
    ];
    const r = reposicao({ pedidos, lancamentos, produtos, itens, materiais: [], hoje: "2026-11-06" });
    // material: 2×(3+1) + 0,5 (embalagem da revenda) + kit (2×3 + 2) = 16,5; compras 5 + 7 (parcela) = 12
    expect(r.material.vendido).toBe(16.5);
    expect(r.material.falta).toBe(4.5);
    expect(r.revenda.vendido).toBe(10);
    expect(r.revenda.falta).toBe(6);
    expect(r.desde).toBe("2026-10-01");
  });
  it("contas dos 30 dias com recorrente e imposto à parte; livre = total − partes", () => {
    const lancamentos = [
      { id: "m", tipo: "saida", categoria: "energia", valor: 100, recorrencia: "mensal", data_prevista: "2026-01-10" },
      { id: "d", tipo: "saida", categoria: "taxas", valor: 81, data_prevista: "2026-11-20" },
      { id: "x", tipo: "saida", categoria: "outros", valor: 50, data_prevista: "2027-01-20" },
      { id: "t", tipo: "saida", categoria: "transferencia", valor: 500, data_prevista: "2026-11-08" },
    ];
    const c = contasAte(lancamentos, "2026-11-06", 30);
    expect(c.contas).toBe(100); // só 10/11 (10/12 passa do limite de 06/12)
    expect(c.impostos).toBe(81);
    const d = partesDoTotal({ total: 1000, repor: { material: { falta: 300 }, revenda: { falta: -20 } }, contas: c });
    expect(d.livre).toBe(519);
    expect(proximosDias(lancamentos, "2026-11-06", 7).map((l) => l.data_prevista)).toEqual(["2026-11-10"]);
  });
});

import { kitsParaLimpar } from "../src/lib/anunciosGrupo.js";
describe("kitsParaLimpar (excluir anúncio com vários itens)", () => {
  const grupo = { id: "g1", opcoes: [{ item_tipo: "produto", item_id: "arv" }, { item_tipo: "kit", item_id: "k1" }, { item_tipo: "kit", item_id: "k2" }, { item_tipo: "kit", item_id: "k3" }] };
  const kits = [
    { id: "k1", nome: "Árvore + Presépio", observacao: "Criado em Montar combinações (Ficha do anúncio)" },
    { id: "k2", nome: "Árvore + LED", observacao: "Criado em Montar combinações (Ficha do anúncio)" },
    { id: "k3", nome: "Kit antigo", observacao: "" },
  ];
  const grupos = [grupo, { id: "g2", nome: "Outro", opcoes: [{ item_tipo: "kit", item_id: "k2" }] }];
  it("só kits; sugere os do Montar combinações sem venda e fora de outro anúncio", () => {
    const r = kitsParaLimpar({ grupo, grupos, kits, pedidos: [{ item: { id: "k:k3" }, q: 2 }] });
    expect(r.map((k) => k.kitId)).toEqual(["k1", "k2", "k3"]);
    expect(r.find((k) => k.kitId === "k1").sugerido).toBe(true);
    expect(r.find((k) => k.kitId === "k2").emOutro).toEqual(["Outro"]);
    expect(r.find((k) => k.kitId === "k2").sugerido).toBe(false);
    expect(r.find((k) => k.kitId === "k3")).toMatchObject({ criadoAqui: false, vendas: 2, sugerido: false });
  });
});

import { estadoTeste as estadoTesteAf } from "../src/lib/comissaoLoja.js";
describe("estadoTeste do afiliado (respostas no cartão)", () => {
  const t = { pct: 0.07, inicio: "2026-10-30" };
  it("15 dias sem resposta = avaliar; ninguém = subir 1 ponto; manter = mantido", () => {
    expect(estadoTesteAf(t, "2026-11-14", 12).estado).toBe("avaliar");
    expect(estadoTesteAf({ ...t, resposta: "nao" }, "2026-11-14", 12)).toMatchObject({ estado: "subir", proximo: 8 });
    expect(estadoTesteAf({ ...t, resposta: "nao" }, "2026-11-14", 7).estado).toBe("maximo");
    expect(estadoTesteAf({ ...t, resposta: "manter" }, "2026-11-14", 12).estado).toBe("mantido");
  });
});

// Preço dinâmico → Otimizar preço (18/11/2026)
import { estadoOtimizar, decisaoInicial, proximoPreco, otimizarDepois } from "../src/lib/otimizarPreco.js";
describe("Otimizar preço", () => {
  // vendas/dia e lucro por venda constantes por janela: antes (até 14/11) × depois (≥ 16/11)
  const medidor = ({ vAntes, lAntes, vDepois, lDepois, ads = 0 }) => (de, ate) => {
    const d = (a, b) => Math.round((new Date(`${b}T12:00:00`) - new Date(`${a}T12:00:00`)) / 86400000) + 1;
    const n = d(de, ate);
    const depois = de >= "2026-11-16";
    const v = (depois ? vDepois : vAntes) * n;
    return { un: v, lucro: v * (depois ? lDepois : lAntes), ads: ads * n };
  };
  const ot = (passos = []) => ({ ligado: true, desde: "2026-11-01", base: 30, passos, precoBom: null, bloqueadoAte: null, confirmadoAte: null });
  const sub = [{ data: "2026-11-15", tipo: "subir", de: 30, para: 31.49 }];
  it("próximo preço: finais ,49/,99 e % inteiro no anúncio com vários itens", () => {
    expect(proximoPreco(30, 0.05)).toBe(31.49);
    expect(proximoPreco(100, 0.05, true)).toBe(105);
  });
  it("ao ligar: 15 vendas em 14 dias e ritmo estável → pode subir +5%", () => {
    const r = decisaoInicial({ atual: 30, medir: medidor({ vAntes: 3, lAntes: 6, vDepois: 3, lDepois: 6 }), hoje: "2026-11-14", ultimoDia: "2026-11-13" });
    expect(r.pode).toBe(true);
    expect(r.novo).toBe(31.49);
  });
  it("ao ligar: Ads mudou há 3 dias → espera", () => {
    const r = decisaoInicial({ atual: 30, medir: medidor({ vAntes: 3, lAntes: 6, vDepois: 3, lDepois: 6 }), hoje: "2026-11-14", ultimoDia: "2026-11-13", adsMudouEm: "2026-11-11" });
    expect(r.pode).toBe(false);
    expect(r.bloqueio.ate).toBe("2026-11-18");
  });
  it("antes de 7 dias: medindo", () => {
    const e = estadoOtimizar({ ot: ot(sub), atual: 31.49, alvo: 30, hoje: "2026-11-20", ultimoDia: "2026-11-19", medir: medidor({ vAntes: 8, lAntes: 6, vDepois: 7, lDepois: 7.5 }) });
    expect(e.chave).toBe("medindo");
  });
  it("lucro do dia ≥ 100% e vendas caindo menos de 10% → subir +8%", () => {
    const e = estadoOtimizar({ ot: ot(sub), atual: 31.49, alvo: 30, hoje: "2026-11-24", ultimoDia: "2026-11-23", medir: medidor({ vAntes: 8, lAntes: 6, vDepois: 7.5, lDepois: 7.5 }) });
    expect(e.chave).toBe("subir");
    expect(e.passo).toBe(0.08);
  });
  it("lucro do dia ≥ 100% com vendas caindo 12% → subir +5%", () => {
    const e = estadoOtimizar({ ot: ot(sub), atual: 31.49, alvo: 30, hoje: "2026-11-24", ultimoDia: "2026-11-23", medir: medidor({ vAntes: 8, lAntes: 6, vDepois: 7, lDepois: 7.5 }) });
    expect(e.chave).toBe("subir");
    expect(e.passo).toBe(0.05);
  });
  it("lucro do dia < 85% → voltar pro preço de antes", () => {
    const e = estadoOtimizar({ ot: ot(sub), atual: 31.49, alvo: 30, hoje: "2026-11-24", ultimoDia: "2026-11-23", medir: medidor({ vAntes: 8, lAntes: 6, vDepois: 5, lDepois: 7.5 }) });
    expect(e.chave).toBe("voltar");
    expect(e.novo).toBe(30);
  });
  it("meio (85–100%): espera até 14 dias, depois 'trabalha menos e ganha quase igual'", () => {
    const m = medidor({ vAntes: 4, lAntes: 6, vDepois: 3.1, lDepois: 7.5 }); // 23,25/24 = 97%, vendas −22%
    expect(estadoOtimizar({ ot: ot(sub), atual: 31.49, alvo: 30, hoje: "2026-11-24", ultimoDia: "2026-11-23", medir: m }).chave).toBe("medindo");
    expect(estadoOtimizar({ ot: ot(sub), atual: 31.49, alvo: 30, hoje: "2026-11-30", ultimoDia: "2026-11-29", medir: m }).chave).toBe("menos-trabalho");
  });
  it("emergência: prejuízo depois do Ads a partir do 3º dia → voltar já", () => {
    const e = estadoOtimizar({ ot: ot(sub), atual: 31.49, alvo: 30, hoje: "2026-11-19", ultimoDia: "2026-11-18", medir: medidor({ vAntes: 8, lAntes: 6, vDepois: 1, lDepois: 7.5, ads: 0 }) });
    expect(e.chave).toBe("voltar-ja");
  });
  it("depois de voltar: preço bom e 30 dias sem sugerir subir", () => {
    const o = otimizarDepois(ot(sub), { tipo: "voltar", de: 31.49, para: 30, hoje: "2026-11-24" });
    expect(o.precoBom).toBe(30);
    const e = estadoOtimizar({ ot: o, atual: 30, alvo: 30, hoje: "2026-11-25", ultimoDia: "2026-11-24", medir: medidor({ vAntes: 8, lAntes: 6, vDepois: 8, lDepois: 6 }) });
    expect(e.chave).toBe("parado");
  });
});

// Otimizar preço: variação do mesmo anúncio sobe no mesmo % do avulso (18/11/2026)
import { precoVariacaoAcima } from "../src/lib/rampaAnuncio.js";
describe("Variação acima do alvo", () => {
  it("avulso +5% → kit 2 salvo a R$ 19,90 vai a R$ 20,90", () => {
    const r = precoVariacaoAcima({ alvo: 19.9, fator: 31.49 / 29.99, separado: 2 * 31.49 });
    expect(r.preco).toBe(20.9);
    expect(r.economia).toBeGreaterThan(0.66);
  });
  it("nunca abaixo do salvo", () => {
    expect(precoVariacaoAcima({ alvo: 19.9, fator: 0.9, separado: 40 }).preco).toBe(19.9);
  });
});

import { previaDoPasso } from "../src/lib/otimizarPreco.js";
describe("Otimizar — prévia do passo por item", () => {
  it("junta antes e depois pelo item, riscado fixo e promo mudando", () => {
    const antes = [{ itemId: "p:1", nome: "Avulso", real: 10.49, original: 15, promo: 30, clientePaga: 10.5, lucro: 3, riscadoFixo: true }, { itemId: "v:2", nome: "Kit 2", real: 18.9, original: 27, promo: 30, clientePaga: 18.9, lucro: 7 }];
    const depois = [{ itemId: "p:1", nome: "Avulso", real: 10.99, original: 15, promo: 26, clientePaga: 11.1, lucro: 3.4, riscadoFixo: true }, { itemId: "v:2", nome: "Kit 2", real: 19.85, original: 27, promo: 26, clientePaga: 19.98, lucro: 7.7 }];
    const p = previaDoPasso(antes, depois);
    expect(p).toHaveLength(2);
    expect(p[0]).toMatchObject({ de: 10.49, para: 10.99, promoDe: 30, promoPara: 26, fixo: true, lucroPara: 3.4 });
    expect(p[1].pct).toBeCloseTo(0.05, 2);
  });
});

import { precoAtraente } from "../src/lib/precoAtraente.js";
import { anuncioMudou } from "../src/lib/escada.js";
describe("Preço que atrai + preço da promoção digitado (20/11/2026)", () => {
  it("+5% do anúncio da Árvore vai pros finais ,49/,90", () => {
    expect(precoAtraente(17.9 * 1.05, { acima: 17.9 })).toBe(18.9);
    expect(precoAtraente(22.9 * 1.05, { acima: 22.9 })).toBe(23.9);
    expect(precoAtraente(29.9 * 1.05, { acima: 29.9 })).toBe(31.49);
    expect(precoAtraente(34.9 * 1.05, { acima: 34.9 })).toBe(36.49);
    expect(precoAtraente(39.9 * 1.05, { acima: 39.9 })).toBe(41.9);
  });
  it("não passa da dezena à toa e sempre sobe/desce de verdade", () => {
    expect(precoAtraente(40.4)).toBe(39.9);
    expect(precoAtraente(18.0, { acima: 17.9 })).toBe(18.49);
    expect(precoAtraente(17.5, { abaixo: 17.9 })).toBe(17.49);
  });
  it("cliente paga exatamente o preço digitado; % é só informação", () => {
    const a = anuncioNoRiscado(18.9, 24.25);
    expect(a.clientePaga).toBe(18.9);
    expect(a.promo).toBe(22);
  });
  it("↻ só quando o preço da promoção muda (linha antiga pelo % inteiro não conta)", () => {
    const antiga = { preco_original: 24.25, promo: 22, cliente_paga: 18.92 };
    expect(anuncioMudou(antiga, { original: 24.25, promo: 22, clientePaga: 18.9 })).toBe(false);
    const nova = { preco_original: 24.25, promo: 22, cliente_paga: 18.9 };
    expect(anuncioMudou(nova, { original: 24.25, promo: 22, clientePaga: 19.0 })).toBe(true);
  });
});

import { livreXLucro } from "../src/lib/dinheiroResumo.js";
describe("Dinheiro → livre no caixa × lucro (20/11/2026)", () => {
  it("livre = lucro + dinheiro colocado + contas pagas do bolso + diferença de tempo", () => {
    const p = livreXLucro({ livre: 391.58, payoff: { doBolso: 500, retiradas: 0, pagouBolso: 120 }, lucroAcumulado: -38 });
    expect(p.colocado).toBe(500);
    expect(p.doBolso).toBe(120);
    expect(p.tempo).toBeCloseTo(391.58 + 38 - 500 - 120, 2);
  });
});

import { sugestaoSaque } from "../src/lib/dinheiroResumo.js";
import { despesasFixasDoMes } from "../src/lib/resumoLoja.js";
describe("Dinheiro em 3 abas (20/11/2026)", () => {
  const cart = [
    { id: "loja", plataforma: false, saldo: 167.21 },
    { id: "shopee", nome: "Shopee", plataforma: true, saldo: 409.94, liberado: 312.1, extrato: { n: 1 } },
  ];
  it("banco cobre as contas da semana = não precisa sacar", () => {
    const l = [{ id: 1, tipo: "saida", categoria: "energia", valor: 45.9, data_prevista: "2026-11-24" }];
    expect(sugestaoSaque({ carteiras: cart, lancamentos: l, hoje: "2026-11-20" }).estado).toBe("ok");
  });
  it("banco não cobre = sacar a diferença do liberado", () => {
    const l = [{ id: 1, tipo: "saida", categoria: "outros", valor: 200, data_prevista: "2026-11-24" }];
    const s = sugestaoSaque({ carteiras: cart, lancamentos: l, hoje: "2026-11-20" });
    expect(s.estado).toBe("sacar");
    expect(s.saque).toMatchObject({ id: "shopee", valor: 32.79 });
  });
  it("contas fixas do mês contam as parcelas (fora filamento e impressora)", () => {
    const l = [
      { tipo: "saida", recorrencia: "mensal", categoria: "energia", valor: 30, data_prevista: "2026-01-10" },
      { tipo: "saida", parcela_grupo: "a", categoria: "outros", valor: 50, data_prevista: "2026-11-15" },
      { tipo: "saida", parcela_grupo: "b", categoria: "filamento", valor: 13.5, data_prevista: "2026-11-19" },
      { tipo: "saida", parcela_grupo: "c", categoria: "equipamento", valor: 200, data_prevista: "2026-11-05" },
      { tipo: "saida", parcela_grupo: "a", categoria: "outros", valor: 50, data_prevista: "2026-12-15" },
    ];
    expect(despesasFixasDoMes(l, "2026-11").total).toBe(80);
  });
});

import { giroFuturo, partesDoTotal as partesGiro } from "../src/lib/dinheiroResumo.js";
describe("capital de giro (giroFuturo)", () => {
  const item = { id: "p:1", produtoId: "1", custoProducao: 3, embalagem: 1 };
  const pedidos = [
    { valido: true, item, q: 10, data: "2026-11-10" },
    { valido: true, item, q: 5, data: "2026-11-15" },
    { valido: false, item, q: 99, data: "2026-11-15" },
  ];
  it("material das próximas 14 dias pelo ritmo e Ads menos o saldo", () => {
    // loja com pedidos desde 10/11 → 11 dias de base; 15 un. × R$4 = 60 → 60/11 × 14
    const g = giroFuturo({ pedidos, produtos: [], itens: [], materiais: [], hoje: "2026-11-20", ads: { gastoDia: 10, saldo: 50 } });
    expect(g.diasBase).toBe(11);
    expect(g.material).toBeCloseTo((60 / 11) * 14, 1);
    expect(g.ads).toBe(90);
    const d = partesGiro({ total: 500, repor: { material: { falta: 20 }, revenda: { falta: 0 } }, contas: { contas: 100, impostos: 0 }, giro: g });
    expect(d.livreSemGiro).toBe(380);
    expect(d.comprometido).toBeCloseTo(120 + g.material + 90, 1);
    expect(d.livre).toBeCloseTo(500 - d.comprometido, 1);
  });
  it("saldo de Ads que cobre o período não pede nada", () => {
    expect(giroFuturo({ pedidos, hoje: "2026-11-20", ads: { gastoDia: 5, saldo: 200 } }).ads).toBe(0);
  });
});

import { suspeitaLimitado, estadoLimitado, estDoLimitado, estadoVolta, estDaVolta, avDaVolta, mudancaNaJanela } from "../src/lib/anuncioLimitado.js";
describe("anúncio limitado pela plataforma", () => {
  // Ads de R$ 10/dia gastando cheio até 17/11 e quase nada depois (Kit de Natal).
  const periodo = {
    inicio: "2026-11-10",
    parcial: {
      ate: "2026-11-21",
      gasto: 72,
      historico: [
        { ate: "2026-11-13", gasto: 40 },
        { ate: "2026-11-15", gasto: 59 },
        { ate: "2026-11-17", gasto: 69 },
        { ate: "2026-11-19", gasto: 70 },
      ],
    },
  };
  it("desconfia quando o Ads para de gastar e conta as devoluções", () => {
    const s = suspeitaLimitado({ periodo, orcamento: 10, devolucoes: 2, hoje: "2026-11-22" });
    expect(s.desde).toBe("2026-11-18");
    expect(s.ads.dias).toBe(4);
    expect(s.texto).toMatch(/2 devoluções/);
  });
  it("não desconfia de Ads que sempre gastou pouco", () => {
    const fraco = { inicio: "2026-11-10", parcial: { ate: "2026-11-21", gasto: 12, historico: [{ ate: "2026-11-15", gasto: 6 }] } };
    expect(suspeitaLimitado({ periodo: fraco, orcamento: 10, hoje: "2026-11-22" })).toBeNull();
  });
  it("impressões pela metade também levantam a suspeita", () => {
    const funis = [{ de: "2026-11-01", ate: "2026-11-07", impressoes: 2100 }, { de: "2026-11-08", ate: "2026-11-14", impressoes: 700 }];
    expect(suspeitaLimitado({ funis, hoje: "2026-11-22" }).impressoes.depois).toBe(100);
  });
  it("marcado: pergunta a cada 7 dias e põe a rampa em espera", () => {
    const cfg = { "g:1|c": { desde: "2026-11-18" } };
    expect(estadoLimitado({ cfg, chave: "g:1|c", hoje: "2026-11-22" }).conferir).toBe(false);
    expect(estadoLimitado({ cfg, chave: "g:1|c", hoje: "2026-11-25" }).conferir).toBe(true);
    const est = estDoLimitado({ sugestao: { chave: "voltar" } }, cfg["g:1|c"]);
    expect(est.sugestao.chave).toBe("segurar");
    // "Não, é outra coisa": não pergunta por 14 dias
    const s = { desde: "2026-11-18", texto: "x" };
    expect(estadoLimitado({ cfg: { _nao: { "g:1|c": { em: "2026-11-20" } } }, chave: "g:1|c", hoje: "2026-11-22", suspeita: s })).toBeNull();
  });
});

import { degrausDoTicket, minimosDoTicket, metaTicketDoMes } from "../src/lib/metaTicket.js";
describe("meta de ticket do mês", () => {
  it("degraus +10/+20/+35% de R$ 5 em 5", () => {
    expect(degrausDoTicket(30).map((d) => d.valor)).toEqual([35, 40, 45]);
    expect(degrausDoTicket(34).map((d) => d.valor)).toEqual([40, 45, 50]);
    expect(minimosDoTicket(degrausDoTicket(30))).toEqual([34.9, 39.9, 44.9, 49.9]);
  });
  it("base = mês que fechou; congela a partir do dia 7; andamento do mês", () => {
    const linhas = [];
    for (let i = 0; i < 25; i++) linhas.push({ valido: true, pedido: `o${i}`, data: `2026-10-${String((i % 28) + 1).padStart(2, "0")}`, pago: 30, lucro: 9, q: 1 });
    for (let i = 0; i < 4; i++) linhas.push({ valido: true, pedido: `n${i}`, data: "2026-11-05", pago: 33, lucro: 10, q: 1 });
    const m = metaTicketDoMes({ linhas, mes: "2026-11", hoje: "2026-11-22" });
    expect(m.base).toBe(30);
    expect(m.degraus[0].valor).toBe(35);
    expect(m.atual.ticket).toBe(33);
    expect(m.atual.falta).toBe(2);
    expect(m.congelar.degraus).toEqual([35, 40, 45]);
    // retrato guardado: não muda mais, mesmo se os pedidos mudarem
    const g = metaTicketDoMes({ linhas: [], mes: "2026-11", hoje: "2026-11-22", guardados: { "2026-11": m.congelar } });
    expect(g.degraus[0].valor).toBe(35);
    expect(g.congelar).toBeNull();
  });
});

import { porAnuncio, adsPorAnuncio, sugerirConsultorias } from "../src/lib/consultor.js";
describe("consultor por anúncio (28/11/2026)", () => {
  const an = (p) => (p.item?.id === "k:a" || p.item?.id === "k:b" ? { tipo: "grupo", id: "G" } : null);
  const linha = (id, data, q = 1) => ({ valido: true, pedido: `${id}${data}${q}`, data, q, pago: 30, lucro: 5, canal_id: "c1", item: { id, nome: id === "k:a" ? "Letreiro + Suporte" : "Letreiro + Tigela" } });
  const pedidos = [];
  for (let i = 0; i < 6; i++) pedidos.push(linha("k:a", "2026-11-05"));
  for (let i = 0; i < 7; i++) pedidos.push(linha("k:b", "2026-11-06"));
  pedidos.push(linha("k:a", "2026-11-20"), linha("k:a", "2026-11-21"));
  it("soma as opções num anúncio só, com a quebra por opção", () => {
    const g = porAnuncio(pedidos, "2026-11-01", "2026-11-14", { anuncioDoPedido: an });
    expect(g).toHaveLength(1);
    expect(g[0].chave).toBe("g:G");
    expect(g[0].unidades).toBe(13);
  });
  const base = { pedidos, hoje: "2026-11-28", anuncioDoPedido: an };
  const linhaG = (limitado) => ({ linhas: [{ chave: "grupo|G|c1", tipo: "grupo", id: "G", item: { nome: "Anúncio: Conjunto de Natal" }, canal: { id: "c1", nome: "Shopee" }, periodos: [], semanas: [], limitado }] });
  it("queda vira UMA proposta do anúncio", () => {
    const c = sugerirConsultorias({ ...base, linhasAds: linhaG(null) }).filter((x) => String(x.chave).startsWith("queda|") && !x.oculta);
    expect(c.map((x) => x.chave)).toEqual(["queda|g:G"]);
    expect(c[0].viu).toMatch(/Letreiro \+ Tigela 7 → 0/);
  });
  it("anúncio limitado não vira proposta (só explica no pacote)", () => {
    const c = sugerirConsultorias({ ...base, linhasAds: linhaG({ ativo: { desde: "2026-11-20" } }) });
    expect(c.filter((x) => String(x.chave).startsWith("queda|") && !x.oculta)).toHaveLength(0);
    expect(c.find((x) => x.chave === "queda|k:b").motivoFora).toMatch(/limitado/);
  });
  it("suspeita vira pergunta", () => {
    const c = sugerirConsultorias({ ...base, linhasAds: linhaG({ suspeita: { desde: "2026-11-18", texto: "o Ads quase não gasta" } }) });
    expect(c.find((x) => x.tipo === "pergunta")?.chave).toBe("limitado?|g:G|2026-11-18");
  });
  it("Ads por anúncio: o que sobrou depois do Ads, no prejuízo primeiro", () => {
    const linhasAds = { linhas: [
      { chave: "produto|x|c", tipo: "produto", id: "x", item: { nome: "Chaveiro" }, canal: { nome: "Shopee" }, lucro: 4, periodos: [{ inicio: "2026-11-01", parcial: { ate: "2026-11-27", gasto: 40, vendas: 5 } }], semanas: [] },
      { chave: "produto|y|c", tipo: "produto", id: "y", item: { nome: "Suporte" }, canal: { nome: "Shopee" }, lucro: 10, periodos: [{ inicio: "2026-11-01", parcial: { ate: "2026-11-27", gasto: 20, vendas: 5 } }], semanas: [] },
    ] };
    const l = adsPorAnuncio({ linhasAds, de: "2026-10-30", ate: "2026-11-28" });
    expect(l[0].nome).toBe("Chaveiro");
    expect(l[0].sobrou).toBeLessThan(0);
    expect(l[1].sobrou).toBeGreaterThan(0);
  });
});

// Cupom de recuperação de carrinho (29/11/2026): pedido com desconto do pedido ≈ % do cupom = usou.
import { resultadoCupom, cupomAmbiguo } from "../src/lib/cupomRecuperacao.js";
describe("cupom de recuperação", () => {
  const lin = (pedido, data, bruto, descPed, extra = {}) => ({ pedido, data, canal_id: "s", valido: true, quantidade: 1, valor_unitario: bruto, desconto_item: 0, desconto_pedido: descPed, pago: bruto - descPed, recebe: bruto - descPed - 3, imposto: 0, custo: 4, ...extra });
  const linhas = [
    lin("A", "2026-11-29", 30, 2.1), // 7% → usou
    lin("B", "2026-11-30", 25, 1.25), // 5% (cupom ativo) → não
    lin("C", "2026-12-01", 15.9, 1.11), // 7% → usou
    lin("D", "2026-12-02", 20, 1.4), // 7% mas fora da validade
    lin("E", "2026-11-25", 20, 0), // antes
    lin("F", "2026-11-26", 20, 0, { canal_id: "t" }), // outro canal
  ];
  const cupom = { canalId: "s", pct: 0.07, de: "2026-11-29", ate: "2026-12-01", qtd: 10 };
  it("conta só os pedidos de ~7% dentro da validade e do canal", () => {
    const r = resultadoCupom({ linhas, cupom, hoje: "2026-12-02", ultimoDia: "2026-12-02" });
    expect(r.usos).toBe(2);
    expect(r.qtd).toBe(10);
    expect(r.estado).toBe("encerrado");
    expect(r.desconto).toBeCloseTo(3.21, 2);
    expect(r.durante.pedidos).toBe(3);
    expect(r.antes.pedidos).toBe(1);
  });
  it("sem pedidos importados dos dias = sem cobertura", () => {
    const r = resultadoCupom({ linhas, cupom, hoje: "2026-11-29", ultimoDia: "2026-11-28" });
    expect(r.cobreAte).toBeNull();
    expect(r.usos).toBe(0);
    expect(r.estado).toBe("andamento");
  });
  it("avisa quando o % é igual a um cupom ativo", () => {
    expect(cupomAmbiguo(0.05, [{ tipo: "pct", valor: 5, minimo: 20 }])).toBeTruthy();
    expect(cupomAmbiguo(0.07, [{ tipo: "pct", valor: 2, minimo: 5 }, { tipo: "pct", valor: 5, minimo: 20 }])).toBeNull();
  });
});

// Ciclo do Ads (29/11/2026): pausar no dia escolhido e religar os mesmos.
import { estadoCiclo, datasDoCiclo, relatorioCiclo, configCiclo } from "../src/lib/cicloAds.js";
describe("ciclo do Ads", () => {
  const per = (id, extra = {}) => ({ id, inicio: "2026-11-01", ajustes: [], ...extra });
  const linhas = [
    { chave: "a", item: { nome: "A" }, canal: { nome: "Shopee" }, periodos: [per("p1")] },
    { chave: "b", item: { nome: "B" }, canal: { nome: "Shopee" }, periodos: [per("p2"), per("t", { tipo: "teste" })] },
  ];
  const lig = (p) => !p.motivo_fim;
  const cfg = { ativo: true, pausarDia: 20, religarDia: 1 };
  it("ligou depois do dia 20: só pausa no mês seguinte", () => {
    const e = estadoCiclo({ ...cfg, desde: "2026-11-29" }, "2026-11-29", linhas, lig);
    expect(e.fase).toBe("ligado");
    expect(e.proximo.pausar).toBe("2026-12-20");
  });
  it("datas: pausa no dia 20, religa no dia 1º do mês seguinte; dezembro trocado", () => {
    expect(datasDoCiclo(configCiclo(cfg), "2026-11")).toMatchObject({ pausar: "2026-11-20", religar: "2026-12-01" });
    expect(datasDoCiclo(configCiclo({ ...cfg, meses: { "2026-12": { pausar: "2026-12-15", religar: "2027-01-01" } } }), "2026-12").pausar).toBe("2026-12-15");
  });
  it("antes do dia 20 = ligado; no dia 20 = pausar (sem o teste)", () => {
    expect(estadoCiclo(cfg, "2026-11-10", linhas, lig).fase).toBe("ligado");
    const e = estadoCiclo(cfg, "2026-11-20", linhas, lig);
    expect(e.fase).toBe("pausar");
    expect(e.aPausar.map((x) => x.periodo.id)).toEqual(["p1", "p2"]);
  });
  it("tudo pausado = pausado; no dia 1º = religar os mesmos; religados = ligado", () => {
    const pausados = { p1: { data: "2026-11-20", nome: "A" }, p2: { data: "2026-11-20", nome: "B" } };
    const pz = (p) => ({ ...p, ajustes: [{ tipo: "pausa", data: "2026-11-20", motivo: "ciclo do Ads" }] });
    const ls = linhas.map((l) => ({ ...l, periodos: l.periodos.map((p) => (p.tipo ? p : pz(p))) }));
    const c2 = { ...cfg, rodadas: { "2026-11": { pausados, religados: {} } } };
    expect(estadoCiclo(c2, "2026-11-25", ls, lig).fase).toBe("pausado");
    const r = estadoCiclo(c2, "2026-12-01", ls, lig);
    expect(r.fase).toBe("religar");
    expect(r.faltaReligar).toHaveLength(2);
    const c3 = { ...cfg, rodadas: { "2026-11": { pausados, religados: { p1: "2026-12-01", p2: "2026-12-01" } } } };
    expect(estadoCiclo(c3, "2026-12-01", ls, lig).fase).toBe("ligado");
  });
  it("relatório por dia: ligado × pausado", () => {
    const c = { ...cfg, rodadas: { "2026-11": { pausados: { p1: { data: "2026-11-20" } }, religados: { p1: "2026-12-01" } } } };
    const r = relatorioCiclo(c, "2026-11", "2026-12-05", (de) => ({ pedidos: de === "2026-11-01" ? 38 : 11, vendas: 0, lucro: 0, ads: 0 }));
    expect(r.ligado.dias).toBe(19);
    expect(r.pausado.dias).toBe(11);
    expect(r.ligado.pedidos).toBe(2);
    expect(r.pausado.pedidos).toBe(1);
  });
});

// Afiliados da Shopee (29/11/2026): relatório de conversão real (nomes trocados).
import { interpretarConversoesAfiliado, juntarConversoes, despesasPorPedido, resultadoAfiliadosReal } from "../src/lib/afiliadosShopee.js";
describe("afiliados — relatório de conversão da Shopee", () => {
  const cab = "ID do pedido,Status do Pedido,Status verificado,Horário do pedido,Período de Conclusão do Pedido,Tempo de conclusão da conversão,ID do Produto,Nome do Produto,ID do modelo,Categoria Global L1,Categoria Global L2,Categoria Global L3,ID da Promoção,Preço(R$),Qtd,Nome do afiliado,Nome de usuário do afiliado,RM vinculada,Id de atribuição da comissão,Campanha do parceiro,Tipo de Campanha,Valor da Compra(R$),Valor do reembolso(R$),Tipo de Pedido,Comissão do item da marca(R$),Comissão do item da marca para o Afiliado(R$),Taxa de Comissão do item da marca para o Afiliado,Comissão do item da marca para a RM(R$),Taxa de Comissão do item da marca para a RM,Comissão do pedido da marca(R$),Comissão do pedido da marca para o Afiliado(R$),Comissão do pedido da marca para a RM(R$),Notas do item,Canal,% da taxa de serviço de Afiliados do Vendedor,Taxa de serviço de Afiliados do Vendedor(R$),despesas(R$),Estado de dedução,Método de dedução,Período de cobrança da comissão";
  const lin = (ped, st, data, preco, compra, tipo, com, pct, serv, desp) =>
    `${ped},${st},Válido,${data} 10:00:00,,,58220392459,Coleção de Natal,179420840754,Casa,Festa,,,${preco},1,Afiliada A,afiliada_a,,1,,Campanha Aberta do Vendedor,${compra},0,${tipo},${com},${com},"${pct}",0,0%,${com},${com},0,,Instagram,14%,${serv},${desp},Deduzido(a),Ordem de Custódia,`;
  const csv1 = [cab, lin("P1", "Concluído(a)", "2026-11-17", 52.9, 46.85, "Ordem indireta", 0.5622, "1,2%", 0.07871, 0.64), lin("P2", "Pendente", "2026-11-25", 39.9, 37.9, "Pedido direto", 1.516, "4%", 0.21224, 1.73)].join("\n");
  it("lê o arquivo: status, direto/indireto, taxa e despesas", () => {
    const r = interpretarConversoesAfiliado(csv1);
    expect(r.ok).toBe(true);
    expect(r.linhas).toHaveLength(2);
    expect(r.linhas[0]).toMatchObject({ pedido: "P1", status: "concluido", direto: false, compra: 46.85, despesas: 0.64, afiliado: "afiliada_a", origem: "Instagram" });
    expect(r.linhas[0].taxa).toBeCloseTo(0.012, 4);
    expect(r.linhas[1]).toMatchObject({ status: "pendente", direto: true });
    expect(interpretarConversoesAfiliado("a,b\n1,2").ok).toBe(false);
  });
  it("o envio mais novo atualiza o pendente; despesas por pedido", () => {
    const a = interpretarConversoesAfiliado(csv1).linhas;
    const b = interpretarConversoesAfiliado([cab, lin("P2", "Concluído(a)", "2026-11-25", 39.9, 37.9, "Pedido direto", 1.516, "4%", 0.21224, 1.73)].join("\n")).linhas;
    const imps = [
      { relatorio: "shopee:afiliados", ok: true, criado_em: "2026-11-29T10:00:00Z", dados: { linhas: a } },
      { relatorio: "shopee:afiliados", ok: true, criado_em: "2026-12-02T10:00:00Z", dados: { linhas: b } },
    ];
    const j = juntarConversoes(imps);
    expect(j).toHaveLength(2);
    expect(j.find((x) => x.pedido === "P2").status).toBe("concluido");
    const m = despesasPorPedido(j);
    expect(m.get("P1")).toBe(0.64);
    expect(m.get("P2")).toBe(1.73);
  });
  it("resultado: só concluídos contam, lucro antes × depois pelo pedido da Olist", () => {
    const conv = interpretarConversoesAfiliado(csv1).linhas;
    const pedidos = [{ pedido: "O1", ordem_compra: "P1", valido: true, pago: 46.85, lucro: 9.36, afiliado: 0.64, q: 1, id_item: "p:x", item: { id: "p:x", nome: "Coleção" } }];
    const r = resultadoAfiliadosReal({ conversoes: conv, pedidos });
    expect(r.resumo.concluidos).toBe(1);
    expect(r.resumo.pendentes).toBe(1);
    expect(r.resumo.despesas).toBe(0.64);
    expect(r.resumo.lucroAntes).toBe(10);
    expect(r.resumo.lucroDepois).toBe(9.36);
    expect(r.porAnuncio[0]).toMatchObject({ nome: "Coleção", pedidos: 1 });
  });
});
describe("afiliados — desconto no pedido", () => {
  it("a comissão sai do repasse e do lucro, rateada pelos itens do pedido", async () => {
    const { enriquecer } = await import("../src/lib/pedidos.js");
    const itens = [{ id: "p:a", custoTotal: 5, peso: 0 }, { id: "p:b", custoTotal: 5, peso: 0 }];
    const ped = [
      { pedido: "O1", ordem_compra: "P1", item_tipo: "produto", item_id: "a", quantidade: 1, valor_unitario: 30, situacao: "Entregue" },
      { pedido: "O1", ordem_compra: "P1", item_tipo: "produto", item_id: "b", quantidade: 1, valor_unitario: 10, situacao: "Entregue" },
    ];
    const ls = enriquecer(ped, { itens, canais: [], afiliados: new Map([["P1", 2]]) });
    expect(ls[0].afiliado).toBeCloseTo(1.5, 6);
    expect(ls[1].afiliado).toBeCloseTo(0.5, 6);
    expect(ls[0].lucro).toBeCloseTo(30 - 5 - 1.5, 6);
    expect(ls[0].recebe).toBeCloseTo(28.5, 6);
  });
});

// Teste de 15 dias respondido pelo relatório de afiliados (29/11/2026).
import { estadoTeste } from "../src/lib/comissaoLoja.js";
import { contaAfiliadosNoPeriodo, coberturaAfiliados } from "../src/lib/afiliadosShopee.js";
describe("teste de comissão pelo relatório", () => {
  const t = { pct: 0.04, inicio: "2026-11-01" };
  const auto = (agora, antes, ateRel = "2026-11-20") => ({ ateRel, conta: (de) => (de === "2026-11-01" ? agora : antes) });
  it("antes dos 15 dias = andamento; relatório não cobre = importar", () => {
    expect(estadoTeste(t, "2026-11-10", 6, 15, auto({ pedidos: 1, lucro: 5 }, { pedidos: 0, lucro: 0 })).estado).toBe("andamento");
    const e = estadoTeste(t, "2026-11-20", 6, 15, auto({ pedidos: 0, lucro: 0 }, { pedidos: 0, lucro: 0 }, "2026-11-10"));
    expect(e.estado).toBe("importar");
    expect(e.ate).toBe("2026-11-15");
  });
  it("sem venda = sobe 1 ponto se couber; no máximo = manter", () => {
    expect(estadoTeste(t, "2026-11-20", 6, 15, auto({ pedidos: 0, lucro: 0 }, { pedidos: 0, lucro: 0 }))).toMatchObject({ estado: "subir", motivo: "sem-venda", proximo: 5 });
    expect(estadoTeste(t, "2026-11-20", 4, 15, auto({ pedidos: 0, lucro: 0 }, { pedidos: 0, lucro: 0 })).estado).toBe("maximo");
  });
  it("com venda: sobe só se o lucro cresceu 10%; senão manter", () => {
    expect(estadoTeste(t, "2026-11-20", 6, 15, auto({ pedidos: 5, lucro: 60 }, { pedidos: 4, lucro: 50 }))).toMatchObject({ estado: "subir", motivo: "vendeu-mais" });
    expect(estadoTeste(t, "2026-11-20", 6, 15, auto({ pedidos: 5, lucro: 52 }, { pedidos: 4, lucro: 50 }))).toMatchObject({ estado: "mantido", motivo: "nao-melhorou" });
    expect(estadoTeste({ ...t, resposta: "manter" }, "2026-11-20", 6, 15, auto({ pedidos: 0, lucro: 0 }, { pedidos: 0, lucro: 0 })).estado).toBe("mantido");
  });
  it("conta pedidos de afiliado do anúncio e cobertura do relatório", () => {
    const conv = [
      { pedido: "P1", status: "concluido", data: "2026-11-05", compra: 30 },
      { pedido: "P2", status: "pendente", data: "2026-11-06", compra: 20 },
      { pedido: "P3", status: "cancelado", data: "2026-11-07", compra: 20 },
    ];
    const ped = [
      { ordem_compra: "P1", valido: true, lucro: 8, item: { produtoId: "a" }, id_item: "p:a" },
      { ordem_compra: "P2", valido: true, lucro: 5, item: { produtoId: "b" }, id_item: "p:b" },
    ];
    expect(contaAfiliadosNoPeriodo({ conversoes: conv, pedidos: ped, de: "2026-11-01", ate: "2026-11-15" })).toMatchObject({ pedidos: 2, lucro: 13 });
    expect(contaAfiliadosNoPeriodo({ conversoes: conv, pedidos: ped, de: "2026-11-01", ate: "2026-11-15", alvo: { tipo: "produto", id: "a" } })).toMatchObject({ pedidos: 1, lucro: 8 });
    expect(coberturaAfiliados([{ relatorio: "shopee:afiliados", ok: true, periodo_ate: "2026-11-23", criado_em: "2026-11-29T14:21:00Z" }])).toBe("2026-11-28");
  });
});

import { custoMudouNoAnuncio, diferencasCadastro, mudancasDesde, registrarAlteracao, filamentoDe } from "../src/lib/alteracoesCusto.js";
describe("custo mudou + o que mudou no cadastro", () => {
  it("troca PLA → PETG vira mudança de filamento; preço/nome não contam", () => {
    const antes = { nome: "Chaveiro", material_nome: "PLA", producao_detalhe: { materialNome: "PLA", tempo: 40 }, pecas_por_impressao: 10, frete_padrao: 0 };
    const depois = { ...antes, nome: "Chaveiro X", material_nome: "PETG", producao_detalhe: { materialNome: "PETG", tempo: 40 } };
    const m = diferencasCadastro(antes, depois);
    expect(m).toEqual([{ campo: "filamento", rotulo: "filamento", de: "PLA", para: "PETG" }]);
    expect(filamentoDe({ producao_detalhe: { impressao: "varias", mesas: [{ materialNome: "PLA" }, { materialNome: "PETG" }] } })).toBe("PLA + PETG");
  });
  it("junta as mudanças desde a data do preço salvo (1ª 'de', última 'para')", () => {
    let log = registrarAlteracao({}, "p1", { data: "2026-11-20", mudancas: [{ campo: "filamento", rotulo: "filamento", de: "PLA", para: "PLA Silk" }] });
    log = registrarAlteracao(log, "p1", { data: "2026-11-29", mudancas: [{ campo: "filamento", rotulo: "filamento", de: "PLA Silk", para: "PETG" }] });
    expect(mudancasDesde(log, "p1", "2026-11-15").map((x) => `${x.de}→${x.para}`)).toEqual(["PLA→PETG"]);
    expect(mudancasDesde(log, "p1", "2026-11-25").map((x) => `${x.de}→${x.para}`)).toEqual(["PLA Silk→PETG"]);
  });
  it("custo caiu R$ 0,40 → lucro +R$ 0,40; visto esconde", () => {
    const itens = [{ id: "p:p1" }];
    const precoDe = () => ({ preco: 12, custo_salvo: 3.2, lucro: 6.1, atualizado_em: "2026-11-15" });
    const c = custoMudouNoAnuncio({ itens, canalId: "c", precoDe, custoDe: () => 2.8 });
    expect(c.dCusto).toBeCloseTo(-0.4);
    expect(c.dLucro).toBeCloseTo(0.4);
    expect(c.desde).toBe("2026-11-15");
    expect(custoMudouNoAnuncio({ itens, canalId: "c", precoDe, custoDe: () => 2.8, visto: { "p:p1|c": 2.8 } })).toBeNull();
    expect(custoMudouNoAnuncio({ itens, canalId: "c", precoDe, custoDe: () => 3.22 })).toBeNull();
  });
});

import { periodoAfiliados } from "../src/lib/afiliadosShopee.js";
describe("período do próximo envio de afiliados", () => {
  it("1º envio = últimos 30 dias; depois começa no pendente mais antigo", () => {
    expect(periodoAfiliados([], "2026-11-30")).toMatchObject({ nunca: true, de: "2026-10-31", ate: "2026-11-29" });
    const imp = [{ relatorio: "shopee:afiliados", ok: true, criado_em: "2026-11-24T15:00:00Z", periodo_ate: "2026-11-23", dados: { linhas: [{ chave: "A|1", pedido: "A", status: "pendente", data: "2026-11-18" }, { chave: "B|1", pedido: "B", status: "concluido", data: "2026-11-05" }] } }];
    const p = periodoAfiliados(imp, "2026-11-30");
    expect(p.de).toBe("2026-11-18");
    expect(p.ate).toBe("2026-11-29");
    expect(p.pendentes).toBe(1);
    const sem = periodoAfiliados([{ ...imp[0], dados: { linhas: [imp[0].dados.linhas[1]] } }], "2026-11-30");
    expect(sem.de).toBe("2026-11-24");
  });
});

describe("afiliados em dia com pendente", () => {
  it("enviado até ontem com pendente = em dia (não amarelo)", () => {
    const imp = [{ relatorio: "shopee:afiliados", ok: true, criado_em: "2026-11-30T15:00:00Z", periodo_ate: "2026-11-27", dados: { linhas: [{ chave: "A|1", pedido: "A", status: "pendente", data: "2026-11-21" }] } }];
    const p = periodoAfiliados(imp, "2026-11-30");
    expect(p.emDia).toBe(true);
    expect(p.de).toBe("2026-11-21");
  });
});

import { anuncioSePaga, combinarPrecoEAds, suspeitoDaPiora } from "../src/lib/precoEAds.js";
describe("preço × Ads juntos", () => {
  it("teto: anúncio que se paga passa (retorno ≥ 1,3 e sobrou/dia não caindo)", () => {
    const medir = (de) => (de >= "2026-11-23" ? { un: 10, lucro: 100, ads: 40 } : { un: 9, lucro: 90, ads: 35 });
    expect(anuncioSePaga({ retorno: 1.6, medir, ultimoDia: "2026-11-29" }).ok).toBe(true);
    expect(anuncioSePaga({ retorno: 1.2, medir, ultimoDia: "2026-11-29" }).ok).toBe(false);
    const caindo = (de) => (de >= "2026-11-23" ? { lucro: 60, ads: 40 } : { lucro: 100, ads: 30 });
    expect(anuncioSePaga({ retorno: 1.6, medir: caindo, ultimoDia: "2026-11-29" }).ok).toBe(false);
  });
  it("os dois pedem subir + 15 vendas = juntos; preço voltando = Ads espera", () => {
    const av = { chave: "aumentar", titulo: "Aumentar: orçamento R$ 18,00/dia", novoOrcamento: 18, novaMeta: 8 };
    const e = { chave: "subir", acao: "subir", novo: 42.49, passo: 0.08, med: { vendas: 17, data: "2026-11-20" } };
    expect(combinarPrecoEAds({ av, estado: e, periodo: { ajustes: [] } }).juntos.novoOrcamento).toBe(18);
    expect(combinarPrecoEAds({ av, estado: { ...e, med: { vendas: 9, data: "2026-11-20" } }, periodo: { ajustes: [] } }).juntos).toBeNull();
    expect(combinarPrecoEAds({ av, estado: { chave: "voltar", med: { data: "2026-11-20" } }, periodo: { ajustes: [] } }).av.chave).toBe("esperar-preco");
  });
  it("piorou depois da subida junta: vendas mantidas = volta o Ads primeiro", () => {
    expect(suspeitoDaPiora({ vendasRazao: 0.8 })).toBe("preco");
    expect(suspeitoDaPiora({ vendasRazao: 1 })).toBe("ads");
    const periodo = { orcamento_diario: 15, meta_roas: 6.7, ajustes: [{ data: "2026-11-21", orcamento: 18, meta: 8 }] };
    const c = combinarPrecoEAds({ av: { chave: "manter", titulo: "x" }, estado: { chave: "voltar", med: { data: "2026-11-20", vendasRazao: 1.02 } }, periodo });
    expect(c.av.chave).toBe("voltar-efeito");
    expect(c.av.novoOrcamento).toBe(15);
    expect(c.estado.chave).toBe("aguardar");
  });
});

describe("Otimizar pra quem vende pouco mas sempre", () => {
  it("11 vendas em 14 dias já entra (passo +5%)", () => {
    const medir = (de, ate) => ({ un: de >= "2026-11-23" ? 6 : de >= "2026-11-16" ? (ate >= "2026-11-23" ? 11 : 5) : 20, lucro: 50, ads: 0 });
    const d = decisaoInicial({ atual: 10.9, medir, hoje: "2026-11-30", ultimoDia: "2026-11-29" });
    expect(d.v14).toBe(11);
    expect(d.devagar).toBe(true);
    expect(d.pode).toBe(true);
    expect(d.passo).toBe(0.05);
  });
});

import { sobraPorVenda, sobraNaEspera } from "../src/lib/sobraVenda.js";
describe("sobra por venda depois de todo o Ads", () => {
  it("Chaveiro: 1 un. lucro 2,10 − Ads 1,60 = 0,50 (positivo = sem aviso, mesmo abaixo do mínimo)", () => {
    const porItem = [{ id: "p:1", nome: "1 un.", vendas: 18, lucro: 37.8 }, { id: "v:2", nome: "Kit 2", vendas: 4, lucro: 21.2 }, { id: "v:3", nome: "Kit 3", vendas: 2, lucro: 15.8 }];
    const s = sobraPorVenda({ porItem, principalId: "p:1", ads: { proprio: 0, gmv: 38.4 }, minimo: 1.5 });
    expect(s.adsVenda).toBe(1.6);
    expect(s.sobra).toBe(0.5);
    expect(s.estado).toBe("ok");
    expect(s.total.sobra).toBeCloseTo(1.52, 2);
    expect(sobraPorVenda({ porItem, principalId: "p:1", ads: { proprio: 0, gmv: 60 }, minimo: 1.5 }).estado).toBe("resolver");
    expect(sobraPorVenda({ porItem, principalId: "p:1", ads: {}, minimo: 1.5 }).estado).toBe("ok"); // sem Ads: o aviso de preço cuida
  });
  it("vermelho espera o Ads (aprendizado, limitado) e não repete aviso do próprio Ads", () => {
    const porItem = [{ id: "p:1", nome: "1 un.", vendas: 18, lucro: 37.8 }];
    const s = sobraPorVenda({ porItem, principalId: "p:1", ads: { proprio: 60, gmv: 0 }, minimo: 1.5 });
    expect(s.estado).toBe("resolver");
    expect(sobraNaEspera(s, { chave: "aprendendo", estado: "decisao" }).estado).toBe("ok");
    expect(sobraNaEspera(s, { chave: "manter", estado: "ok" }, true).estado).toBe("ok"); // limitado/voltando
    expect(sobraNaEspera(s, { chave: "pausar", estado: "resolver" }).estado).toBe("ok"); // o Ads já avisa
    expect(sobraNaEspera(s, { chave: "manter", estado: "ok" }).estado).toBe("resolver");
  });
});

describe("Quem já vende pra você (afiliados)", () => {
  it("conta pedidos por afiliado, marca quem vale convidar e quem já é parceiro", async () => {
    const { afiliadosQueVendem, avisoConvidarAfiliados } = await import("../src/lib/afiliadosShopee.js");
    const conv = [];
    const pedidos = [];
    const add = (pedido, afiliado, data, status = "concluido", lucro = 8) => {
      conv.push({ chave: pedido, pedido, afiliado, data, status, compra: 30, despesas: 1.4, direto: true, origem: "Instagram", produto: "Kit", qtd: 1 });
      pedidos.push({ ordem_compra: pedido, valido: true, pago: 30, lucro, q: 1, id_item: "p:kit", item: { nome: "Kit Presépio" } });
    };
    add("A1", "fulana", "2026-11-25");
    add("A2", "fulana", "2026-11-20");
    add("A3", "fulana", "2026-11-10");
    add("A5", "fulana", "2026-11-08");
    add("A6", "fulana", "2026-11-05");
    // margem baixa: 5 pedidos, mas lucro 2 em 30 (6,7%) < margem mínima 15%
    for (const n of [1, 2, 3, 4, 5]) add(`M${n}`, "magro", `2026-11-2${n}`, "concluido", 2);
    add("A4", "fulana", "2026-11-29", "pendente");
    add("B1", "beltrano", "2026-11-26");
    add("C1", "ciclano", "2026-11-01");
    add("C2", "ciclano", "2026-11-02");
    add("C3", "ciclano", "2026-11-03");
    const lista = afiliadosQueVendem({ conversoes: conv, pedidos, parceiros: [{ nome: "@Ciclano" }], hoje: "2026-12-01" });
    const f = lista.find((x) => x.afiliado === "fulana");
    expect(f.concluidos).toBe(5);
    expect(f.pendentes).toBe(1);
    expect(f.lucroDepois).toBe(40);
    expect(f.vale).toBe(true);
    expect(f.produtos[0].nome).toBe("Kit Presépio");
    expect(lista.find((x) => x.afiliado === "beltrano").vale).toBe(false);
    expect(lista.find((x) => x.afiliado === "magro").vale).toBe(false);
    const c = lista.find((x) => x.afiliado === "ciclano");
    expect(c.parceiro).toBeTruthy();
    expect(c.vale).toBe(false);
    expect(lista[0].afiliado).toBe("fulana");
    const av = avisoConvidarAfiliados(lista);
    expect(av.titulo).toMatch(/@fulana/);
    expect(av.grupo).toBe("oportunidade");
  });
});

describe("Voltando ao normal depois do anúncio limitado", () => {
  // antes da limitação (14 dias antes de 01/11): 2 vendas/dia
  const x = { desde: "2026-11-01", fim: "2026-12-04" };
  const medirCom = (depoisDia) => (de, ate) => {
    const n = Math.round((new Date(`${ate}T12:00:00`) - new Date(`${de}T12:00:00`)) / 864e5) + 1;
    return { un: (de < "2026-11-01" ? 2 : depoisDia) * n };
  };
  it("no dia do clique: voltando, dia 1 de 7, Ads em espera menos a emergência", () => {
    const v = estadoVolta({ x, hoje: "2026-12-04", ultimoDia: "2026-12-03", medir: medirCom(0) });
    expect(v.fase).toBe("voltando");
    expect(v.titulo).toBe("Voltando ao normal · dia 1 de 7");
    expect(avDaVolta({ ativo: {}, estado: "atencao", titulo: "Reduzir" }, v).chave).toBe("voltando");
    expect(avDaVolta({ ativo: {}, estado: "resolver", titulo: "Ads no prejuízo" }, v).chave).toBeUndefined();
  });
  it("7º dia com ≥ 75% do antes = liberado; abaixo espera até o 14º", () => {
    expect(estadoVolta({ x, hoje: "2026-12-11", ultimoDia: "2026-12-10", medir: medirCom(1.6) }).fase).toBe("liberado");
    const v = estadoVolta({ x, hoje: "2026-12-11", ultimoDia: "2026-12-10", medir: medirCom(1) });
    expect(v.fase).toBe("voltando");
    expect(v.titulo).toBe("Voltando ao normal · dia 8 de 14");
    expect(estadoVolta({ x, hoje: "2026-12-18", ultimoDia: "2026-12-17", medir: medirCom(1.2) }).fase).toBe("liberado");
    expect(estadoVolta({ x, hoje: "2026-12-18", ultimoDia: "2026-12-17", medir: medirCom(0.6) }).fase).toBe("nao-voltou");
  });
  it("Rampa: 7 dias tudo em espera, até o 14º só o que manda descer", () => {
    const est = (chave) => ({ sugestao: { chave } });
    expect(estDaVolta(est("subir"), x, "2026-12-06").sugestao.chave).toBe("segurar");
    expect(estDaVolta(est("subir"), x, "2026-12-12").sugestao.chave).toBe("subir");
    expect(estDaVolta(est("voltar"), x, "2026-12-12").sugestao.chave).toBe("segurar");
    expect(estDaVolta(est("voltar"), x, "2026-12-19").sugestao.chave).toBe("voltar");
  });
  it("mudança feita na janela limitada não ganha veredito", () => {
    expect(mudancaNaJanela("2026-11-20", x)).toBe(true);
    expect(mudancaNaJanela("2026-12-05", x)).toBe(false);
  });
});

import { compararFilamentos, lerTempo, avisoFilamento } from "../src/lib/filamentoHora.js";
describe("PLA × PETG pelo tempo de impressora", () => {
  // 21 chaveiros/lote; PLA 5h30, PETG 9h; ~120 g por lote (PLA R$95/kg, PETG R$60/kg)
  const opcoes = [
    { id: "pla", nome: "PLA", atual: true, minutos: 330, materialPeca: (0.12 * 95) / 21 },
    { id: "petg", nome: "PETG", minutos: 540, materialPeca: (0.12 * 60) / 21 },
  ];
  it("lê o tempo como o Gustavo digita", () => {
    expect(lerTempo("5h30")).toBe(330);
    expect(lerTempo("9h")).toBe(540);
    expect(lerTempo("5:30")).toBe(330);
    expect(lerTempo("5,5")).toBe(330);
  });
  it("farm com folga: o PETG mais barato rende mais", () => {
    const c = compararFilamentos({ opcoes, minutosBase: 330, pecasLote: 21, custoHora: 0.4, uso: 0.5, lucroHora: 15, pecasMes: 210 });
    expect(c.melhor.nome).toBe("PETG");
    expect(c.lotada).toBe(false);
    expect(c.ganhoMes).toBeGreaterThan(20);
    expect(avisoFilamento({ produto: { id: "x", nome: "Chaveiro" }, comp: c }).titulo).toContain("PETG");
  });
  it("farm lotada: as horas a mais pesam e o PLA rende mais", () => {
    const c = compararFilamentos({ opcoes, minutosBase: 330, pecasLote: 21, custoHora: 0.4, uso: 0.9, lucroHora: 15, pecasMes: 210 });
    expect(c.melhor.nome).toBe("PLA");
    expect(avisoFilamento({ produto: { id: "x", nome: "Chaveiro" }, comp: c })).toBeNull();
  });
});

import { emPecas } from "../src/lib/pedidos.js";
describe("XYZ em peças (variação e kit somam no produto)", () => {
  const p = { id: "p:ch", nome: "Chaveiro" };
  const leao = { id: "p:le", nome: "Leão" };
  const letr = { id: "p:lt", nome: "Letreiro" };
  const itens = [p, leao, letr, { id: "v:k3", produtoId: "ch", quantidade: 3 }, { id: "k:kl", componentes: [{ produtoId: "le", quantidade: 1 }, { produtoId: "lt", quantidade: 1 }] }];
  it("10 kits de 3 + 50 avulsos = 80 chaveiros; kit Leão abre nas 2 peças", () => {
    const ls = emPecas(
      [
        { valido: true, item: itens[3], id_item: "v:k3", q: 10, pago: 300, lucro: 60 },
        { valido: true, item: p, id_item: "p:ch", q: 50, pago: 500, lucro: 100 },
        { valido: true, item: itens[4], id_item: "k:kl", q: 1, pago: 40, lucro: 10 },
      ],
      { itens }
    );
    expect(ls.filter((l) => l.id_item === "p:ch").reduce((t, l) => t + l.q, 0)).toBe(80);
    expect(ls.filter((l) => l.id_item === "p:le")[0].lucro).toBe(5);
    expect(ls.filter((l) => l.id_item === "p:lt")[0].q).toBe(1);
  });
});

import { xyzPorCor } from "../src/lib/estoqueCor.js";
describe("XYZ por cor", () => {
  it("reparte o manter pela venda de cada cor; cor sem venda = sob pedido", () => {
    const semanas = ["2026-10-12", "2026-10-19", "2026-10-26", "2026-11-02", "2026-11-09", "2026-11-16", "2026-11-23", "2026-11-30"];
    const ls = [
      ...Array.from({ length: 6 }, () => ({ valido: true, data: "2026-11-10", q: 3, cor: "Preto" })),
      ...Array.from({ length: 2 }, () => ({ valido: true, data: "2026-11-10", q: 3, cor: "Vermelho" })),
      { valido: true, data: "2026-11-11", q: 2, cor: null },
    ];
    const r = xyzPorCor({ x: { linhas: ls, manter: 20, reimprimir: 6, porDia: 0.4 }, cores: [{ nome: "Preto" }, { nome: "Vermelho" }, { nome: "Branco" }], semanas, semanaAtual: "2026-12-07", diasAtual: 1 });
    const preto = r.cores.find((c) => c.cor === "Preto");
    expect(preto.parte).toBe(0.75);
    expect(preto.manter).toBe(15);
    expect(r.cores.find((c) => c.cor === "Branco").sobPedido).toBe(true);
    expect(r.semCor).toBe(2);
  });
});

import { capacidadeDaFarm } from "../src/lib/capacidadeFarm.js";
describe("Hora de mais uma impressora", () => {
  it("farm passando da capacidade: perde R$ e se paga", () => {
    const produtos = [{ id: "a", pecas_por_impressao: 1, producao_detalhe: { tempo: 60 } }]; // 1 h por peça
    const item = { id: "p:a" };
    const pedidos = [];
    for (let d = 1; d <= 60; d++) {
      const dt = new Date(Date.UTC(2026, 9, 6 + d)).toISOString().slice(0, 10);
      pedidos.push({ valido: true, item, data: dt, q: d > 30 ? 10 : 6, pago: 100, lucro: 40, recebe: 100, taxas: 0, imposto: 0, custo: 0 });
    }
    const c = capacidadeDaFarm({ pedidos, produtos, impressoras: [{ ativa: true, valor_pago: 2500 }], farmConfig: { horas_dia_operacao: 8 }, hoje: "2026-12-05", preco: 2500 });
    expect(c.uso).toBeGreaterThan(1);
    expect(c.perdeHojeMes).toBeGreaterThan(0);
    expect(c.pagaEm).toBeGreaterThan(0);
    expect(c.aviso).toBe(true);
  });
});

// Etiquetas com SKU (05/12/2026)
import { etiquetasDoPdf, itensDoExportShopee, montarEtiquetas, listaSeparacao, linhasDaFaixa } from "../src/lib/etiquetas.js";
describe("etiquetas e separação", () => {
  const pg = { largura: 595, altura: 842, itens: [
    { t: "DESTINATÁRIO", x: 8.6, y: 3.3 }, { t: "Pedido:", x: 14, y: 80 }, { t: "261202RWSKTR4E", x: 51, y: 80 }, { t: "BR261240951460K", x: 60, y: 270 },
    { t: "DESTINATÁRIO", x: 306, y: 3.3 }, { t: "Pedido:", x: 311, y: 80 }, { t: "261203UAMYTHG8", x: 348, y: 80 },
    { t: "DESTINATÁRIO", x: 8.6, y: 424 }, { t: "Pedido:", x: 14, y: 501 }, { t: "261202TDQ9T8U2", x: 51, y: 501 },
  ] };
  it("acha cada etiqueta no quarto da folha A4 e o nº do pedido", () => {
    const e = etiquetasDoPdf([pg]);
    expect(e.map((x) => x.pedido)).toEqual(["261202RWSKTR4E", "261203UAMYTHG8", "261202TDQ9T8U2"]);
    expect(e[1].caixa).toEqual({ x: 297.5, y: 0, w: 297.5, h: 421 });
    expect(e[0].rastreio).toBe("BR261240951460K");
  });
  it("monta os itens pelo exportado da Shopee e soma as peças", () => {
    const cab = ["ID do pedido", "Status do pedido", "Nº de referência do SKU principal", "Nome do Produto", "Número de referência SKU", "Nome da variação", "Quantidade", "Nome do destinatário"];
    const r = itensDoExportShopee([cab, ["261202RWSKTR4E", "A Enviar", "CH-OC", "Chaveiro", "CH-OC-BP", "Branco e Preto,1 Unidade", "2", "Fulana"], ["261203UAMYTHG8", "A Enviar", "CH-OC", "Chaveiro", "CH-OC-3-PB", "Preto e Branco,3 Unidades", "1", "X"], ["999", "Cancelado", "", "", "Z", "", "1", ""]]);
    expect(r.pedidos).toBe(2);
    const cat = [{ id: "p:1", sku: "CH-OC", nome: "Chaveiro Ore e Confie", pecas: 1 }, { id: "v:2", sku: "CH-OC-3", nome: "Chaveiro Kit 3", pecas: 3 }];
    const m = montarEtiquetas(etiquetasDoPdf([pg]), [r.mapa], cat);
    expect(m.etiquetas[0].linhas[0]).toMatchObject({ qtd: 2, sku: "CH-OC-BP", nome: "Chaveiro Ore e Confie · Branco e Preto", pecas: 2 });
    expect(m.etiquetas[1].pecas).toBe(3);
    expect(m.naoAchados).toEqual(["261202TDQ9T8U2"]);
    const l = listaSeparacao(m.etiquetas);
    expect(l.pecas).toBe(5);
    expect(linhasDaFaixa(m.etiquetas[0]).pecas).toBe("2 peças");
    expect(linhasDaFaixa(m.etiquetas[2]).aviso).toBe("Verificar itens");
  });
  it("pedido com muitos itens mostra o resto na lista", () => {
    const lin = (n) => Array.from({ length: n }, (_, i) => ({ qtd: 1, sku: `S${i}`, nome: "n", pecas: 1 }));
    expect(linhasDaFaixa({ pedido: "X", achado: true, pecas: 5, linhas: lin(5) }).linhas.length).toBe(5);
    expect(linhasDaFaixa({ pedido: "X", achado: true, pecas: 5, linhas: lin(5) }).resto).toBe("");
    const f = linhasDaFaixa({ pedido: "X", achado: true, pecas: 7, linhas: lin(7) });
    expect(f.linhas.length).toBe(5);
    expect(f.resto).toBe("+ 2 itens — ver lista");
  });
});

import { etiquetasParaApagar, pedidosQueSairam, conferidoDe, etiquetaDaGuardada } from "../src/lib/etiquetas.js";
import { ehSaiu } from "../src/lib/pedidos.js";
describe("expedição — guardadas 7 dias", () => {
  it("apaga o pedido enviado e o guardado há mais de 7 dias; pronto pra envio fica", () => {
    const sairam = pedidosQueSairam([{ ordem_compra: "A1", situacao: "Enviado" }, { ordem_compra: "B2", situacao: "Pronto para envio" }], ehSaiu);
    const g = [
      { id: 1, pedido: "A1", criado_em: "2026-12-04" },
      { id: 2, pedido: "B2", criado_em: "2026-12-04" },
      { id: 3, pedido: "C3", criado_em: "2026-11-27" },
      { id: 4, pedido: "D4", criado_em: "2026-11-28" },
    ];
    expect(etiquetasParaApagar(g, sairam, "2026-12-05")).toEqual([{ id: 1, pedido: "A1", motivo: "enviado" }, { id: 3, pedido: "C3", motivo: "7 dias" }]);
  });
  it("conferência e reimpressão", () => {
    const sh = new Map([["A1", [{}]]]);
    const ap = new Map([["B2", [{}]]]);
    expect(conferidoDe({ pedido: "A1" }, sh, ap)).toBe("shopee");
    expect(conferidoDe({ pedido: "B2" }, sh, ap)).toBe("app");
    expect(conferidoDe({ pedido: "C3" }, sh, ap)).toBe(null);
    expect(etiquetaDaGuardada({ pedido: "A1", itens: [{ qtd: 2, sku: "X", nome: "n", pecas: 2 }], pecas: 2 })).toMatchObject({ achado: true, pecas: 2 });
  });
});

import { conferenciaOlist, situacoesDoApp, etapaOlist, gruposPorPrazo } from "../src/lib/etiquetas.js";
describe("expedição — travas, Olist e data limite", () => {
  const pg = { largura: 595, altura: 842, itens: [
    { t: "DESTINATÁRIO", x: 8.6, y: 3.3 }, { t: "Pedido:", x: 14, y: 80 }, { t: "A1AAAAAAAAAAAA", x: 51, y: 80 }, { t: "BR111111111111A", x: 60, y: 270 },
    { t: "DESTINATÁRIO", x: 306, y: 3.3 }, { t: "Pedido:", x: 311, y: 80 }, { t: "B2BBBBBBBBBBBB", x: 348, y: 80 }, { t: "BR222222222222B", x: 360, y: 270 },
  ] };
  const cab = ["ID do pedido", "Status do pedido", "Número de rastreamento", "Data prevista de envio", "Nº de referência do SKU principal", "Nome do Produto", "Número de referência SKU", "Nome da variação", "Quantidade"];
  const sh = itensDoExportShopee([cab, ["A1AAAAAAAAAAAA", "A Enviar", "BR111111111111A", "2026-12-08 23:59", "X", "x", "S1", "", "1"], ["B2BBBBBBBBBBBB", "A Enviar", "BR999999999999Z", "2026-12-07 23:59", "Y", "y", "S2", "", "2"]]);
  it("lê rastreio e data limite, confere o rastreio e ordena pela data", () => {
    expect(sh.info.get("A1AAAAAAAAAAAA")).toMatchObject({ rastreio: "BR111111111111A", prazo: "2026-12-08" });
    const m = montarEtiquetas(etiquetasDoPdf([pg]), [sh.mapa], [], { info: sh.info });
    expect(m.etiquetas.map((e) => e.pedido)).toEqual(["B2BBBBBBBBBBBB", "A1AAAAAAAAAAAA"]);
    expect(m.etiquetas[1].rastreioConfere).toBe(true);
    expect(m.etiquetas[0].rastreioConfere).toBe(false);
    expect(m.bloqueios.map((e) => e.pedido)).toEqual(["B2BBBBBBBBBBBB"]);
    expect(linhasDaFaixa(m.etiquetas[0]).prazo).toBe("Desp. 07/12");
    expect(gruposPorPrazo(m.etiquetas).map((g) => g.prazo)).toEqual(["2026-12-07", "2026-12-08"]);
  });
  it("Shopee e Olist com itens diferentes = verificar itens, sem imprimir os itens", () => {
    const app = new Map([["A1AAAAAAAAAAAA", [{ sku: "S1", qtd: 2 }]]]);
    const m = montarEtiquetas(etiquetasDoPdf([pg]), [sh.mapa, app], [], { info: sh.info });
    const e = m.etiquetas.find((x) => x.pedido === "A1AAAAAAAAAAAA");
    expect(e.divergente).toBe(true);
    expect(linhasDaFaixa(e)).toMatchObject({ aviso: "Verificar itens", linhas: [] });
  });
  it("conferência com a Olist pela situação", () => {
    expect(etapaOlist("Faturado")).toBe("faturado");
    expect(etapaOlist("Preparando envio")).toBe("preparando");
    expect(etapaOlist("Pronto para envio")).toBe("pronto");
    const sit = situacoesDoApp([
      { ordem_compra: "A1AAAAAAAAAAAA", situacao: "Faturado", plataforma: "shopee" },
      { ordem_compra: "B2BBBBBBBBBBBB", situacao: "Pronto para envio", plataforma: "shopee" },
      { ordem_compra: "C3", situacao: "Faturado", plataforma: "shopee" },
      { ordem_compra: "D4", situacao: "Preparando envio", plataforma: "shopee" },
      { ordem_compra: "T5", situacao: "Faturado", plataforma: "tiktok" },
    ]);
    const m = montarEtiquetas(etiquetasDoPdf([pg]), [sh.mapa], []);
    const c = conferenciaOlist(m.etiquetas, sit, { shopeeInfo: new Map([["Z9", {}], ["A1AAAAAAAAAAAA", {}]]) });
    expect(c.faturados.sort()).toEqual(["A1AAAAAAAAAAAA", "C3"]);
    expect(c.faltamEtiqueta).toEqual(["C3"]);
    expect(c.reimpressao).toEqual(["B2BBBBBBBBBBBB"]);
    expect(c.notaPendente).toEqual(["D4"]);
    expect(c.shopeeForaOlist).toEqual(["Z9"]);
  });
  it("recorte com duas etiquetas = problema", () => {
    const dup = { largura: 595, altura: 842, itens: [{ t: "DESTINATÁRIO", x: 8, y: 3 }, { t: "Pedido:", x: 14, y: 80 }, { t: "A1AAAAAAAAAAAA", x: 51, y: 80 }, { t: "Pedido:", x: 14, y: 200 }, { t: "DESTINATÁRIO", x: 8, y: 150 }] };
    expect(etiquetasDoPdf([dup])[0].problema).toBe("mais de uma etiqueta no mesmo recorte");
  });
});

import { pendentesOlist } from "../src/lib/etiquetas.js";
describe("Expedição — o que a Olist diz que falta sair", () => {
  it("separa faturados e sem nota, conta por plataforma e marca os parados", () => {
    const sit = situacoesDoApp([
      { ordem_compra: "A", situacao: "Faturado", plataforma: "shopee", data: "2026-12-05" },
      { ordem_compra: "B", situacao: "Faturado", plataforma: "shopee", data: "2026-12-02" },
      { ordem_compra: "C", situacao: "Preparando envio", plataforma: "tiktok", data: "2026-12-04" },
      { ordem_compra: "D", situacao: "Pronto para envio", plataforma: "shopee", data: "2026-12-01" },
    ]);
    const r = pendentesOlist(sit, "2026-12-05");
    expect(r.faturados.map((x) => x.pedido)).toEqual(["B", "A"]);
    expect(r.preparando.map((x) => x.pedido)).toEqual(["C"]);
    expect(r.porPlataforma.shopee).toEqual({ faturados: 2, preparando: 0 });
    expect(r.parados.map((x) => x.pedido)).toEqual(["B"]);
  });
});

import { responderVinculo, vinculoFirme, ligarComVinculos, CONFIRMAR_VEZES } from "../src/lib/skuAprendido.js";
import { linhasDoPedido } from "../src/lib/etiquetas.js";
describe("SKU aprendido — é este produto?", () => {
  const itens = [
    { id: "p:1", sku: "CH-OC", nome: "Chaveiro Ore e Confie", pecas: 1 },
    { id: "v:2", sku: "CH-OC-BP", nome: "Chaveiro Branco e Preto", pecas: 1 },
    { id: "p:3", sku: "LEAO", nome: "Leão", pecas: 1 },
  ];
  it("pergunta até 3 respostas iguais; corrigir recomeça", () => {
    let m = responderVinculo({}, "ch-oc ch-oc-bp", "v:2", "2026-12-05");
    expect(m["CH-OC CH-OC-BP"].vezes).toBe(1);
    m = responderVinculo(m, "CH-OC CH-OC-BP", "v:2", "2026-12-06");
    expect(vinculoFirme(m["CH-OC CH-OC-BP"])).toBe(false);
    m = responderVinculo(m, "CH-OC CH-OC-BP", "v:2", "2026-12-07");
    expect(m["CH-OC CH-OC-BP"].vezes).toBe(CONFIRMAR_VEZES);
    expect(vinculoFirme(m["CH-OC CH-OC-BP"])).toBe(true);
    m = responderVinculo(m, "CH-OC CH-OC-BP", "p:3", "2026-12-08");
    expect(m["CH-OC CH-OC-BP"]).toMatchObject({ itemId: "p:3", vezes: 1 });
  });
  it("a resposta vale antes da regra do começo do SKU", () => {
    expect(ligarComVinculos("CH-OC-XX", itens, {}).id).toBe("p:1");
    expect(ligarComVinculos("CH-OC-XX", itens, { "CH-OC-XX": { itemId: "v:2", vezes: 1 } }).id).toBe("v:2");
  });
  it("na etiqueta: pergunta enquanto não confirmou 3 vezes", () => {
    const b = [{ sku: "CH-OC-XX", qtd: 1, nome: "Chaveiro", variacao: "" }];
    expect(linhasDoPedido(b, itens)[0]).toMatchObject({ itemId: "p:1", perguntar: true, aprendido: false });
    expect(linhasDoPedido(b, itens, { "CH-OC-XX": { itemId: "v:2", vezes: 1 } })[0]).toMatchObject({ itemId: "v:2", perguntar: true, aprendido: true });
    expect(linhasDoPedido(b, itens, { "CH-OC-XX": { itemId: "v:2", vezes: 3 } })[0]).toMatchObject({ itemId: "v:2", perguntar: false });
    expect(linhasDoPedido([{ sku: "CH-OC-BP", qtd: 1 }], itens)[0].perguntar).toBe(false);
  });
});

import { desfazerVinculo, respondidoEm } from "../src/lib/skuAprendido.js";
import { nomesQueNaoCabem, linhasDaFaixa as faixaDe } from "../src/lib/etiquetas.js";
describe("SKU aprendido — uma confirmação por pedido + texto curto", () => {
  it("o mesmo pedido não soma duas vezes; 3 pedidos diferentes firmam; desfazer volta", () => {
    let m = responderVinculo({}, "CH-OC-XX", "v:2", "2026-12-05", "P1");
    m = responderVinculo(m, "CH-OC-XX", "v:2", "2026-12-05", "P1");
    m = responderVinculo(m, "CH-OC-XX", "v:2", "2026-12-05", "P1");
    expect(m["CH-OC-XX"].vezes).toBe(1);
    expect(respondidoEm(m["CH-OC-XX"], "p1")).toBe(true);
    m = responderVinculo(m, "CH-OC-XX", "v:2", "2026-12-06", "P2");
    m = responderVinculo(m, "CH-OC-XX", "v:2", "2026-12-07", "P3");
    expect(vinculoFirme(m["CH-OC-XX"])).toBe(true);
    m = desfazerVinculo(m, "CH-OC-XX", "P3", "2026-12-07");
    expect(m["CH-OC-XX"].vezes).toBe(2);
    // trocou de produto e desfez = volta o de antes
    const t = responderVinculo(m, "CH-OC-XX", "p:3", "2026-12-08", "P4");
    expect(desfazerVinculo(t, "CH-OC-XX", "P4", "2026-12-08")["CH-OC-XX"].itemId).toBe("v:2");
  });
  it("linha confirmada neste pedido continua no quadro mesmo firme; a etiqueta usa o texto curto", () => {
    const itens = [{ id: "p:1", sku: "CH-OC", nome: "Chaveiro Ore e Confie", pecas: 1 }];
    const v = { "CH-OC-XX": { itemId: "p:1", vezes: 3, refs: ["P1", "P2", "P3"] } };
    const b = [{ sku: "CH-OC-XX", qtd: 1 }];
    expect(linhasDoPedido(b, itens, v, { pedido: "P3" })[0]).toMatchObject({ perguntar: true, confirmado: true });
    expect(linhasDoPedido(b, itens, v, { pedido: "P9" })[0].perguntar).toBe(false);
    const l = linhasDoPedido(b, itens, v, { pedido: "P9", curtos: { "p:1": "Chaveiro OC" } })[0];
    expect(faixaDe({ pedido: "P9", achado: true, pecas: 1, linhas: [l] }).linhas[0].nome).toBe("Chaveiro OC");
    expect(l.nome).toBe("Chaveiro Ore e Confie");
  });
  it("aponta o nome que não cabe na linha (medida de mentira: 3 pt por letra)", () => {
    const medir = (t) => String(t).length * 3;
    const curto = { itemId: "p:1", ligado: true, qtd: 1, pecas: 1, sku: "A-1", nome: "Curto" };
    const longo = { ...curto, itemId: "p:2", nome: "x".repeat(120) };
    const r = nomesQueNaoCabem([{ linhas: [curto, longo] }], medir);
    expect(r.map((x) => x.itemId)).toEqual(["p:2"]);
  });
});

// ---- 05/12/2026: estoque pela contagem, falhas pelas vendas, várias mesas ----
import { mesasPorUnidade, mesasPelasVendas, taxaPelasVendas } from "../src/lib/registroImpressao.js";
import { produzidoDesde, contagemPendente, segundaDe, ultimaContagem } from "../src/lib/revenda.js";
import { textoMesas, corrigirMudancas } from "../src/lib/alteracoesCusto.js";

describe("taxa de falha pelas vendas", () => {
  const oreConfie = { id: "oc", pecas_por_impressao: 60, producao_detalhe: { impressao: "varias", mesas: [{ nome: "Letras", rende: 60, leva: 1 }, { nome: "Chaveiro", rende: 24, leva: 1 }] } };
  const simples = { id: "s", pecas_por_impressao: 12, producao_detalhe: {} };
  it("mesas por unidade: uma mesa e várias mesas", () => {
    expect(mesasPorUnidade(simples)).toBeCloseTo(1 / 12);
    expect(mesasPorUnidade(oreConfie)).toBeCloseTo(1 / 60 + 1 / 24);
    expect(mesasPorUnidade({ origem: "revenda" })).toBeNull();
  });
  it("conta as mesas pelas vendas (variação × quantidade, kit pelas peças) e a taxa", () => {
    const pedidos = [
      { valido: true, data: "2026-12-06", q: 24, item: { id: "p:s" } },
      { valido: true, data: "2026-12-06", q: 6, item: { id: "v:x", produtoId: "s", quantidade: 2 } },
      { valido: true, data: "2026-12-04", q: 100, item: { id: "p:s" } }, // antes do início
      { valido: false, data: "2026-12-06", q: 100, item: { id: "p:s" } },
    ];
    const { mesas } = mesasPelasVendas({ pedidos, produtos: [simples], desde: "2026-12-05" });
    expect(mesas).toBeCloseTo(3); // 24 + 12 peças ÷ 12
    const regs = [{ status: "falha", criado_em: "2026-12-06T15:00:00Z" }, { status: "falha", criado_em: "2026-11-01T15:00:00Z" }];
    const t = taxaPelasVendas({ registros: regs, mesasEstimadas: 9, desde: "2026-12-05" });
    expect(t.falhas).toBe(1);
    expect(t.base).toBe(10);
    expect(t.taxa).toBeCloseTo(0.1);
    expect(t.coletando).toBe(false);
  });
  it("várias mesas: o lote equivalente é a rodada completa (24, não 60)", () => {
    const d = { impressao: "varias", mesas: [{ rende: 60, leva: 1, tempo: 300, comprimento: 30 }, { rende: 24, leva: 1, tempo: 240, comprimento: 20 }] };
    const r = derivarDet(d, 60);
    expect(r.pecas).toBe(24);
    expect(r.detalhe.tempo / r.pecas).toBeCloseTo(300 / 60 + 240 / 24);
    expect(textoMesas({ producao_detalhe: { impressao: "varias", mesas: [{ nome: "Letras", rende: 60 }, { nome: "Chaveiro", rende: 24 }] } })).toBe("Letras rende 60 + Chaveiro rende 24 → 24 por rodada");
    const m = corrigirMudancas([{ campo: "pecas", rotulo: "peças por mesa", de: "12", para: "60" }], { producao_detalhe: { impressao: "varias", mesas: [{ nome: "Letras", rende: 60 }, { nome: "Chaveiro", rende: 24 }] } });
    expect(m[0].de).toBe("1 mesa · 12 peças");
    expect(m[0].para).toContain("24 por rodada");
  });
});

describe("contagem da semana do estoque pronto", () => {
  it("produzido desde a última contagem = diferença + produção registrada depois", () => {
    const movs = [
      { tipo: "inventario", data: "2026-11-30", quantidade: 5 },
      { tipo: "producao", data: "2026-12-02", quantidade: 10 },
    ];
    expect(produzidoDesde({ movimentos: movs, desde: "2026-11-30", diferenca: 8 })).toBe(18);
    expect(produzidoDesde({ movimentos: movs, desde: null, diferenca: 8 })).toBeNull();
  });
  it("pede a contagem toda segunda", () => {
    expect(segundaDe("2026-12-05")).toBe("2026-11-30"); // sábado → segunda da semana
    const l = { fabricado: true, est: {}, produto: { id: "a", nome: "A" }, movimentos: [{ produto_id: "a", tipo: "inventario", data: "2026-11-28", quantidade: 1 }] };
    expect(ultimaContagem("a", { movimentos: l.movimentos })).toBe("2026-11-28");
    expect(contagemPendente({ linhas: [l], contagens: {}, hoje: "2026-12-05" }).length).toBe(1);
    expect(contagemPendente({ linhas: [l], contagens: { a: "2026-12-01" }, hoje: "2026-12-05" }).length).toBe(0);
    expect(contagemPendente({ linhas: [{ ...l, fabricado: false }], contagens: {}, hoje: "2026-12-05" }).length).toBe(0);
  });
});

// Venda passada congelada (v77, 07/12/2026): mudar o custo vale só daqui pra frente.
describe("venda congelada no dia em que entrou", () => {
  it("custo do cadastro subiu: a venda velha continua com o custo dela, a nova usa o de hoje", async () => {
    const { enriquecer, congeladoDaLinha } = await import("../src/lib/pedidos.js");
    const hojeCusto5 = [{ id: "p:a", custoTotal: 5, peso: 0 }];
    const venda = { id: "x1", pedido: "O1", item_tipo: "produto", item_id: "a", quantidade: 2, valor_unitario: 15, situacao: "Entregue" };
    const [viva] = enriquecer([venda], { itens: hojeCusto5, canais: [] });
    expect(viva.lucro).toBeCloseTo(20, 6);
    const c = congeladoDaLinha(viva, "2026-11-10");
    expect(c).toMatchObject({ itemId: "p:a", q: 2, custoUn: 5, lucro: 20 });
    // Gustavo trocou o filamento: o custo foi pra 8
    const custo8 = [{ id: "p:a", custoTotal: 8, peso: 0 }];
    const [velha, nova] = enriquecer([{ ...venda, congelado: c }, { ...venda, id: "x2" }], { itens: custo8, canais: [] });
    expect(velha.custo).toBe(10);
    expect(velha.lucro).toBe(20);
    expect(velha.congeladoOk).toBe(true);
    expect(nova.custo).toBe(16);
    expect(nova.lucro).toBeCloseTo(14, 6);
    // recalcular de propósito
    const [rec] = enriquecer([{ ...venda, congelado: c }], { itens: custo8, canais: [], semCongelar: true });
    expect(rec.custo).toBe(16);
  });
  it("congelado de OUTRO item (SKU religado) não vale", async () => {
    const { enriquecer } = await import("../src/lib/pedidos.js");
    const v = { pedido: "O1", item_tipo: "produto", item_id: "b", quantidade: 1, valor_unitario: 10, situacao: "Entregue", congelado: { itemId: "p:a", q: 1, pago: 10, custoUn: 1, lucro: 9, recebe: 10, imposto: 0 } };
    const [l] = enriquecer([v], { itens: [{ id: "p:b", custoTotal: 4, peso: 0 }], canais: [] });
    expect(l.custo).toBe(4);
    expect(l.congeladoOk).toBe(false);
  });
  it("partes do custo: máquina e reserva não saem do caixa", async () => {
    const { somarPartes } = await import("../src/lib/dinheiroResumo.js");
    const s = somarPartes([{ q: 2, partes: { material: 3, revenda: 0, energia: 0.2, maquina: 0.5, reserva: 0.3, frete: 0 } }, { q: 1, custo: 4, partes: null }]);
    expect(s).toMatchObject({ material: 6, maquina: 1, reserva: 0.6, energia: 0.4, semParte: 4 });
  });
});

describe("lucro da venda: uma conta só no app (07/12/2026)", () => {
  it("brinde de R$ 0 desconta o custo e bate com lucroDaLinha", async () => {
    const { enriquecer } = await import("../src/lib/pedidos.js");
    const { lucroDaLinha } = await import("../src/lib/resumoLoja.js");
    const canal = { id: "c1", tipo: "custom", nome: "Loja", imposto_pct: 0.06, custos_fixos_pct: 0 };
    const itens = [{ id: "p:a", custoTotal: 4, peso: 0 }];
    const ls = enriquecer(
      [
        { pedido: "O1", canal_id: "c1", item_tipo: "produto", item_id: "a", quantidade: 1, valor_unitario: 20, situacao: "Entregue" },
        { pedido: "O1", canal_id: "c1", item_tipo: "produto", item_id: "a", quantidade: 1, valor_unitario: 0, situacao: "Entregue" },
      ],
      { itens, canais: [canal] }
    );
    for (const l of ls) expect(l.lucro).toBeCloseTo(lucroDaLinha(l), 6);
    expect(ls[1].lucro).toBeCloseTo(-4, 6);
  });
});

describe("vendas lançadas só no Caixa entram no Estou ganhando? (07/12/2026)", () => {
  it("à mão entra; duplicada da semana importada fica fora", async () => {
    const { vendasSoNoCaixa } = await import("../src/lib/resumoLoja.js");
    const l = [
      { tipo: "entrada", categoria: "venda", valor: 50, data_realizada: "2026-11-10" },
      { tipo: "entrada", categoria: "encomenda", valor: 120, data_realizada: "2026-11-20", canal_id: "c9" },
      { tipo: "entrada", categoria: "venda", valor: 30, data_realizada: "2026-11-18", canal_id: "c1" },
      { tipo: "entrada", categoria: "venda", valor: 99, origem_import: "pedidos|shopee|2026-11-16", canal_id: "c1", data_realizada: "2026-11-21" },
      { tipo: "entrada", categoria: "aporte", valor: 500, data_realizada: "2026-11-05" },
    ];
    const r = vendasSoNoCaixa(l, "2026-11-01", "2026-11-30");
    expect(r.total).toBe(170);
    expect(r.itens.length).toBe(2);
  });
});

// Metas com medalhas (07/12/2026, prévia "Metas da loja")
describe("medalhas do mês", () => {
  it("base = média dos 3 últimos meses fechados; níveis +0/10/20/35% de 50 em 50", async () => {
    const { metaDasMedalhas, niveisDoRetrato } = await import("../src/lib/medalhas.js");
    const meses = [
      { mes: "2026-12", pago: 900 },
      { mes: "2026-11", pago: 5210, liquido: -38, depoisAds: 1200 },
      { mes: "2026-10", pago: 4480, liquido: 85, depoisAds: 1000 },
      { mes: "2026-09", pago: 3120, liquido: -120, depoisAds: 700 },
      { mes: "2026-08", pago: 9000, liquido: 500 },
    ];
    const r = metaDasMedalhas({ mes: "2026-12", meses });
    expect(r.base).toBeCloseTo(4270, 0);
    expect(niveisDoRetrato(r).map((n) => n.meta)).toEqual([4300, 4700, 5150, 5800]);
    expect(r.recorde).toBe(9000);
    expect(r.lucroMeta).toBe(0); // média negativa = sair do vermelho
    expect(metaDasMedalhas({ mes: "2026-12", meses: [{ mes: "2026-11", pago: 100 }] })).toBeNull();
  });
  it("semana sobe de nível quando bate a meta antes de domingo; medalha só vale com lucro", async () => {
    const { andamentoMedalhas } = await import("../src/lib/medalhas.js");
    const retrato = { mes: "2026-12", base: 3100, niveis: [{ k: "bronze", meta: 3100 }, { k: "prata", meta: 3410 }, { k: "ouro", meta: 3720 }, { k: "diamante", meta: 4185 }], recorde: 5000, margem: 0.2, mediaLucro: -10 };
    const vendasDia = new Map();
    for (let d = 1; d <= 6; d++) vendasDia.set(`2026-12-0${d}`, 100);
    vendasDia.set("2026-12-07", 400); // segunda: já passa a parte da semana do Bronze (700)?
    vendasDia.set("2026-12-08", 400);
    const a = andamentoMedalhas({ retrato, hoje: "2026-12-09", vendasDia, pesos: [1, 1, 1, 1, 1, 1, 1], liquido: -20, fixas: 0 });
    expect(a.feito).toBe(1400);
    expect(a.prox.k).toBe("bronze");
    expect(a.semana.feito).toBe(800);
    expect(a.semana.niv.k).toBe("ouro"); // 800 ≥ 770 (Prata da semana) → os dias que faltam valem o Ouro
    expect(a.lucro.valida).toBe(false);
    expect(a.sequencia.atual).toBe(8);
  });
});

import { diasComAds, vendasAMais, relatorioAds } from "../src/lib/relatorios.js";
describe("relatório de Ads — cruzamento (07/12/2026)", () => {
  it("dias com Ads tiram as pausas", () => {
    const d = diasComAds([{ inicio: "2026-11-01", fim: "2026-11-10", ajustes: [{ tipo: "pausa", data: "2026-11-03" }, { tipo: "volta", data: "2026-11-05" }] }], "2026-11-01", "2026-11-30");
    expect(d.size).toBe(8); // 1,2,5..10
    expect(d.has("2026-11-03")).toBe(false);
  });
  it("o Ads trouxe a mais = vendas com Ads − ritmo sem Ads", () => {
    const ped = [];
    for (let i = 1; i <= 31; i++) ped.push({ d: `2026-10-${String(i).padStart(2, "0")}`, q: 1 }); // 1/dia sem Ads
    for (let i = 1; i <= 10; i++) ped.push({ d: `2026-11-${String(i).padStart(2, "0")}`, q: 3 }); // 3/dia com Ads
    const dias = diasComAds([{ inicio: "2026-11-01", fim: "2026-11-10" }], "2026-08-01", "2026-11-10");
    const r = vendasAMais({ pedidosDoAnuncio: ped, diasAds: dias, de: "2026-11-01", ate: "2026-11-10", ultimoDia: "2026-11-10", vendasViaAds: 30 });
    expect(r.esperado).toBeCloseTo(10);
    expect(r.aMais).toBeCloseTo(20);
  });
  it("GMV Max não conta de novo a venda já dada ao Ads do anúncio", () => {
    const canal = { id: "c1", nome: "Shopee" };
    const it = { id: "p:a", nome: "A" };
    const pedidos = [
      { valido: true, canal_id: "c1", data: "2026-11-05", q: 10, lucro: 100, pago: 300, item: it },
      { valido: true, canal_id: "c1", data: "2026-11-06", q: 2, lucro: 20, pago: 60, item: { id: "p:b", nome: "B" } },
    ];
    const per = (vendas, gasto) => [{ inicio: "2026-11-01", parcial: { ate: "2026-11-06", gasto, vendas, cliques: 0 } }];
    const linhasAds = { linhas: [{ tipo: "produto", id: "a", item: it, canal, periodos: per(10, 50), semanas: [] }], lojaLinha: { tipo: "loja", nome: "GMV", canal, periodos: per(12, 10), semanas: [] } };
    const rel = relatorioAds({ linhasAds, hoje: "2026-12-07", pedidos, anuncioDoPedido: (p) => (p.item.id === "p:a" ? { tipo: "produto", id: "a" } : null) }, "2026-11");
    const tab = rel.blocos.find((b) => b.tipo === "tabela");
    const gmv = tab.linhas.find((l) => l[0].startsWith("GMV"));
    expect(gmv[3]).toContain("2"); // só as 2 vendas não creditadas (CSV 12)
    expect(gmv[5]).toMatch(/20,00/);
  });
});

import { acertoDeFalhas, reservaManutencao, taxaPorProduto } from "../src/lib/acertos.js";
import { cascataDoPeriodo as cascataAcerto } from "../src/lib/resumoLoja.js";
describe("acertos do custo (08/12/2026)", () => {
  const venda = (data, q, falhas, extra = {}) => ({ valido: true, data, q, pago: 20 * q, recebe: 15 * q, imposto: 0, custo: 5 * q, item: { id: "p:a" }, pedido: data + q, partes: { falhas, manut: 0.2, acab: 0.1, pv: 3 }, ...extra });
  const reg = [
    { status: "falha", criado_em: "2026-12-06T15:00:00Z", custo_lote_estimado: 10, falha_pct: 50, produto_id: "a" },
    { status: "falha", criado_em: "2026-12-01T15:00:00Z", custo_lote_estimado: 99, falha_pct: 100, produto_id: "a" }, // antes do início: fora
  ];
  it("reservado nas vendas − perdido nas falhas", () => {
    const r = acertoDeFalhas({ vendas: [venda("2026-12-06", 10, 0.3), venda("2026-12-02", 5, 0.3)], registros: reg, de: "2026-12-01", ate: "2026-12-31" });
    expect(r.reservado).toBe(3); // só as do dia 05/12 em diante
    expect(r.perdido).toBe(5);
    expect(r.acerto).toBe(-2);
  });
  it("mês todo antes do início = sem acerto", () => {
    expect(acertoDeFalhas({ vendas: [], registros: reg, de: "2026-11-01", ate: "2026-11-30" })).toBe(null);
  });
  it("entra no lucro bruto do total", () => {
    const c = cascataAcerto({ pedidos: [venda("2026-12-06", 10, 0.3)], linhasAds: { linhas: [], registrosImpressao: reg }, lancamentos: [], de: "2026-12-01", ate: "2026-12-31" });
    expect(c.total.acertoFalhas).toBe(-2);
    expect(c.total.lucroBruto).toBe(200 - 50 - 50 - 2);
  });
  it("manutenção: reservado × gasto no Caixa", () => {
    const r = reservaManutencao({ vendas: [venda("2026-12-06", 10, 0.3)], lancamentos: [{ tipo: "saida", categoria: "manutencao", valor: 1.5, data_realizada: "2026-12-07" }] });
    expect(r.manutencao.reservado).toBe(2);
    expect(r.manutencao.sobra).toBe(0.5);
    expect(r.acabamento.reservado).toBe(1);
  });
  it("falha por produto acima da reserva", () => {
    const produtos = [{ id: "a", nome: "A", pecas_por_impressao: 1, producao_detalhe: { falhasPct: 15 } }];
    const pedidos = Array.from({ length: 20 }, () => ({ valido: true, data: "2026-12-06", q: 1, item: { id: "p:a" } }));
    const regs = Array.from({ length: 5 }, () => ({ status: "falha", criado_em: "2026-12-07T15:00:00Z", produto_id: "a", custo_lote_estimado: 2 }));
    const [x] = taxaPorProduto({ registros: regs, pedidos, produtos, hoje: "2026-12-10" });
    expect(x.taxaPct).toBe(20);
    expect(x.estado).toBe("acima");
  });
  it("falhas espaçadas só avisam se passar muito da reserva", () => {
    const produtos = [{ id: "a", nome: "A", pecas_por_impressao: 1, producao_detalhe: { falhasPct: 15 } }];
    const pedidos = Array.from({ length: 20 }, () => ({ valido: true, data: "2026-12-06", q: 1, item: { id: "p:a" } }));
    const datas = ["2026-12-06", "2026-12-20", "2027-01-20", "2027-01-30"];
    const regs = datas.map((d) => ({ status: "falha", criado_em: `${d}T15:00:00Z`, produto_id: "a", custo_lote_estimado: 2 }));
    // 4 falhas em 24 mesas = 16,7% (pouco acima de 15%); só 2 nos últimos 30 dias → não avisa
    const [x] = taxaPorProduto({ registros: regs, pedidos, produtos, hoje: "2027-02-01" });
    expect(x.falhas30).toBe(2);
    expect(x.estado).toBe("ok");
  });
});

import { repassesDoExtrato, conferenciaRepasse } from "../src/lib/repasseReal.js";
import { enriquecer as enriquecerRep } from "../src/lib/pedidos.js";
describe("repasse real da Shopee pelo extrato (08/12/2026)", () => {
  const canal = { id: "c1", tipo: "shopee", nome: "Shopee" };
  const itens = [{ id: "p:a", custoTotal: 5, peso: 100 }];
  const ped = (o) => ({ pedido: "1", ordem_compra: o, item_tipo: "produto", item_id: "a", quantidade: 1, valor_unitario: 20, canal_id: "c1", situacao: "Entregue", data: "2026-12-06" });
  it("extrato soma por pedido, sem saque", () => {
    const m = repassesDoExtrato([
      { plataforma: "shopee", pedido: "X1", valor: 12.5, tipo: "Renda do pedido" },
      { plataforma: "shopee", pedido: "X1", valor: -0.5, tipo: "Ajuste" },
      { plataforma: "shopee", pedido: null, valor: -30, tipo: "Saque" },
      { plataforma: "tiktok", pedido: "X1", valor: 99, tipo: "Renda" },
    ]);
    expect(m.get("X1")).toBe(12);
    expect(m.size).toBe(1);
  });
  it("repasse real substitui o estimado e não desconta o afiliado 2×", () => {
    const r = enriquecerRep([ped("X1")], { itens, canais: [canal], afiliados: new Map([["X1", 1]]), repasses: new Map([["X1", 12]]) })[0];
    expect(r.repasseReal).toBe(true);
    expect(r.recebe).toBe(12);
    expect(r.lucro).toBeCloseTo(12 - 5 - r.imposto, 2);
    const c = conferenciaRepasse([r]);
    expect(c.pedidos).toBe(1);
    expect(c.taxaReal).toBeCloseTo(20 - 12 - 1, 2);
  });
});

describe("Contas a pagar do mês (08/12/2026)", () => {
  const L = [
    { id: "m1", tipo: "saida", categoria: "internet", descricao: "Internet", valor: 100, data_prevista: "2026-10-05", recorrencia: "mensal" },
    { id: "a", tipo: "saida", categoria: "outras", descricao: "Avulsa paga", valor: 50, data_prevista: "2026-12-02", data_realizada: "2026-12-02", pago_com: "bolso" },
    { id: "b", tipo: "saida", categoria: "outras", descricao: "Atrasada nov", valor: 30, data_prevista: "2026-11-20" },
    { id: "p1", tipo: "saida", categoria: "equipamento", descricao: "Impressora (8/10)", valor: 180, data_prevista: "2026-12-15", parcela_grupo: "g", parcela_num: 8, parcela_total: 10 },
    { id: "p2", tipo: "saida", categoria: "equipamento", descricao: "Impressora (9/10)", valor: 180, data_prevista: "2027-01-15", parcela_grupo: "g", parcela_num: 9, parcela_total: 10 },
    { id: "t", tipo: "saida", categoria: "transferencia", valor: 999, data_prevista: "2026-12-03", data_realizada: "2026-12-03" },
  ];
  it("soma o mês com fixa virtual, atrasada de antes e sem transferência", () => {
    const c = contasDoMes({ lancamentos: L, mes: "2026-12", hoje: "2026-12-08" });
    expect(c.total).toBe(100 + 50 + 30 + 180);
    expect(c.pago).toBe(50);
    expect(c.bolso).toBe(50);
    expect(c.atrasado).toBe(30 + 100); // internet venceu dia 5
    expect(c.grupos.map((g) => g.chave)).toEqual(["atrasadas", "resto"]);
    expect(contasDoMes({ lancamentos: L, mes: "2026-12", hoje: "2026-12-08", filtro: "fixas" }).total).toBe(280);
  });
  it("comprometido nos próximos meses e caixa cobre", () => {
    const f = comprometidoProximos(L, "2026-12", 3);
    expect(f[0]).toMatchObject({ mes: "2027-01", fixas: 100, parcelas: 180, total: 280 });
    expect(f[1].parcelas).toBe(0);
    expect(caixaCobre(280, 300)).toMatchObject({ cobre: true, sobra: 20 });
    expect(caixaCobre(280, 200).faltam).toBe(80);
    expect(domingoDe("2026-12-08")).toBe("2026-12-13");
  });
});

describe("Afiliados: custo real e relatório atrasado (08/12/2026)", () => {
  it("fator real = (comissão + taxa) ÷ comissão dos diretos concluídos; padrão 1,14", async () => {
    const { fatorRealAfiliado, avisoRelatorioAfiliados } = await import("../src/lib/afiliadosShopee.js");
    expect(fatorRealAfiliado([]).origem).toBe("padrao");
    expect(fatorRealAfiliado([]).fator).toBeCloseTo(1.14, 2);
    const conv = [1, 2, 3, 4, 5].map((n) => ({ chave: `P${n}`, pedido: `P${n}`, status: "concluido", direto: true, comissao: 1, servico: 0.2, despesas: 1.2 }));
    const r = fatorRealAfiliado(conv);
    expect(r.origem).toBe("relatorio");
    expect(r.fator).toBeCloseTo(1.2, 2);
    const imp = [{ relatorio: "shopee:afiliados", ok: true, periodo_ate: "2026-11-25", criado_em: "2026-11-26T12:00:00Z" }];
    expect(avisoRelatorioAfiliados(imp, "2026-11-30")).toBe(null);
    expect(avisoRelatorioAfiliados(imp, "2026-12-08").id).toBe("af|relatorio");
    expect(avisoRelatorioAfiliados([], "2026-12-08")).toBe(null);
  });
  it("cascata separa a linha de Afiliados das Plataformas", async () => {
    const { cascataDoPeriodo } = await import("../src/lib/resumoLoja.js");
    const ped = [{ data: "2026-12-02", valido: true, pago: 100, recebe: 70, afiliado: 5, imposto: 0, custo: 30, q: 1, pedido: "X", item: { id: "p:a", nome: "A" } }];
    const t = cascataDoPeriodo({ pedidos: ped, de: "2026-12-01", ate: "2026-12-31" }).total;
    expect(t.afiliados).toBe(5);
    expect(t.taxas).toBe(25);
    expect(t.lucroBruto).toBe(40);
  });
});

describe("De onde vieram as vendas (08/12/2026)", () => {
  const canal = { id: "c1", tipo: "shopee", nome: "Shopee" };
  const linha = (n, af = 0) => ({ data: "2026-12-03", valido: true, canal_id: "c1", canal, id_item: "p:A", item: { id: "p:A", sku: "A", nome: "A" }, pedido: `P${n}`, q: 1, pago: 20, recebe: 14 - af, afiliado: af, imposto: 0, custo: 8 });
  const anuncioDoPedido = (l) => ({ tipo: "produto", id: l.id_item.slice(2) });
  const periodo = { item_tipo: "produto", item_id: "A", canal_id: "c1", inicio: "2026-12-01", parcial: { ate: "2026-12-05", gasto: 10, vendas: 5 } };
  const linhasAds = { linhas: [{ tipo: "produto", id: "A", canal, item: { sku: "A" }, periodos: [periodo], semanas: [] }], lojaLinha: null, gmvPorSku: new Map() };
  it("Ads sai primeiro dos pedidos sem afiliado; o que não cabe vira duas origens", async () => {
    const { reparteOrigens, resultadoPorOrigem } = await import("../src/lib/origemVendas.js");
    // 4 sem afiliado + 2 com afiliado; o CSV diz 5 vendas via Ads → 4 sem af + 1 dupla
    const ped = [1, 2, 3, 4].map((n) => linha(n)).concat([linha(5, 1), linha(6, 1)]);
    const r = reparteOrigens({ linhas: ped, anuncioDoPedido, linhasAds, de: "2026-12-01", ate: "2026-12-31" }).porAnuncio.get("c1|produto|A");
    expect(r.ads.un).toBe(5);
    expect(r.dupla).toBe(1);
    expect(r.af.un).toBe(1);
    expect(r.org.un).toBe(0);
    // afiliado: lucro já sem a comissão (20 − 7 − 8 = 5), custo pra vender = comissão 1
    expect(r.af.lucro).toBeCloseTo(5, 2);
    expect(r.af.custoVender).toBeCloseTo(1, 2);
    const t = resultadoPorOrigem({ pedidos: ped, anuncioDoPedido, linhasAds, de: "2026-12-01", ate: "2026-12-31" });
    // fecha com a cascata: lucro das vendas = lucro bruto − Ads
    expect(t.total.lucro).toBeCloseTo(t.depoisAds, 2);
  });
});

describe("Etiqueta: quantidade em destaque e pedido no texto curto (09/12/2026)", () => {
  it("(N pç) só quando o item tem várias peças por unidade; texto curto lista os pedidos", async () => {
    const { linhasDaFaixa, nomesQueNaoCabem } = await import("../src/lib/etiquetas.js");
    const e = { pedido: "P1", achado: true, pecas: 8, linhas: [{ qtd: 2, sku: "KIT", pecas: 2, nome: "Kit" }, { qtd: 2, sku: "K3", pecas: 6, nome: "Kit 3" }] };
    const f = linhasDaFaixa(e);
    expect(f.linhas[0]).toMatchObject({ qtd: "2×", sku: "KIT", pc: "" });
    expect(f.linhas[1].pc).toBe("6 pç");
    const medir = (t) => String(t).length * 3;
    const longo = "x".repeat(120);
    const l = { itemId: "p:1", ligado: true, qtd: 1, sku: "S", pecas: 1, nome: longo };
    const r = nomesQueNaoCabem([{ pedido: "A", linhas: [l] }, { pedido: "B", linhas: [l] }], medir);
    expect(r[0].pedidos).toEqual(["A", "B"]);
  });
});

describe("Rendimento por impressora (Minha farm)", () => {
  const produtos = [
    { id: "a", nome: "Chaveiro", producao_detalhe: { tempo: 60 }, pecas_por_impressao: 4 }, // 0,25 h/peça
    { id: "b", nome: "Letreiro", producao_detalhe: { tempo: 120 }, pecas_por_impressao: 1 }, // 2 h/peça
    { id: "r", nome: "Creme", origem: "revenda" },
  ];
  const l = (id, q, pago, custo, data = "2026-12-05") => ({ valido: true, data, item: { id: `p:${id}`, nome: id }, id_item: `p:${id}`, q, pago, recebe: pago, imposto: 0, custo });
  const pedidos = [l("a", 40, 400, 200), l("b", 10, 300, 200), l("r", 5, 500, 300), l("a", 10, 100, 50, "2026-10-01")];
  const r = rendimentoDaFarm({ pedidos, produtos, impressoras: [{ ativa: true }, { ativa: true }], farmConfig: { horas_dia_operacao: 10 }, hoje: "2026-12-10" });
  it("divide pelas impressoras e deixa a revenda e o pedido velho fora", () => {
    expect(r.faturado).toBe(700);
    expect(r.porImpressora.faturado).toBe(350);
    expect(r.porImpressora.lucro).toBe(150);
    expect(r.horas).toBe(30); // 40 × 0,25 + 10 × 2
    expect(r.uso).toBeCloseTo(30 / 600);
    expect(r.lucroHora).toBeCloseTo(10); // 300 ÷ 30
    expect(r.nivelFaturado.chave).toBe("fraco");
    expect(r.nivelHora.chave).toBe("excelente");
  });
  it("lucro por hora por produto mostra quem ocupa a máquina e rende pouco", () => {
    const b = r.produtos.find((p) => p.id === "p:b");
    expect(b.lucroHora).toBe(5); // 100 ÷ 20 h
    expect(b.nivel.chave).toBe("ok");
    expect(r.produtos[0].id).toBe("p:b"); // mais horas primeiro
    expect(r.leitura.tipo).toBe("vender");
  });
  it("régua: limites em ordem", () => {
    expect(nivelRendimento(1600, REGRAS_RENDIMENTO.faturado).chave).toBe("bom");
    expect(nivelRendimento(799, REGRAS_RENDIMENTO.faturado).chave).toBe("fraco");
  });
});

describe("Voltar ao que era (estadoAntesDe)", () => {
  const per = { inicio: "2026-11-11", orcamento_diario: 30, meta_roas: 5.5, ajustes: [{ data: "2026-11-20", tipo: "pausa" }, { data: "2026-12-03", orcamento: 15, meta: 6.3 }] };
  it("lê o orçamento e a meta de antes da mudança — pra cima também", () => {
    const r = estadoAntesDe(per, "2026-12-03");
    expect(r.antes).toEqual({ orcamento: 30, meta: 5.5 });
    expect(r.depois).toEqual({ orcamento: 15, meta: 6.3 });
  });
  it("ligar o período não tem antes", () => {
    expect(estadoAntesDe(per, "2026-11-11")).toBe(null);
  });
});

import { limiteDoAno } from "../src/lib/revenda.js";
describe("limite do MEI proporcional no ano da abertura", () => {
  it("aberto em setembro = 4 meses", () => {
    const l = limiteDoAno(81000, "2026-09", "2026");
    expect(l.meses).toBe(4);
    expect(l.limite).toBe(27000);
    expect(l.porMes).toBe(6750);
  });
  it("ano seguinte = limite cheio", () => {
    expect(limiteDoAno(81000, "2026-09", "2027").limite).toBe(81000);
  });
  it("limiteMei usa o proporcional e soma o mês", () => {
    const pedidos = [{ valido: true, data: "2026-12-05", pago: 7000 }];
    const r = limiteMei({ pedidos, limite: 81000, abertura: "2026-09", hoje: "2026-12-13" });
    expect(r.limite).toBe(27000);
    expect(r.noMes).toBe(7000);
    expect(r.mesAcima).toBe(true);
  });
});

import { fechamentoDoAno } from "../src/lib/fechamentoAno.js";
describe("fechamento do ano", () => {
  const ped = (data, pago, lucro, recebe) => ({ valido: true, data, pago, recebe, lucro, custo: pago - recebe - lucro, q: 1, pedido: data, item: { id: "p:a", nome: "A" }, canal: { id: "c" } });
  it("soma o ano e separa os meses", () => {
    const pedidos = [ped("2026-10-05", 100, 30, 80), ped("2026-11-05", 200, 70, 160), ped("2026-12-02", 50, -5, 40)];
    const f = fechamentoDoAno({ pedidos, ano: "2026", hoje: "2026-12-13" });
    expect(f.meses.map((m) => m.mes)).toEqual(["2026-10", "2026-11", "2026-12"]);
    expect(f.total.pago).toBe(350);
    expect(f.meses[2].parcial).toBe(true);
    expect(f.melhor.mes).toBe("2026-11");
    expect(f.top[0].nome).toBe("A");
  });
  it("projeta o mês em aberto pelo ritmo", () => {
    const pedidos = [ped("2026-12-02", 100, 30, 80)];
    const f = fechamentoDoAno({ pedidos, ano: "2026", hoje: "2026-12-10" });
    const dez = f.meses[0];
    expect(dez.projFaturado).toBeCloseTo(310);
    expect(dez.projSobrou).toBeCloseTo(dez.sobrou * 3.1);
  });
});

import { devolucoesPorProduto, avisosDevolucao } from "../src/lib/devolucoes.js";
describe("devoluções por produto", () => {
  it("taxa e estado pela régua", () => {
    const item = { id: "p:a", nome: "Kit" };
    const canal = { id: "s", nome: "Shopee" };
    const pedidos = [];
    for (let i = 0; i < 18; i++) pedidos.push({ valido: true, data: "2026-12-01", q: 1, pago: 20, custo: 6, item, canal, pedido: `v${i}` });
    pedidos.push({ valido: false, situacao: "Devolvido", data: "2026-12-02", q: 2, pago: 40, custo: 12, item, canal, pedido: "d1" });
    const r = devolucoesPorProduto({ pedidos, hoje: "2026-12-13" });
    expect(r.linhas[0].vendas).toBe(20);
    expect(r.linhas[0].taxa).toBeCloseTo(0.1);
    expect(r.linhas[0].estado).toBe("resolver");
    expect(r.total.custo).toBe(12);
    expect(avisosDevolucao(r, "2026-12")[0].grupo).toBe("resolver");
  });
});

import { lucroPorPedido, clientesQueVoltam } from "../src/lib/pedidoCliente.js";
describe("lucro por pedido e cliente que volta", () => {
  const l = (pedido, data, pago, recebe, custo, cliente, nome = "Chaveiro") => ({ valido: true, pedido, data, pago, recebe, custo, imposto: 0, q: 1, cliente, item: { id: "p:x", nome }, canal_id: "s" });
  it("pedido pequeno abaixo do mínimo de R$ 3", () => {
    const r = lucroPorPedido({ linhas: [l("a", "2026-12-01", 10, 4.5, 2.7), l("b", "2026-12-01", 40, 30, 12)], de: "2026-11-01", ate: "2026-12-13", cfg: { margemMin: 0.15, lucroMinimo: 3 } });
    expect(r.n).toBe(2);
    expect(r.abaixo).toBe(1);
    expect(r.faixas[0].itensComuns[0].nome).toBe("Chaveiro");
  });
  it("cliente que volta", () => {
    const r = clientesQueVoltam({ linhas: [l("a", "2026-10-01", 20, 15, 5, "c1"), l("b", "2026-11-10", 20, 15, 5, "c1"), l("c", "2026-11-01", 20, 15, 5, "c2")], de: "2026-01-01", ate: "2026-12-13" });
    expect(r.clientes).toBe(2);
    expect(r.voltaram).toBe(1);
    expect(r.diasVolta).toBe(40);
  });
});

import { depoisDaTemporada, avisoDepoisTemporada } from "../src/lib/depoisTemporada.js";
describe("depois da temporada", () => {
  const prod = { id: "n", nome: "Letreiro", escada_config: { quandoVende: { tipo: "epoca", datas: ["natal"] } } };
  const outro = { id: "o", nome: "Chaveiro" };
  const ped = (id, lucro) => ({ valido: true, data: "2026-12-10", pago: 30, recebe: 20, custo: 20 - lucro, imposto: 0, q: 1, item: { id: `p:${id}`, nome: id } });
  it("perto do Natal mostra o peso da época", () => {
    const dt = depoisDaTemporada({ produtos: [prod, outro], pedidos: [ped("n", 10), ped("o", 5)], cal: null, hoje: "2026-12-13" });
    expect(dt.evento.chave).toBe("natal");
    expect(dt.lucroEpoca30).toBe(10);
    expect(Math.round(dt.pctEpoca * 100)).toBe(67);
    expect(avisoDepoisTemporada(dt).id).toContain("temporada-fim|natal");
  });
  it("longe da data não aparece", () => {
    expect(depoisDaTemporada({ produtos: [prod], pedidos: [], cal: null, hoje: "2026-08-01" })).toBe(null);
  });
});

import { simularForaDoDas } from "../src/lib/reformaTributaria.js";
describe("reforma tributária", () => {
  it("fora do DAS = débito − crédito", () => {
    const r = simularForaDoDas({ faturado: 4000, compras: 800, ano: "2027", cfgLoja: {} });
    expect(r.aliquota).toBeCloseTo(0.089);
    expect(r.fora).toBeCloseTo(3200 * 0.089);
    expect(r.melhor).toBe("dentro");
  });
});

import { textoBomDia, comandoDoTexto, respostaComando, barrinhas, chaveCurta } from "../src/lib/telegram.js";
describe("robô do Telegram", () => {
  const r = {
    em: "2026-12-13T00:40:00Z", hoje: "2026-12-12", loja: { nome: "Ohra" }, pedidosAte: "2026-12-12",
    dias: [{ data: "2026-12-11", vendas: 100, pedidos: 3, lucro: 30, ads: 10 }, { data: "2026-12-12", vendas: 200, pedidos: 6, lucro: 60, ads: 12 }],
    adsLigado: true, adsOrcamento: 15, mes: { mes: "2026-12", faturado: 3000, pedidos: 90, lucroBruto: 900, ads: 300, fixas: 200, sobrou: 400, ritmo: 7000, antes: 2500 },
    caixa: 1200, contas: [{ id: "a", descricao: "Luz", valor: 80, data: "2026-12-13" }], top3: [{ k: "x", id: "i1", titulo: "Kit: subir o preço", grupo: "oportunidade" }], urgentes: [],
  };
  it("monta o Bom dia com o dia anterior ao envio", () => {
    const t = textoBomDia(r, "2026-12-13");
    expect(t).toContain("Ontem (sáb 12/12)");
    expect(t).toContain("6 pedidos");
    expect(t).toContain("R$ 200,00");
    expect(t).toContain("1 conta vence");
    expect(t).toContain("Kit: subir o preço");
  });
  it("entende pergunta escrita e comandos", () => {
    expect(comandoDoTexto("quanto vendi ontem?").cmd).toBe("hoje");
    expect(comandoDoTexto("tenho conta pra pagar?").cmd).toBe("pagar");
    expect(comandoDoTexto("/comandos").cmd).toBe("ajuda");
    expect(comandoDoTexto("/meta@margem_bot").cmd).toBe("meta");
    expect(comandoDoTexto("/produto leao").arg).toBe("leao");
    expect(comandoDoTexto("leão de judá").tentativa).toBe(true);
    expect(respostaComando("pagar", r, "2026-12-13")[1].botoes[0][0].callback_data).toBe("pg|L|a");
  });
  it("barrinhas e chave curta", () => {
    expect(barrinhas([0, 5, 10])).toBe("▁▅█");
    expect(chaveCurta("abc")).toBe(chaveCurta("abc"));
  });
});

import { botoesAviso, textoBomDia as bomDiaTg } from "../src/lib/telegram.js";
describe("robô do Telegram — etapa 2", () => {
  it("botão Voltei com os valores de antes e sem ignorar nos avisos do próprio robô", () => {
    const b = botoesAviso({ k: "x", id: "ads|p|voltar-efeito|2026-12-01", ads: { periodoId: "1", orcamento: 30, meta: 5.5 } }, false);
    expect(b[0][0].text).toBe("✓ Voltei: R$ 30,00/dia · meta 5,5");
    expect(b[0][0].callback_data).toBe("va|x");
    expect(botoesAviso({ k: "y", id: "arq|pedidos|2026-12-10" }, false)).toBe(undefined);
  });
  it("na segunda o Bom dia traz a semana que passou", () => {
    const dias = [];
    for (let i = 1; i <= 14; i++) dias.push({ data: `2026-12-${String(i).padStart(2, "0")}`, vendas: 100, pedidos: 2, lucro: 30, ads: 10 });
    const t = bomDiaTg({ dias, loja: { nome: "Ohra" }, pedidosAte: "2026-12-13" }, "2026-12-14");
    expect(t).toContain("Semana passada");
    expect(t).toContain("14 pedidos");
  });
});

import { chaveCurto } from "../src/lib/etiquetas.js";
describe("etiqueta: cor do kit nunca troca", () => {
  const itens = [{ id: "k:1", nome: "Kit Completo de Natal", sku: "KCN", pecas: 3 }];
  const cores = () => [{ nome: "Verde", sufixo: "VD" }, { nome: "Vermelho", sufixo: "VM" }];
  const curtos = { [chaveCurto("k:1", "Verde")]: "Kit Natal VERDE", "k:1": "Kit Natal (antigo)" };
  it("texto curto da cor verde não vale pro pedido vermelho (cor pelo SKU)", () => {
    const [l] = linhasDoPedido([{ sku: "KCN-VM", qtd: 1 }], itens, null, { curtos, coresDe: cores });
    expect(l.variacao).toBe("Vermelho");
    expect(l.curto).toBe("");
    expect(l.nome).toContain("Vermelho");
  });
  it("o verde usa o texto curto do verde", () => {
    const [l] = linhasDoPedido([{ sku: "KCN-VD", qtd: 1 }], itens, null, { curtos, coresDe: cores });
    expect(l.curto).toBe("Kit Natal VERDE");
  });
  it("variação da Shopee e SKU com cores diferentes = conferir, sem texto curto", () => {
    const [l] = linhasDoPedido([{ sku: "KCN-VD", qtd: 1, variacao: "Vermelho" }], itens, null, { curtos, coresDe: cores });
    expect(l.corConflito).toBe(true);
    expect(l.curto).toBe("");
  });
  it("reimpressão de etiqueta antiga não usa o texto curto sem cor", () => {
    const e = etiquetaDaGuardada({ pedido: "1", itens: [{ qtd: 1, sku: "KCN-VM", nome: "Kit · Vermelho", curto: "Kit Natal VERDE", pecas: 3 }] });
    expect(e.linhas[0].curto).toBe(undefined);
  });
});

import { buscarProduto, emSilencio, quandoMaisTarde, botoesAviso as botoesTg, barra } from "../src/lib/telegram.js";
describe("robô do Telegram — etapa 3", () => {
  const lista = [{ nome: "Kit Leão de Judá", sku: "KIT-LEAO", v30: 5 }, { nome: "Chaveiro Ore e Confie", sku: "CH-OC", v30: 9 }, { nome: "Árvore de Natal LED", sku: "ARV", v30: 2 }];
  it("acha o produto por pedaço do nome, sem acento, ou pelo SKU", () => {
    expect(buscarProduto(lista, "leao")[0].nome).toBe("Kit Leão de Judá");
    expect(buscarProduto(lista, "arvore")[0].sku).toBe("ARV");
    expect(buscarProduto(lista, "ch-oc")[0].sku).toBe("CH-OC");
    expect(buscarProduto(lista, "xyzw").length).toBe(0);
  });
  it("silêncio das 23h às 7h", () => {
    expect(emSilencio("23:10")).toBe(true);
    expect(emSilencio("06:59")).toBe(true);
    expect(emSilencio("07:00")).toBe(false);
  });
  it("mais tarde: amanhã 8h de São Paulo = 11h UTC", () => {
    expect(quandoMaisTarde("am", new Date("2026-12-14T15:00:00Z"))).toBe("2026-12-15T11:00:00.000Z");
    expect(quandoMaisTarde("22", new Date("2026-12-14T15:00:00Z"))).toBe("2026-12-15T01:00:00.000Z");
  });
  it("fila: próximo e pular embaixo do aviso", () => {
    const b = botoesTg({ k: "x", id: "ads|p|dia3" }, true, { i: 1, n: 3 });
    expect(b.at(-1)[0].callback_data).toBe("nx|1");
    expect(b[0][0].text).toBe("⏰ Mais tarde");
    expect(barra(0.62)).toBe("▰▰▰▰▰▰▱▱▱▱");
  });
});

describe("Ads: a meta travou a entrega (15/12/2026, Kit Presépio)", () => {
  // Automático de 20/11 a 09/12 (R$ 15/dia, gastava tudo e vendia), meta 6,7 em 10/12;
  // depois a Shopee gastou ~R$ 2/dia.
  const hist = [];
  for (let d = 0; d <= 18; d++) {
    const ate = new Date(Date.UTC(2026, 10, 20 + d)).toISOString().slice(0, 10);
    hist.push({ ate, gasto: 15 * (d + 1), cliques: 10 * (d + 1), vendas: 2 * (d + 1) });
  }
  const g9 = hist.at(-1);
  for (let d = 1; d <= 4; d++) {
    const ate = new Date(Date.UTC(2026, 11, 9 + d)).toISOString().slice(0, 10);
    hist.push({ ate, gasto: g9.gasto + 2 * d, cliques: g9.cliques + d, vendas: g9.vendas });
  }
  const per = (ajustes) => ({ id: "p1", inicio: "2026-11-20", tipo: "auto", orcamento_diario: 15, meta_roas: null, ajustes, parcial: { ...hist.at(-1), historico: hist.slice(0, -1) } });
  it("saiu do automático pra 6,7 e gastou 13% → volta pela média real de antes, sem esperar o 7º dia", () => {
    const av = avaliarAds({ preco: 39.9, lucro: 12, periodos: [per([{ data: "2026-12-10", orcamento: 15, meta: 6.7 }])], hoje: "2026-12-14" });
    expect(av.chave).toBe("meta-travou");
    expect(av.travou.metaAntes).toBe(null);
    // média real dos 14 dias antes (só pagos), ~2 vendas × 39,90 ÷ R$ 15/dia ≈ 5,2–5,3 (pra baixo)
    expect(av.novaMeta).toBe(5.2);
    expect(av.titulo).toMatch(/baixe a meta de 6,7 pra 5,2/);
  });
  it("só 2 dias inteiros depois da mudança → ainda espera", () => {
    const av = avaliarAds({ preco: 39.9, lucro: 12, periodos: [per([{ data: "2026-12-11", orcamento: 15, meta: 6.7 }])], hoje: "2026-12-14" });
    expect(av.chave).not.toBe("meta-travou");
  });
});

describe("Ads: meta do 7º dia pelo ROAS real (15/12/2026)", () => {
  it("Shopee 6,7 × só pagos 5,2 → meta 5,2", () => {
    const p = { id: "a", inicio: "2026-12-01", tipo: "auto", orcamento_diario: 15, meta_roas: null, ajustes: [], parcial: { ate: "2026-12-07", gasto: 105, cliques: 80, vendas: 13.7 }, parcialShopee: { ate: "2026-12-07", gasto: 105, cliques: 80, vendas: 17.6 } };
    const av = avaliarAds({ preco: 39.9, lucro: 12, periodos: [p], hoje: "2026-12-08" });
    expect(av.chave).toBe("virar-meta");
    expect(av.novaMeta).toBe(5.2);
  });
});

import { configAtacado as cfgAt, orcarPedido as orcar, arredBaixo, arredCima, melhorOpcao } from "../src/lib/vendaDireta.js";
describe("Atacado pela referência (17/12/2026)", () => {
  it("arredondamento obrigatório", () => {
    expect(arredBaixo(354)).toBe(350);
    expect(arredCima(291)).toBe(300);
    expect(arredBaixo(87)).toBe(85);
    expect(arredCima(214)).toBe(220);
  });
  it("melhor opção = menor preço por peça", () => {
    const m = melhorOpcao([{ nome: "1 un.", pecas: 1, preco: 11, lucro: 4 }, { nome: "3 un.", pecas: 3, preco: 25, lucro: 8.8 }]);
    expect(m.nome).toBe("3 un.");
    expect(m.porPeca).toBeCloseTo(8.333, 2);
  });
  it("50 chaveiros: pedida 350, fecha até 300, piso pelo custo + trabalho", () => {
    const cfgA = cfgAt({});
    const linhas = [{ id: "p:1", custo: 1.9, qtd: 50, pecasUn: 1, ref: (25 / 3) * 50, lucroAnuncio: (8.8 / 3) * 50 }];
    const o = orcar({ linhas, cfgA, totalPct: 0 });
    expect(o.atacado.referencia).toBeCloseTo(416.67, 1);
    expect(o.atacado.pedida).toBe(350);
    expect(o.atacado.fecha).toBe(300);
    expect(o.trabalho).toBe(25);
    expect(o.atacado.piso).toBe(220); // (95×2 + 25) = 215 → 220
    expect(o.lucro).toBeCloseTo(350 - 95 - 25, 2);
    expect(o.perdeProAnuncio).toBe(false);
    const baixo = orcar({ linhas, cfgA, totalPct: 0, precoPecas: 200 });
    expect(baixo.abaixoPiso).toBe(true);
  });
  it("faixa antiga (mult) ganha os descontos padrão", () => {
    const c = cfgAt({ atacado: { faixas: [{ min: 10, mult: 2 }, { min: 50, mult: 1.8 }] } });
    expect(c.faixas[1]).toMatchObject({ min: 50, pedida: 0.15, fecha: 0.3 });
  });
});

import { faseAdsSazonal as faseSaz, REGRAS_ADS as RA } from "../src/lib/ads.js";
describe("Ads de época: corte 9 dias antes (17/12/2026)", () => {
  const sz = { tipo: "epoca", fase: "pico", nome: "Natal", evento: "2026-12-25", limite: "2026-11-04" };
  it("Natal pausa em 16/12", () => {
    expect(RA.corteDias).toBe(9);
    expect(faseSaz(sz, "2026-12-15").fase).toBe("alavancar");
    expect(faseSaz(sz, "2026-12-16").fase).toBe("corte");
    expect(faseSaz(sz, "2026-12-15").datas.corte).toBe("2026-12-16");
  });
});

describe("Conferência do saldo de Ads na mesma data (20/12/2026)", () => {
  it("usa o acumulado até o dia da conferência, não o último envio", async () => {
    const { conferenciaAds } = await import("../src/lib/saldoAds.js");
    const periodos = [{ item_tipo: "loja", item_id: "L", canal_id: "c", inicio: "2026-12-01", parcial: { ate: "2026-12-19", gasto: 120, historico: [{ ate: "2026-12-14", gasto: 90 }, { ate: "2026-12-15", gasto: 100 }] } }];
    const lanc = [{ tipo: "saida", categoria: "anuncios", valor: 150, data_realizada: "2026-12-02" }];
    const r = conferenciaAds({ lancamentos: lanc, periodos, conf: { valor: 52, data: "2026-12-15" } });
    expect(r.csv).toBe(100);
    expect(r.csvVespera).toBe(90);
    expect(r.real).toBe(98);
    expect(r.diferenca).toBe(0);
    expect(r.estimado).toBe(false);
    const fora = conferenciaAds({ lancamentos: lanc, periodos, conf: { valor: 40, data: "2026-12-15" } });
    expect(fora.diferenca).toBe(-10);
  });
});
