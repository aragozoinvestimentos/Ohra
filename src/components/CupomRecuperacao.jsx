import { useMemo, useState } from "react";
import { usePreferencia } from "../hooks/usePreferencia.js";
import { canalDireto } from "../lib/canais.js";
import { cuponsAtivos } from "../lib/cupomLoja.js";
import { CHAVE_CUPONS_REC, DIAS_ANTES, novoCupom, resultadoCupom, somarDias } from "../lib/cupomRecuperacao.js";
import { BRL } from "../lib/format.js";
import CanalTag from "./CanalTag.jsx";
import ConfirmDialog from "./ConfirmDialog.jsx";
import Ajuda from "./Ajuda.jsx";

// Análise → Carrinhos abandonados → "Cupom de recuperação" (29/11/2026). Só 2
// campos (% e até quando; a quantidade é opcional) — o resto o app acha nos
// pedidos importados pelo desconto do pedido. Conta em lib/cupomRecuperacao.js.
const dm = (iso) => (iso ? `${String(iso).slice(8, 10)}/${String(iso).slice(5, 7)}` : "");

export default function CupomRecuperacao({ dados, linhas, hoje, onToast }) {
  const [cfg, setCfg] = usePreferencia(CHAVE_CUPONS_REC, { lista: [] });
  const lista = useMemo(() => (Array.isArray(cfg?.lista) ? cfg.lista : []), [cfg]);
  const canais = useMemo(() => (dados?.canais || []).filter((c) => !canalDireto(c)), [dados?.canais]);
  const padrao = (canais.find((c) => c.tipo === "shopee") || canais[0])?.id || "";
  const ult = lista[0];
  const [form, setForm] = useState(null);
  const [excluir, setExcluir] = useState(null);

  // Último dia com pedidos importados por canal (cobertura).
  const ultimoDia = useMemo(() => {
    const m = {};
    for (const l of linhas || []) {
      if (l.origem === "fisico" || !l.canal_id) continue;
      const d = String(l.data).slice(0, 10);
      if (!m[l.canal_id] || d > m[l.canal_id]) m[l.canal_id] = d;
    }
    return m;
  }, [linhas]);

  const salvarLista = (nova) => setCfg({ ...(cfg || {}), lista: nova });
  function abrirNovo() {
    setForm({ canalId: ult?.canalId || padrao, pct: ult ? Math.round(ult.pct * 1000) / 10 : 7, ate: somarDias(hoje, 2), qtd: ult?.qtd || "" });
  }
  function salvarNovo() {
    if (!(Number(form.pct) > 0) || !form.ate || !form.canalId) return onToast?.("Informe o % e até quando vale");
    salvarLista([novoCupom({ ...form, hoje }), ...lista]);
    onToast?.(`Cupom de ${form.pct}% guardado — o app procura os pedidos que usaram`);
    setForm(null);
  }
  const mudar = (id, campos) => salvarLista(lista.map((c) => (c.id === id ? { ...c, ...campos } : c)));

  return (
    <div className="panel">
      <h3>
        Cupom de recuperação (carrinho abandonado){" "}
        <Ajuda
          texto={`Guarde o cupom que você mandou pra quem deixou o carrinho (ex.: 7% até 01/12). O arquivo da Olist não diz qual cupom foi usado, só o desconto do pedido: pedido da plataforma, dentro da validade, com desconto de ~o mesmo % do valor dos produtos (±0,6 ponto) conta como "usou". Se o % for igual a um cupom ativo da loja (Regras → Cupons ativos), não dá pra separar — o app avisa. O número que a Shopee mostra em Marketing → Cupons vale mais: digite em "Shopee diz". Comparação: pedidos por dia durante o cupom × os ${DIAS_ANTES} dias antes (mostra se trouxe venda a mais ou só deu desconto).`}
        />
      </h3>
      {!form && (
        <div className="acoes-linha-fixa">
          <button type="button" className="btn btn-mini primary" onClick={abrirNovo}>
            + Cupom que mandei hoje
          </button>
        </div>
      )}
      {form && (
        <div className="grid-auto">
          {canais.length > 1 && (
            <label className="field">
              <span>Plataforma</span>
              <select value={form.canalId} onChange={(e) => setForm({ ...form, canalId: e.target.value })}>
                {canais.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nome}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label className="field">
            <span>Desconto (%)</span>
            <input type="number" min="1" max="90" step="0.5" value={form.pct} onChange={(e) => setForm({ ...form, pct: e.target.value })} />
          </label>
          <label className="field">
            <span>Vale até</span>
            <input type="date" value={form.ate} min={hoje} onChange={(e) => setForm({ ...form, ate: e.target.value })} />
          </label>
          <label className="field">
            <span>Quantidade (opcional)</span>
            <input type="number" min="1" step="1" placeholder="ex.: 10" value={form.qtd} onChange={(e) => setForm({ ...form, qtd: e.target.value })} />
          </label>
          <div className="acoes-linha-fixa">
            <button type="button" className="btn btn-mini primary" onClick={salvarNovo}>
              Guardar
            </button>
            <button type="button" className="btn btn-mini" onClick={() => setForm(null)}>
              Cancelar
            </button>
          </div>
        </div>
      )}
      {lista.length === 0 && !form && <p className="hint">Mandou um cupom pra quem deixou o carrinho? Guarde aqui (só o % e até quando) e o app conta quantos usaram pelos pedidos importados.</p>}
      {lista.map((c) => {
        const canal = canais.find((x) => x.id === c.canalId) || (dados?.canais || []).find((x) => x.id === c.canalId);
        const r = resultadoCupom({ linhas, cupom: c, hoje, ultimoDia: ultimoDia[c.canalId] || null, faixasAtivas: cuponsAtivos(dados?.cfgLoja, c.canalId) });
        if (!r) return null;
        const pctTxt = `${Math.round(c.pct * 1000) / 10}%`;
        const usosTxt = `${r.usos}${r.qtd ? ` de ${r.qtd}` : ""}`;
        const mais = r.antes.porDia != null && r.durante.porDia != null ? r.durante.porDia - r.antes.porDia : null;
        return (
          <div key={c.id} className="cupom-rec">
            <div className="cupom-rec-topo">
              {canal && <CanalTag canal={canal} />} <b>{pctTxt}</b> · {dm(c.de)} → {dm(c.ate)}
              {r.qtd ? ` · ${r.qtd} cupons` : ""} ·{" "}
              <span className="muted-cel">{r.estado === "andamento" ? "valendo" : r.estado === "encerrado" ? "encerrado" : "acabou — importe os pedidos até " + dm(c.ate)}</span>
              <button type="button" className="link-btn" onClick={() => setExcluir(c)} title="Excluir este cupom da lista">
                ×
              </button>
            </div>
            {r.ambiguo && <div className="alerta alerta-warn">O {pctTxt} é igual a um cupom ativo da loja ({r.ambiguo.valor}% acima de {BRL(r.ambiguo.minimo)}) — o app não consegue separar os dois pelos pedidos. Use o número da Shopee.</div>}
            {!r.cobreAte ? (
              <p className="hint">Ainda não há pedidos importados desses dias. Importe os pedidos (Atualizar dados) {r.estado === "andamento" ? `depois de ${dm(c.ate)}` : "agora"} pra ver o resultado.</p>
            ) : (
              <div className="cupom-rec-nums">
                <div>
                  <span>Usaram (pelos pedidos)</span>
                  <b>{usosTxt}</b>
                  {r.esgotou && <small>esgotou ✓</small>}
                </div>
                <div>
                  <span>Faturado com o cupom</span>
                  <b>{BRL(r.faturado)}</b>
                  <small>desconto dado {BRL(r.desconto)}</small>
                </div>
                <div>
                  <span>Lucro bruto desses pedidos</span>
                  <b className={r.lucro < 0 ? "neg" : ""}>{BRL(r.lucro)}</b>
                  <small>já com o cupom, antes do Ads</small>
                </div>
                <div>
                  <span>Pedidos por dia</span>
                  <b>
                    {r.durante.porDia != null ? r.durante.porDia.toLocaleString("pt-BR", { maximumFractionDigits: 1 }) : "—"}
                  </b>
                  <small>
                    {r.antes.porDia.toLocaleString("pt-BR", { maximumFractionDigits: 1 })} nos {DIAS_ANTES} dias antes
                    {mais != null ? ` (${mais >= 0 ? "+" : ""}${mais.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}/dia)` : ""}
                  </small>
                </div>
                <label className="field cupom-rec-shopee">
                  <span>Shopee diz (usos)</span>
                  <input type="number" min="0" step="1" placeholder="Marketing → Cupons" defaultValue={c.shopeeUsos ?? ""} onBlur={(e) => mudar(c.id, { shopeeUsos: e.target.value === "" ? null : Number(e.target.value) })} />
                  {r.usosShopee != null && r.usosShopee !== r.usos && <small>vale o da Shopee ({r.usosShopee}); o app achou {r.usos}</small>}
                </label>
              </div>
            )}
            {r.cobreAte && r.cobreAte < c.ate && r.estado !== "andamento" && <p className="hint">Pedidos importados até {dm(r.cobreAte)} — importe de novo pra fechar a conta até {dm(c.ate)}.</p>}
            {r.pedidos.length > 0 && (
              <details>
                <summary className="muted-cel">ver os {r.pedidos.length} pedidos</summary>
                <ul className="cupom-rec-lista">
                  {r.pedidos.map((p) => (
                    <li key={p.pedido}>
                      {dm(p.data)} · {p.ordem || `Olist ${p.pedido}`} · {BRL(p.total)} (desconto {BRL(p.desconto)}) · lucro {BRL(p.lucro)}
                    </li>
                  ))}
                </ul>
              </details>
            )}
          </div>
        );
      })}
      {excluir && (
        <ConfirmDialog
          titulo="Excluir este cupom da lista?"
          mensagem="Só sai daqui (o cupom na Shopee e os pedidos não mudam)."
          confirmarLabel="Excluir"
          perigo
          onCancel={() => setExcluir(null)}
          onConfirm={() => {
            salvarLista(lista.filter((x) => x.id !== excluir.id));
            setExcluir(null);
          }}
        />
      )}
    </div>
  );
}
