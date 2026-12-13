import { useState } from "react";
import Ajuda from "./Ajuda.jsx";
import { FAIXA, letrasQueCabem } from "../lib/etiquetas.js";
import { medirTexto } from "../lib/medirTexto.js";

// Texto curto pra etiqueta (05/12/2026, pedido do Gustavo): o nome do produto não cabe na
// linha da faixa e sairia cortado com "…" → você escreve um texto que caiba. Fica guardado
// por produto (preferencias_loja `etiquetas:nomes-curtos`) e vale só na etiqueta — a tela e a
// lista A4 continuam com o nome inteiro. Sem as 3 confirmações: foi você que escreveu.
export default function TextoCurtoEtiqueta({
  lista,
  curtos,
  setCurtos,
  onToast,
}) {
  const [rasc, setRasc] = useState({});
  if (!lista?.length) return null;
  const valor = (x) =>
    Object.prototype.hasOwnProperty.call(rasc, x.chave)
      ? rasc[x.chave]
      : x.curto;
  function salvar(x, texto = valor(x)) {
    const t = String(texto || "").trim();
    const novo = { ...(curtos || {}) };
    // por produto + COR (13/12/2026): o texto de uma cor nunca vale pra outra
    if (t) novo[x.chave] = t;
    else delete novo[x.chave];
    setCurtos(novo);
    setRasc((r) => {
      const c = { ...r };
      delete c[x.chave];
      return c;
    });
    onToast?.(
      t
        ? `Guardado: na etiqueta sai “${t}”.`
        : "Texto curto apagado — volta o nome do produto.",
    );
  }
  const pendentes = lista.filter((x) => !x.curto).length;
  return (
    <div className="panel">
      <h3>
        Nome que não cabe na etiqueta {pendentes > 0 && `(${pendentes})`}
        <Ajuda texto="O nome destes produtos não cabe na linha da etiqueta e sairia cortado com “…”. Se quiser, escreva um texto curto que você reconheça (ex.: “Árvore LED + Presépio”): ele fica guardado pro produto e toda etiqueta dele sai com esse texto. A tela e a lista A4 continuam com o nome inteiro. O SKU continua completo." />
      </h3>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Produto</th>
              <th>Texto curto na etiqueta</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {lista.map((x) => {
              const v = valor(x);
              const resta = letrasQueCabem(v, x.espaco, medirTexto);
              const mudou = String(v || "").trim() !== x.curto;
              return (
                <tr key={x.chave}>
                  <td>
                    {x.nome}
                    {x.cor && (
                      <div>
                        <b>Cor: {x.cor}</b> — o texto vale só pra essa cor
                      </div>
                    )}
                    <div className="muted">
                      {x.sku}
                      {x.curto
                        ? " · usando o texto curto"
                        : " · sai cortado com “…”"}
                    </div>
                    {x.pedidos?.length > 0 && (
                      <div className="muted">
                        pedido{x.pedidos.length > 1 ? "s" : ""}:{" "}
                        {x.pedidos.slice(0, 3).map((p, i) => (
                          <span key={p}>
                            {i > 0 && ", "}
                            <b style={{ userSelect: "all" }} title="clique pra selecionar e copiar">{p}</b>
                          </span>
                        ))}
                        {x.pedidos.length > 3 && ` e mais ${x.pedidos.length - 3}`}
                      </div>
                    )}
                  </td>
                  <td style={{ minWidth: 260 }}>
                    <input
                      type="text"
                      maxLength={FAIXA.maxLetras}
                      value={v}
                      placeholder="ex.: Árvore LED + Presépio"
                      onChange={(ev) =>
                        setRasc((r) => ({ ...r, [x.chave]: ev.target.value }))
                      }
                    />
                    <small className={resta < 0 ? "st st-atencao" : "hint"}>
                      {!v
                        ? `cabem ~${resta} letras`
                        : resta >= 0
                          ? `cabe · sobram ~${resta} letras`
                          : `passou ~${-resta} letras — vai sair cortado`}
                    </small>
                  </td>
                  <td>
                    <div className="toolbar" style={{ gap: 8 }}>
                      <button
                        className="btn primary"
                        disabled={!mudou}
                        onClick={() => salvar(x)}
                      >
                        Guardar
                      </button>
                      {x.curto && (
                        <button
                          className="link-btn"
                          onClick={() => salvar(x, "")}
                        >
                          apagar
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
