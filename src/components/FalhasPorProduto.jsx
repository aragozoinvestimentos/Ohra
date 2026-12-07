import { useMemo, useState } from "react";
import { supabase } from "../lib/supabaseClient.js";
import { recarregarCatalogo } from "../lib/catalogoStore.js";
import { ACERTO_FALHAS_DESDE, MIN_MESAS_PRODUTO, taxaPorProduto } from "../lib/acertos.js";
import { BRL } from "../lib/format.js";
import ConfirmDialog from "./ConfirmDialog.jsx";
import Ajuda from "./Ajuda.jsx";

// Falha por produto (08/12/2026, aprovado pelo Gustavo): taxa REAL de cada produto ×
// a % de falhas do cadastro dele (todo produto começa com 15%). Abaixo da reserva: nada
// muda no preço (a diferença vira lucro no acerto do "Estou ganhando?"). Acima: aviso
// pra conferir e, só se você quiser, "usar N% no custo" (aí o sugerido sobe).
const dm = (iso) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
const pc = (v) => `${String(v).replace(".", ",")}%`;

export default function FalhasPorProduto({ registros, pedidos, produtos, onToast }) {
  const lista = useMemo(() => taxaPorProduto({ registros, pedidos, produtos }), [registros, pedidos, produtos]);
  const [confirmar, setConfirmar] = useState(null);
  const [todos, setTodos] = useState(false);
  if (!lista.length) return null;
  const mostra = todos ? lista : lista.slice(0, 8);

  async function usar(x) {
    const p = produtos.find((y) => y.id === x.produtoId);
    if (!p || !supabase) return;
    const nova = Math.ceil(x.taxaPct);
    const { error } = await supabase.from("produtos_cadastro").update({ producao_detalhe: { ...p.producao_detalhe, falhasPct: nova } }).eq("id", p.id);
    if (error) return onToast?.("Não deu pra gravar agora — tente de novo");
    recarregarCatalogo();
    onToast?.(`${p.nome}: falhas no custo agora ${nova}% — o preço sugerido sobe; o preço salvo não muda`);
  }

  return (
    <div className="panel">
      <h3>
        Falha por produto <span className="muted-cel">(desde {dm(ACERTO_FALHAS_DESDE)})</span>{" "}
        <Ajuda>
          Taxa real = falhas registradas do produto ÷ (mesas que as vendas pediram + falhas). Com menos de {MIN_MESAS_PRODUTO} mesas ainda é "coletando". A reserva é a % de falhas do cadastro do produto (todo produto começa com 15%). Abaixo da reserva o preço não muda — a diferença volta pro lucro no "Estou ganhando?". Acima: confira impressora, filamento, arquivo e a posição na mesa antes de subir a %.
        </Ajuda>
      </h3>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Produto</th>
              <th className="num">Falhas</th>
              <th className="num">Mesas</th>
              <th className="num">Taxa real</th>
              <th className="num">Reserva</th>
              <th>Situação</th>
            </tr>
          </thead>
          <tbody>
            {mostra.map((x) => (
              <tr key={x.produtoId}>
                <td>{x.nome}</td>
                <td className="num">{x.falhas}{x.custoFalhas > 0 ? <div className="muted-cel">{BRL(x.custoFalhas)}</div> : null}</td>
                <td className="num">~{x.base}</td>
                <td className="num">{x.estado === "coletando" ? "—" : pc(x.taxaPct)}</td>
                <td className="num">{pc(x.reserva)}</td>
                <td>
                  {x.estado === "coletando" && <span className="muted-cel">coletando (precisa de {MIN_MESAS_PRODUTO} mesas)</span>}
                  {x.estado === "abaixo" && <span className="muted-cel">abaixo da reserva — sobra vira lucro</span>}
                  {x.estado === "ok" && <span className="muted-cel">na reserva</span>}
                  {x.estado === "acima" && (
                    <span className="st st-atencao">
                      ⚠ acima da reserva — confira impressora, filamento, arquivo, posição na mesa{" "}
                      <button type="button" className="link-btn" style={{ margin: 0 }} onClick={() => setConfirmar(x)}>
                        usar {Math.ceil(x.taxaPct)}% no custo
                      </button>
                    </span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {lista.length > 8 && (
        <button type="button" className="link-btn" onClick={() => setTodos(!todos)}>
          {todos ? "mostrar menos" : `ver todos (${lista.length})`}
        </button>
      )}
      {confirmar && (
        <ConfirmDialog
          titulo={`Usar ${Math.ceil(confirmar.taxaPct)}% de falhas no custo de ${confirmar.nome}?`}
          mensagem={`Hoje a reserva é ${confirmar.reserva}%. Com ${Math.ceil(confirmar.taxaPct)}% o custo de produção sobe e o preço sugerido acompanha — o preço salvo NÃO muda (decida o preço em Preços salvos). Faça isso só depois de conferir a impressora, o filamento e o arquivo: se a falha tiver uma causa que dá pra corrigir, corrija em vez de subir a %.`}
          confirmarLabel={`Usar ${Math.ceil(confirmar.taxaPct)}%`}
          onConfirm={() => {
            const x = confirmar;
            setConfirmar(null);
            usar(x);
          }}
          onCancel={() => setConfirmar(null)}
        />
      )}
    </div>
  );
}
