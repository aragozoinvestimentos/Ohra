// Reforma tributária (IBS/CBS) — 13/12/2026, aprovado pela prévia. PURA, só simulação.
// Leitura geral pra conversar com o contador (LC 214/2025): MEI e Simples continuam no DAS;
// a partir de 2027 o Simples pode escolher pagar IBS/CBS FORA do DAS (vale a pena pra quem
// vende pra empresa, que usa o crédito). As alíquotas abaixo são REFERÊNCIAS APROXIMADAS
// (as oficiais saem por resolução todo ano) — editáveis em Regras → Impostos.
export const LINHA_DO_TEMPO = [
  { ano: "2026", muda: "CBS 0,9% e IBS 0,1% só informados na nota (ano de teste)", simples: "nada a pagar" },
  { ano: "2027", muda: "CBS de verdade; PIS/COFINS acabam; IPI zera (menos Zona Franca)", simples: "continua no DAS; pode escolher pagar IBS/CBS fora (por semestre)" },
  { ano: "2029–2032", muda: "IBS sobe aos poucos, ICMS/ISS descem na mesma proporção", simples: "DAS continua" },
  { ano: "2033", muda: "só IBS e CBS (ICMS e ISS acabam)", simples: "DAS continua" },
];
// IBS + CBS de referência por ano (fração) — aproximação pra simular "fora do DAS".
export const ALIQUOTA_REF = { 2026: 0, 2027: 0.089, 2028: 0.089, 2029: 0.115, 2030: 0.141, 2031: 0.168, 2032: 0.194, 2033: 0.265 };
export const aliquotaRef = (ano, cfgLoja) => {
  const own = Number(cfgLoja?.impostos?.ibsCbsRef?.[ano]);
  if (own > 0) return own;
  const a = Number(ano);
  return ALIQUOTA_REF[a] ?? (a > 2033 ? ALIQUOTA_REF[2033] : 0);
};

/**
 * Mês exemplo: faturado × alíquota − crédito das compras (filamento, embalagem, mercadoria)
 * de fornecedores que destacam IBS/CBS. Dentro do DAS = 0 a mais (o DAS já é o imposto).
 * → { ano, aliquota, debito, credito, fora (= débito − crédito), dentro: 0, melhor: "dentro"|"fora" }
 */
export function simularForaDoDas({ faturado = 0, compras = 0, ano, cfgLoja, vendeParaEmpresa = false }) {
  const aliquota = aliquotaRef(ano, cfgLoja);
  const debito = faturado * aliquota;
  const credito = compras * aliquota;
  const fora = Math.max(0, debito - credito);
  return { ano: String(ano), aliquota, debito, credito, fora, dentro: 0, melhor: vendeParaEmpresa && fora < debito * 0.5 ? "fora" : "dentro" };
}
