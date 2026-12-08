import { useMemo } from "react";
import { useCrescimento } from "../hooks/useCrescimento.js";
import { ORIGENS, reparteOrigens } from "../lib/origemVendas.js";
import { BRL } from "../lib/format.js";
import Ajuda from "./Ajuda.jsx";

// Painel do anúncio → Resumo: "De onde vieram as vendas" (08/12/2026, aprovado pela prévia).
// Conta ÚNICA em lib/origemVendas.js (a mesma do "Resultado por origem" do Estou ganhando?).
const COR = { ads: "var(--accent)", gmv: "#9a5a2e", af: "#6c6aa8", org: "#2f8a57" };
const un = (v) => (Math.abs(v - Math.round(v)) < 0.05 ? String(Math.round(v)) : v.toFixed(1).replace(".", ","));

export default function OrigemVendas({ l, de, ate, dias }) {
  const cres = useCrescimento();
  const chave = l?.canal?.id ? `${l.canal.id}|${l.tipo}|${l.tipo === "grupo" ? l.grupo?.id : String(l.itemId || "").slice(2)}` : null;
  const r = useMemo(() => {
    if (!chave) return null;
    return reparteOrigens({ linhas: cres.pedidosValidos || [], anuncioDoPedido: cres.anuncioDoPedido, linhasAds: cres.linhasAds, de, ate }).porAnuncio.get(chave) || null;
  }, [chave, cres.pedidosValidos, cres.anuncioDoPedido, cres.linhasAds, de, ate]);
  if (!r || !(r.total.un > 0 || r.ads.gasto > 0)) return null;
  const tot = r.total.un || 1;
  const cards = ORIGENS.map((o) => ({ ...o, b: r[o.k] })).filter((x) => x.k !== "gmv" || x.b.un > 0.05 || x.b.gasto > 0);
  const pagou = r.ads.gasto + r.gmv.gasto + r.af.custoVender + (r.ads.custoVender - r.ads.gasto);
  const lucroVendas = ORIGENS.reduce((s, o) => s + r[o.k].lucroAntes, 0);
  const sobrou = lucroVendas - pagou;
  return (
    <div className="panel">
      <h3>
        De onde vieram as vendas · {dias} dias{" "}
        <Ajuda texto="Cada venda aparece numa origem só. Vendas via Ads = a contagem do CSV do Shopee Ads (só as pagas), tirada primeiro dos pedidos sem afiliado. Afiliado = pedido que está no relatório de conversão; se a contagem do Ads não couber nos outros pedidos, a venda de duas origens fica com o Ads. GMV Max da Loja = as vendas que o arquivo da campanha dá pra este produto (o gasto dela aqui é o que ela gastou neste produto). Orgânico = o resto: ninguém pagou por essas vendas." />
      </h3>
      <div className="pa-corpo">
        <div className="origem-barra">
          {cards.filter((x) => x.b.un > 0.05).map((x) => (
            <span key={x.k} style={{ flex: x.b.un, background: COR[x.k] }} title={`${x.nome}: ${un(x.b.un)} vendas`}>
              {x.b.un / tot >= 0.12 ? `${x.curto} ${un(x.b.un)}` : ""}
            </span>
          ))}
        </div>
        <div className="origem-cards">
          {cards.map((x) => {
            const b = x.b;
            const custo = x.k === "gmv" ? b.gasto : b.custoVender;
            const lucro = b.lucroAntes - custo;
            return (
              <div key={x.k} className="origem-card" style={{ borderTopColor: COR[x.k] }}>
                <small>{x.nome}</small>
                <b>{un(b.un)} <span>vendas ({Math.round((b.un / tot) * 100)}%)</span></b>
                <div className="kv-linha"><span>Faturado</span><span>{BRL(b.fat)}</span></div>
                <div className="kv-linha"><span>Custo pra vender</span><span>{custo ? BRL(-custo) : "R$ 0,00"}</span></div>
                <div className="kv-linha"><span>Lucro</span><span className={lucro < 0 ? "neg" : ""}><b>{BRL(lucro)}</b></span></div>
                {x.k === "ads" && b.gasto > 0 && <div className="muted-cel">retorno {((b.lucroAntes - (b.custoVender - b.gasto)) / b.gasto).toFixed(2).replace(".", ",")}× · gasto {BRL(b.gasto)}</div>}
                {x.k === "ads" && r.dupla > 0.05 && <div className="muted-cel">{un(r.dupla)} também de afiliado (ficaram aqui)</div>}
                {x.k === "gmv" && b.gasto > 0 && <div className="muted-cel">gasto da campanha da loja neste produto</div>}
                {x.k === "af" && <div className="muted-cel">comissão + taxa da Shopee</div>}
                {x.k === "org" && <div className="muted-cel">ninguém pagou por essas</div>}
              </div>
            );
          })}
        </div>
        <div className="origem-total">
          <div><small>Vendas pagas</small><b>{un(r.total.un)}</b></div>
          <div><small>Faturado</small><b>{BRL(r.total.fat)}</b></div>
          <div><small>Pagou pra vender</small><b>{BRL(pagou)}</b></div>
          <div><small>Sobrou depois de tudo</small><b className={sobrou < 0 ? "neg" : ""}>{BRL(sobrou)}</b></div>
        </div>
      </div>
    </div>
  );
}
