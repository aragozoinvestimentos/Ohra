import { useState } from "react";
import BuscaItem from "./BuscaItem.jsx";
import Ajuda from "./Ajuda.jsx";
import { gruposDoSeletor } from "../lib/variacoes.js";
import {
  CONFIRMAR_VEZES,
  desfazerVinculo,
  esquecerVinculo,
  responderVinculo,
} from "../lib/skuAprendido.js";
import { hojeSP } from "../lib/datas.js";

// "Qual produto é?" (05/12/2026, pedido do Gustavo): SKU da plataforma que não é o SKU
// exato de um item. A resposta fica guardada (skuAprendido.js) e vale também nos pedidos
// importados — vendas, estoque e lucro. Pergunta até CONFIRMAR_VEZES respostas iguais.
export default function ConferirSku({
  lista,
  itens,
  vinculos,
  setVinculos,
  onToast,
  semPainel = false,
}) {
  const [trocando, setTrocando] = useState({}); // sku → itemId escolhido na busca
  if (!lista?.length) return null;
  const grupos = gruposDoSeletor(itens);
  const nomeDe = (id) => itens.find((i) => i.id === id)?.nome || "?";

  // cada pedido conta uma vez só (o 1º pedido da linha); sem pedido, uma vez por dia
  function responder(x, itemId) {
    const sku = x.sku;
    const novo = responderVinculo(
      vinculos,
      sku,
      itemId,
      hojeSP(),
      x.pedidos?.[0] || null,
    );
    setVinculos(novo);
    const v = novo[String(sku).trim().toUpperCase()];
    onToast?.(
      v.vezes >= CONFIRMAR_VEZES
        ? `${sku} = ${nomeDe(itemId)} — confirmado, não pergunto mais.`
        : `${sku} = ${nomeDe(itemId)} — guardado (${v.vezes} de ${CONFIRMAR_VEZES}). Vale também nos pedidos importados.`,
    );
    setTrocando((t) => {
      const c = { ...t };
      delete c[sku];
      return c;
    });
  }

  const comPedido = lista.some((x) => x.pedidos?.length);
  const tabela = (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            {comPedido && <th>Pedido</th>}
            <th>SKU na plataforma</th>
            <th>Variação</th>
            <th>O app acha que é</th>
            <th>Resposta</th>
          </tr>
        </thead>
        <tbody>
          {lista.map((x) => {
            const escolhendo =
              Object.prototype.hasOwnProperty.call(trocando, x.sku) ||
              !x.itemId;
            return (
              <tr key={x.sku}>
                {comPedido && (
                  <td>
                    {x.pedidos.map((p) => (
                      <div key={p}>{p}</div>
                    ))}
                  </td>
                )}
                <td>
                  <b>{x.sku}</b>
                  {(x.descricao ?? x.nomePlataforma) && (
                    <div className="muted">
                      {x.descricao ?? x.nomePlataforma}
                    </div>
                  )}
                </td>
                <td>
                  {x.variacao ? (
                    <b>{x.variacao}</b>
                  ) : (
                    <span className="muted">—</span>
                  )}
                </td>
                <td>
                  {x.itemId ? (
                    <>
                      {nomeDe(x.itemId)}
                      <div className="muted">
                        {x.aprendido
                          ? `sua resposta · confirmado ${x.vezes} de ${CONFIRMAR_VEZES}`
                          : "pelo começo do SKU"}
                      </div>
                    </>
                  ) : (
                    <span className="muted">não achei nenhum produto</span>
                  )}
                </td>
                <td style={{ minWidth: 260 }}>
                  {x.confirmadoEm ? (
                    <div>
                      <span className="st st-oportunidade">
                        ✓ confirmado neste pedido (
                        {Math.min(x.vezes, CONFIRMAR_VEZES)} de{" "}
                        {CONFIRMAR_VEZES})
                      </span>{" "}
                      <button
                        className="link-btn"
                        onClick={() =>
                          setVinculos(
                            desfazerVinculo(
                              vinculos,
                              x.sku,
                              x.confirmadoEm,
                              hojeSP(),
                            ),
                          )
                        }
                      >
                        desfazer
                      </button>
                      <div className="muted">
                        {x.vezes >= CONFIRMAR_VEZES
                          ? "não pergunto mais — some no próximo lote"
                          : "pergunto de novo num próximo pedido"}
                      </div>
                    </div>
                  ) : !escolhendo ? (
                    <div
                      className="toolbar"
                      style={{ gap: 8, flexWrap: "wrap" }}
                    >
                      <button
                        className="btn primary"
                        onClick={() => responder(x, x.itemId)}
                      >
                        ✓ É esse
                      </button>
                      <button
                        className="btn"
                        onClick={() =>
                          setTrocando((t) => ({ ...t, [x.sku]: "" }))
                        }
                      >
                        Não, é outro
                      </button>
                      {x.aprendido && (
                        <button
                          className="link-btn"
                          onClick={() =>
                            setVinculos(esquecerVinculo(vinculos, x.sku))
                          }
                        >
                          esquecer
                        </button>
                      )}
                    </div>
                  ) : (
                    <div style={{ display: "grid", gap: 6 }}>
                      <BuscaItem
                        grupos={grupos}
                        value={trocando[x.sku] || ""}
                        onChange={(v) =>
                          setTrocando((t) => ({ ...t, [x.sku]: v }))
                        }
                        vazio="— escolha o produto —"
                      />
                      <div className="toolbar" style={{ gap: 8 }}>
                        <button
                          className="btn primary"
                          disabled={!trocando[x.sku]}
                          onClick={() => responder(x, trocando[x.sku])}
                        >
                          Guardar
                        </button>
                        {x.itemId && (
                          <button
                            className="link-btn"
                            onClick={() =>
                              setTrocando((t) => {
                                const c = { ...t };
                                delete c[x.sku];
                                return c;
                              })
                            }
                          >
                            cancelar
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
  if (semPainel) return tabela;
  return (
    <div className="panel">
      <h3>
        Qual produto é? ({lista.length})
        <Ajuda
          texto={`Esses SKUs da plataforma não são o SKU exato de nenhum produto do app (às vezes a Olist junta o SKU do anúncio com o da variação). Diga se o produto que o app achou está certo ou escolha o certo: a resposta fica guardada e vale na etiqueta, nos pedidos importados, nas vendas e no estoque. Nas próximas vezes o app já usa a resposta e pergunta de novo pra confirmar — cada pedido conta uma vez só (clicar de novo no mesmo pedido não soma); com ${CONFIRMAR_VEZES} confirmações em pedidos diferentes para de perguntar.`}
        />
      </h3>
      {tabela}
    </div>
  );
}
