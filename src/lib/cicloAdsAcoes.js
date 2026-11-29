// Ciclo do Ads — gravações SÓ aqui (29/11/2026). A pausa/volta é o mesmo ajuste
// do período (adsAcoes.ajustarPeriodoAds) com o motivo do ciclo; a rodada fica em
// preferencias_loja `ads:ciclo` (lib/cicloAds.js).
import { gravarPreferencia, lerPreferencia } from "../hooks/usePreferencia.js";
import { hojeSP } from "./datas.js";
import { ajustarPeriodoAds } from "./adsAcoes.js";
import { CHAVE_CICLO, MOTIVO_CICLO, configCiclo } from "./cicloAds.js";

const ler = () => configCiclo(lerPreferencia(CHAVE_CICLO) || {});
const gravar = (c) => gravarPreferencia(CHAVE_CICLO, c);

export function salvarConfigCiclo(campos) {
  const c = ler();
  const desde = campos.ativo === true && !c.ativo ? hojeSP() : c.desde;
  return gravar({ ...c, ...campos, desde });
}

export function trocarDatasDoMes(mes, datas) {
  const c = ler();
  return gravar({ ...c, meses: { ...c.meses, [mes]: datas } });
}

/** Marca como pausados no ciclo do mês. itens = [{ linha, periodo }]. */
export async function pausarNoCiclo(itens, mes, hoje) {
  const erros = [];
  const feitos = {};
  for (const { linha, periodo } of itens) {
    const r = await ajustarPeriodoAds(periodo, { tipo: "pausa", data: hoje, motivo: MOTIVO_CICLO });
    if (r.ok) feitos[periodo.id] = { data: hoje, chave: linha.chave, nome: linha.item?.nome || "Anúncio", canal: linha.canal?.nome || "" };
    else erros.push(r.msg);
  }
  const c = ler();
  const rod = c.rodadas[mes] || { pausados: {}, religados: {} };
  await gravar({ ...c, rodadas: { ...c.rodadas, [mes]: { ...rod, pausados: { ...(rod.pausados || {}), ...feitos } } } });
  return erros.length ? { ok: false, msg: erros[0], feitos: Object.keys(feitos).length } : { ok: true, feitos: Object.keys(feitos).length };
}

/** Religa os que o ciclo pausou. pausados = [{ id }]; periodoDe(id) → o período atual (ou null se sumiu/encerrou). */
export async function religarNoCiclo(pausados, periodoDe, mes, hoje) {
  const erros = [];
  const feitos = {};
  for (const p of pausados) {
    const per = periodoDe(p.id);
    if (per) {
      const r = await ajustarPeriodoAds(per, { tipo: "volta", data: hoje, vendas: Number(per?.parcial?.vendas) || 0, motivo: `religuei (${MOTIVO_CICLO})` });
      if (!r.ok) {
        erros.push(r.msg);
        continue;
      }
    }
    feitos[p.id] = hoje; // período encerrado no meio do ciclo: só sai da lista
  }
  const c = ler();
  const rod = c.rodadas[mes] || { pausados: {}, religados: {} };
  await gravar({ ...c, rodadas: { ...c.rodadas, [mes]: { ...rod, religados: { ...(rod.religados || {}), ...feitos } } } });
  return erros.length ? { ok: false, msg: erros[0] } : { ok: true, feitos: Object.keys(feitos).length };
}
