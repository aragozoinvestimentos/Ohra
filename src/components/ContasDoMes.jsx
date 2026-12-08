// Dinheiro → Lançamentos e contas → Contas a pagar: "<mês>: o que falta pagar"
// + "Já comprometido nos próximos meses" (08/12/2026, aprovado pela prévia).
// Só LÊ; "✓ Paguei" usa os mesmos caminhos do Caixa (onPaguei).
import { useMemo, useState } from "react";
import { BRL } from "../lib/format.js";
import { rotuloCategoria, rotuloMes, somarMeses, mesDe } from "../lib/fluxoCaixa.js";
import { caixaCobre, comprometidoProximos, contasDoMes } from "../lib/contasMes.js";
import Ajuda from "./Ajuda.jsx";

const dm = (iso) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}` : "");

function LinhaConta({ l, onPaguei, pagoComPadrao = "bolso" }) {
  const [escolher, setEscolher] = useState(false);
  const [pagoCom, setPagoCom] = useState(l.pago_com || pagoComPadrao);
  const chip = l.tipoConta === "parcela" ? `${l.parcela_num || "?"}/${l.parcela_total || "?"}` : l.tipoConta === "fixa" ? "↻ fixa" : null;
  return (
    <div className={`cm-linha${l.pago ? " paga" : ""}`}>
      <span className="cm-dia">dia {Number((l.data_prevista || "").slice(8, 10)) || "?"}</span>
      <span className="cm-desc">
        <b>
          {l.descricao || rotuloCategoria(l.tipo, l.categoria)}
          {chip && <span className="cm-chip">{chip}</span>}
        </b>
        <span className="faint">
          {rotuloCategoria(l.tipo, l.categoria)}
          {l.pago_com === "bolso" ? " · do seu bolso" : ""}
          {l.pago && l.data_realizada ? ` · pago ${dm(l.data_realizada)}` : ""}
        </span>
      </span>
      <span className="cm-val">{BRL(l.valor)}</span>
      {l.pago ? (
        l.virtual ? null : (
          <button type="button" className="btn btn-mini" onClick={() => onPaguei(l)}>
            desfazer
          </button>
        )
      ) : l.virtual || l.categoria === "retirada" ? (
        <button type="button" className="btn btn-mini primary" onClick={() => onPaguei(l)}>
          ✓ Paguei
        </button>
      ) : (
        <button type="button" className="btn btn-mini primary" onClick={() => setEscolher((x) => !x)}>
          ✓ Paguei
        </button>
      )}
      {escolher && !l.pago && (
        <div className="cm-pagocom">
          <span>Pago com:</span>
          <label><input type="radio" checked={pagoCom === "loja"} onChange={() => setPagoCom("loja")} /> Caixa da loja</label>
          <label><input type="radio" checked={pagoCom === "bolso"} onChange={() => setPagoCom("bolso")} /> Meu bolso</label>
          <button type="button" className="btn btn-mini primary" onClick={() => { setEscolher(false); onPaguei(l, pagoCom); }}>Confirmar</button>
          <button type="button" className="link-btn" onClick={() => setEscolher(false)}>cancelar</button>
        </div>
      )}
    </div>
  );
}

export default function ContasDoMes({ lancamentos, hoje, resumoCart, onPaguei, onTransferir, pagoComPadrao }) {
  const mesHoje = mesDe(hoje);
  const [mes, setMes] = useState(mesHoje);
  const [filtro, setFiltro] = useState("tudo");
  const [verPagas, setVerPagas] = useState(false);
  const c = useMemo(() => contasDoMes({ lancamentos, mes, hoje, filtro }), [lancamentos, mes, hoje, filtro]);
  const futuros = useMemo(() => comprometidoProximos(lancamentos, mesHoje, 3), [lancamentos, mesHoje]);
  const carteiras = resumoCart?.carteiras || [];
  const contaLoja = carteiras.find((x) => !x.plataforma)?.saldo || 0;
  const plat = carteiras
    .filter((x) => x.plataforma)
    .map((x) => ({ id: x.id, nome: x.nome, livre: x.extrato ? Number(x.liberado) || 0 : Number(x.saldo) || 0 }))
    .sort((a, b) => b.livre - a.livre)[0];
  const cob = caixaCobre(c.falta, contaLoja);
  const pp = c.total ? (c.pago / c.total) * 100 : 0;
  const pa = c.total ? (c.atrasado / c.total) * 100 : 0;
  const maxFut = Math.max(1, ...futuros.map((f) => f.total));
  const nome = rotuloMes(mes);

  return (
    <div className="cm-grade">
      <div className="panel">
        <h3 className="section-title h3-split">
          <span>
            {nome}: o que falta pagar
            <Ajuda texto="Todas as saídas do mês: contas fixas (inclusive as que ainda não foram confirmadas), parcelas e saídas avulsas previstas. Saques entre carteiras ficam fora. No mês atual, conta vencida de mês anterior que ainda não foi paga entra como atrasada." />
          </span>
          <span className="cm-mes">
            <button type="button" className="btn btn-mini" onClick={() => setMes(somarMeses(mes, -1))} aria-label="mês anterior">‹</button>
            <b>{nome}</b>
            <button type="button" className="btn btn-mini" onClick={() => setMes(somarMeses(mes, 1))} aria-label="próximo mês">›</button>
          </span>
        </h3>
        <div className="subabas cm-filtro">
          <button type="button" className={`btn${filtro === "tudo" ? " primary" : ""}`} onClick={() => setFiltro("tudo")}>Tudo do mês</button>
          <button type="button" className={`btn${filtro === "fixas" ? " primary" : ""}`} onClick={() => setFiltro("fixas")}>Só fixas e parcelas</button>
        </div>
        <div className="cm-kpis">
          <div><span>Total do mês</span><b>{BRL(c.total)}</b><small>{c.todas.length} conta{c.todas.length === 1 ? "" : "s"}</small></div>
          <div><span>Já pago</span><b>{BRL(c.pago)}</b><small>{c.bolso ? `${BRL(c.bolso)} do seu bolso` : `${c.pagas.length} paga${c.pagas.length === 1 ? "" : "s"}`}</small></div>
          <div><span>Falta pagar</span><b>{BRL(c.falta)}</b><small>{c.abertas.length} conta{c.abertas.length === 1 ? "" : "s"}</small></div>
          <div className={c.nAtrasadas ? "cm-atr" : ""}><span>Atrasado</span><b>{c.nAtrasadas ? BRL(c.atrasado) : "nada"}</b><small>{c.nAtrasadas ? `${c.nAtrasadas} vencida${c.nAtrasadas > 1 ? "s" : ""}` : "✓ em dia"}</small></div>
        </div>
        {c.total > 0 && (
          <>
            <div className="cm-barra"><i className="p" style={{ width: `${pp}%` }} /><i className="a" style={{ width: `${pa}%` }} /></div>
            <div className="cm-leg faint"><span>pago {Math.round(pp)}%</span><span>falta {BRL(c.falta)}{c.atrasado ? ` (${BRL(c.atrasado)} atrasado)` : ""}</span></div>
          </>
        )}
        {mes === mesHoje && c.falta > 0 && (
          <div className={`cm-cobre ${cob.cobre ? "ok" : "nao"}`}>
            <span>
              Falta <b>{BRL(c.falta)}</b> · na Conta da loja <b>{BRL(contaLoja)}</b> →{" "}
              {cob.cobre ? <b>o caixa cobre, sobra {BRL(cob.sobra)}</b> : <b>faltam {BRL(cob.faltam)}{plat && plat.livre > 0 ? `: saque da ${plat.nome}` : ""}</b>}
            </span>
            {!cob.cobre && plat && plat.livre > 0 && (
              <button type="button" className="btn btn-mini primary" onClick={() => onTransferir(plat.id)}>⇄ Sacar da {plat.nome}</button>
            )}
          </div>
        )}
        {c.grupos.length ? (
          c.grupos.map((g) => (
            <div key={g.chave}>
              <div className={`cm-gt${g.chave === "atrasadas" ? " atr" : ""}`}>
                <span>{g.chave === "atrasadas" ? "! " : ""}{g.titulo}{g.ate ? ` (até dom ${dm(g.ate)})` : ""}</span>
                <span>{BRL(g.total)}</span>
              </div>
              {g.linhas.map((l) => <LinhaConta key={l.id} l={l} onPaguei={onPaguei} pagoComPadrao={pagoComPadrao} />)}
            </div>
          ))
        ) : (
          <div className="empty">{c.todas.length ? "Tudo pago neste mês ✓" : "Nenhuma conta neste mês."}</div>
        )}
        {c.pagas.length > 0 && (
          <div className="tabela-toggle">
            <button type="button" className={`variacoes-toggle${verPagas ? " aberto" : ""}`} onClick={() => setVerPagas((x) => !x)}>
              <span className="seta">▸</span> ver pagas ({c.pagas.length}) · {BRL(c.pago)}
            </button>
          </div>
        )}
        {verPagas && c.pagas.map((l) => <LinhaConta key={l.id} l={l} onPaguei={onPaguei} pagoComPadrao={pagoComPadrao} />)}
      </div>

      <div className="panel">
        <h3 className="section-title">
          Já comprometido nos próximos meses
          <Ajuda texto="Contas fixas + parcelas que já estão marcadas pros próximos 3 meses. Saídas avulsas e estimativas não entram." />
        </h3>
        {futuros.map((f) => (
          <div key={f.mes} className="cm-fut">
            <b>{rotuloMes(f.mes, false)}</b>
            <div>
              <div className="cm-tr"><i className="fx" style={{ width: `${(f.fixas / maxFut) * 100}%` }} /><i className="pc" style={{ width: `${(f.parcelas / maxFut) * 100}%` }} /></div>
              <span className="faint">{f.nomes.length ? f.nomes.join(" · ") : "sem parcelas"}</span>
            </div>
            <span className="cm-val">{BRL(f.total)}</span>
          </div>
        ))}
        <div className="cm-leg faint"><span><i className="cm-dot fx" />contas fixas</span><span><i className="cm-dot pc" />parcelas</span></div>
      </div>
    </div>
  );
}
