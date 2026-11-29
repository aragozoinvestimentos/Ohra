import { useState } from "react";
import { useCatalogo } from "../hooks/useCatalogo.js";
import { recarregarCatalogo } from "../lib/catalogoStore.js";
import { supabase } from "../lib/supabaseClient.js";
import { useLoja } from "../lib/LojaContext.jsx";
import { useSalvoFlash } from "../lib/useSalvoFlash.js";
import { arredondarPreco, DATA } from "../lib/format.js";
import ConfirmDialog from "./ConfirmDialog.jsx";
import EditarDialog from "./EditarDialog.jsx";
import Ajuda from "./Ajuda.jsx";
import CalculadoraPreco from "./CalculadoraPreco.jsx";
import CompraMaterialDialog from "./CompraMaterialDialog.jsx";

const VAZIO = { nome: "", preco: "", unidade: "un", peso_g: "", observacao: "" };

const pesoOuNull = (v) => (v === "" || v == null || !isFinite(Number(String(v).replace(",", "."))) ? null : Number(String(v).replace(",", ".")));

// Grava; se a coluna peso_g ainda não existir (schema v26 não rodado), grava
// sem ela em vez de falhar.
async function gravarComPeso(fn, dados, onToast) {
  let r = await fn(dados);
  if (r.error && /peso_g/.test(r.error.message || "")) {
    const { peso_g: _p, ...semPeso } = dados;
    r = await fn(semPeso);
    if (!r.error) onToast("Salvo sem o peso — rode o schema_v26.sql no Supabase pra guardar o peso");
  }
  return r;
}

// Lista fixa de unidades — antes era texto livre e virava "un", "UN", "uni",
// "unidade" pra dizer a mesma coisa, o que fragmentava qualquer relatório
// que agrupasse por unidade. Cobre o que uma loja pequena de produto 3D
// impresso costuma vender/embalar (peça avulsa, filamento por peso, fita/
// cordão por comprimento, calçado/luva em par, embalagem em rolo).
const UNIDADES = [
  { value: "un", label: "un — unidade" },
  { value: "kg", label: "kg — quilograma" },
  { value: "g", label: "g — grama" },
  { value: "m", label: "m — metro" },
  { value: "cm", label: "cm — centímetro" },
  { value: "par", label: "par" },
  { value: "rolo", label: "rolo" },
];

// Monta as opções do <select> a partir da lista fixa, preservando um valor
// antigo que não bateu com nenhuma opção (ex.: algo que a migração de
// normalização não reconheceu) — assim a linha continua mostrando o que já
// estava salvo em vez de trocar o dado sozinha assim que o menu de edição abre.
function opcoesUnidade(atual) {
  if (!atual || UNIDADES.some((u) => u.value === atual)) return UNIDADES;
  return [...UNIDADES, { value: atual, label: `${atual} (valor antigo, fora do padrão)` }];
}

// Fora do Embalagens() de propósito: se ficasse dentro, seria recriado a
// cada tecla digitada e o input perderia o foco a cada caractere.
function CampoPreco({ item, edicoes, setEdicoes, onSalvar }) {
  const [salvo, disparar] = useSalvoFlash();
  return (
    <span style={{ display: "inline-flex", alignItems: "center" }}>
      <input
        type="number"
        step="0.01"
        min="0"
        style={{ width: 90, textAlign: "right" }}
        value={edicoes[item.id] ?? arredondarPreco(item.preco)}
        onChange={(e) => setEdicoes((prev) => ({ ...prev, [item.id]: e.target.value }))}
        onBlur={async () => {
          if (edicoes[item.id] !== undefined && parseFloat(edicoes[item.id]) !== item.preco) {
            const ok = await onSalvar(item.id);
            if (ok) disparar();
          }
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter") e.target.blur();
        }}
      />
      {salvo && <span className="salvo-check">✓</span>}
    </span>
  );
}

export default function Embalagens({ onToast }) {
  const [compraAlvo, setCompraAlvo] = useState(null); // id da embalagem com a janela de compra aberta
  const { lojaId } = useLoja();
  const { embalagens: itens, produtoEmbalagens, kitEmbalagens, variacoes, carregando } = useCatalogo();
  const [novo, setNovo] = useState(VAZIO);
  const [salvandoNovo, setSalvandoNovo] = useState(false);
  const [edicoes, setEdicoes] = useState({});
  const [excluirAlvo, setExcluirAlvo] = useState(null);
  const [editItem, setEditItem] = useState(null); // embalagem sendo editada no menu, ou null
  const [edicaoForm, setEdicaoForm] = useState(VAZIO);
  const [salvandoEdicao, setSalvandoEdicao] = useState(false);

  async function adicionar() {
    const nome = novo.nome.trim();
    const precoBruto = parseFloat(novo.preco);
    if (!nome || !isFinite(precoBruto)) {
      onToast("Preencha nome e preço");
      return;
    }
    if (precoBruto <= 0) {
      onToast("Preço deve ser maior que zero");
      return;
    }
    setSalvandoNovo(true);
    const { error } = await gravarComPeso(
      (d) => supabase.from("embalagens").insert(d),
      {
        nome,
        preco: arredondarPreco(precoBruto),
        unidade: novo.unidade.trim() || "un",
        peso_g: pesoOuNull(novo.peso_g),
        observacao: novo.observacao.trim() || null,
        ...(lojaId ? { loja_id: lojaId } : {}),
      },
      onToast
    );
    setSalvandoNovo(false);
    if (error) {
      onToast(`Não foi possível adicionar: ${error.message}`);
      return;
    }
    setNovo(VAZIO);
    recarregarCatalogo();
    onToast("Embalagem adicionada");
  }

  async function salvarPreco(id) {
    const valor = parseFloat(edicoes[id]);
    if (!isFinite(valor)) {
      onToast("Preço inválido");
      return false;
    }
    if (valor <= 0) {
      onToast("Preço deve ser maior que zero");
      return false;
    }
    const { error } = await supabase
      .from("embalagens")
      .update({ preco: arredondarPreco(valor), atualizado_em: new Date().toISOString() })
      .eq("id", id);
    if (error) {
      onToast(`Não foi possível atualizar: ${error.message}`);
      return false;
    }
    recarregarCatalogo();
    setEdicoes((prev) => {
      const next = { ...prev };
      delete next[id];
      return next;
    });
    return true;
  }

  // Editar abre um menu (modal) com o item inteiro — nome, preço, unidade,
  // observação — pra ajustar sem excluir e recadastrar (o que deixaria dois
  // registros parecidos na lista, um deles esquecido desatualizado).
  function abrirEdicao(item) {
    setEdicaoForm({
      nome: item.nome,
      preco: String(arredondarPreco(item.preco)),
      unidade: item.unidade || "un",
      peso_g: item.peso_g != null ? String(item.peso_g) : "",
      observacao: item.observacao || "",
    });
    setEditItem(item);
  }

  async function salvarEdicao() {
    const nome = edicaoForm.nome.trim();
    const precoBruto = parseFloat(edicaoForm.preco);
    if (!nome || !isFinite(precoBruto)) {
      onToast("Preencha nome e preço");
      return;
    }
    if (precoBruto <= 0) {
      onToast("Preço deve ser maior que zero");
      return;
    }
    setSalvandoEdicao(true);
    const { error } = await gravarComPeso(
      (d) => supabase.from("embalagens").update(d).eq("id", editItem.id),
      {
        nome,
        preco: arredondarPreco(precoBruto),
        unidade: edicaoForm.unidade.trim() || "un",
        peso_g: pesoOuNull(edicaoForm.peso_g),
        observacao: edicaoForm.observacao.trim() || null,
        atualizado_em: new Date().toISOString(),
      },
      onToast
    );
    setSalvandoEdicao(false);
    if (error) {
      onToast(`Não foi possível salvar: ${error.message}`);
      return;
    }
    setEditItem(null);
    recarregarCatalogo();
    onToast("Embalagem atualizada");
  }

  // Antes de excluir, avisa se o item está em uso em alguma receita — pra
  // não sumir silenciosamente de um produto ou kit já montado (mesmo
  // problema que já mordeu a gente com loja sem aviso de PIN).
  function pedirExclusao(item) {
    const emProdutos = produtoEmbalagens.filter((r) => r.embalagem_id === item.id).length;
    const emKits = kitEmbalagens.filter((r) => r.embalagem_id === item.id).length;
    // Variações com embalagem personalizada guardam os itens em jsonb (sem
    // chave estrangeira) — confere na mão quais usam essa embalagem.
    const variacoesComItem = variacoes.filter((v) => Array.isArray(v.embalagem_itens) && v.embalagem_itens.some((it) => it.itemId === item.id));
    setExcluirAlvo({ ...item, emProdutos, emKits, variacoesComItem });
  }

  async function excluir(id, variacoesComItem = []) {
    const { error } = await supabase.from("embalagens").delete().eq("id", id);
    if (error) {
      onToast(`Não foi possível excluir: ${error.message}`);
      return;
    }
    // Tira o item das variações que usavam ele (receita e kit saem sozinhos
    // pela chave estrangeira; variação é jsonb, então é na mão).
    for (const v of variacoesComItem) {
      await supabase
        .from("produto_variacoes")
        .update({ embalagem_itens: v.embalagem_itens.filter((it) => it.itemId !== id), atualizado_em: new Date().toISOString() })
        .eq("id", v.id);
    }
    recarregarCatalogo();
  }

  if (!supabase) {
    return (
      <div className="panel">
        <h3>Embalagens</h3>
        <div className="empty">Indisponível — configure VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY para ativar.</div>
      </div>
    );
  }

  const usoMsg = (alvo) => {
    const partes = [];
    if (alvo.emProdutos) partes.push(`${alvo.emProdutos} produto(s)`);
    if (alvo.emKits) partes.push(`${alvo.emKits} kit(s)`);
    if (alvo.variacoesComItem?.length) partes.push(`${alvo.variacoesComItem.length} variação(ões)`);
    if (partes.length === 0) return `Confirma excluir "${alvo.nome}"? Não é possível desfazer.`;
    return `"${alvo.nome}" está em uso em ${partes.join(" e ")}. Excluir remove ela dessas receitas também. Não é possível desfazer.`;
  };

  return (
    <div>
      <div className="panel">
        <h3 className="section-title">Adicionar embalagem</h3>
        <div className="row4">
          <div className="field">
            <label>Nome</label>
            <input
              type="text"
              placeholder="ex: Caixa 20x20x10"
              value={novo.nome}
              onChange={(e) => setNovo((p) => ({ ...p, nome: e.target.value }))}
            />
          </div>
          <div className="field">
            <label>Preço por unidade (R$)</label>
            <input
              type="number"
              step="0.01"
              min="0"
              value={novo.preco}
              onChange={(e) => setNovo((p) => ({ ...p, preco: e.target.value }))}
            />
          </div>
          <div className="field">
            <label>Unidade</label>
            <select
              value={novo.unidade}
              onChange={(e) => setNovo((p) => ({ ...p, unidade: e.target.value }))}
            >
              {opcoesUnidade(novo.unidade).map((u) => (
                <option key={u.value} value={u.value}>{u.label}</option>
              ))}
            </select>
          </div>
          <div className="field">
            <label title="Peso de UMA unidade desse item — entra no peso de envio dos produtos e variações">Peso por unidade (g)</label>
            <input type="number" step="1" min="0" placeholder="opcional" value={novo.peso_g} onChange={(e) => setNovo((p) => ({ ...p, peso_g: e.target.value }))} />
          </div>
        </div>
        <CalculadoraPreco
          unidade={novo.unidade.trim() || "un"}
          onAplicar={(v) => setNovo((p) => ({ ...p, preco: String(v) }))}
        />
        <div className="field">
          <label>Observação (opcional)</label>
          <input
            type="text"
            value={novo.observacao}
            onChange={(e) => setNovo((p) => ({ ...p, observacao: e.target.value }))}
          />
        </div>
        <button className="btn primary" onClick={adicionar} disabled={salvandoNovo}>
          {salvandoNovo ? "Adicionando…" : "+ Adicionar embalagem"}
        </button>
      </div>

      <div className="panel">
        <h3>
          Embalagens cadastradas
          <Ajuda texto="Esses itens aparecem na ficha do Produto (seção “Itens de embalagem”) e na montagem de Kits. Comprou? Use “+ Compra” na linha (ou “Compra de material / embalagem” no Dinheiro): o preço por unidade vira a média das 3 últimas compras e a saída entra no caixa na categoria Embalagem." />
        </h3>
        {carregando ? (
          <div className="empty">Carregando…</div>
        ) : itens.length === 0 ? (
          <div className="empty">Nenhuma embalagem cadastrada ainda — caixa, plástico bolha, envelope, mimo...</div>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Nome</th>
                  <th className="num">Preço</th>
                  <th>Unidade</th>
                  <th className="num">Peso</th>
                  <th>Observação</th>
                  <th>Atualizado</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {itens.map((m) => (
                  <tr key={m.id}>
                    <td>{m.nome}</td>
                    <td className="num">
                      <CampoPreco item={m} edicoes={edicoes} setEdicoes={setEdicoes} onSalvar={salvarPreco} />
                    </td>
                    <td>{m.unidade || "un"}</td>
                    <td className="num">{m.peso_g ? `${m.peso_g} g` : "—"}</td>
                    <td>{m.observacao || "—"}</td>
                    <td>{DATA(m.atualizado_em)}</td>
                    <td style={{ whiteSpace: "nowrap" }}>
                      <button className="btn btn-mini" title="Registrar compra desta embalagem (o preço vira a média das últimas compras e a saída entra no caixa)" onClick={() => setCompraAlvo(m.id)}>
                        + Compra
                      </button>{" "}
                      <button className="del" title="Editar" onClick={() => abrirEdicao(m)}>✎</button>
                      <button className="del" title="Excluir" onClick={() => pedirExclusao(m)}>×</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {compraAlvo && <CompraMaterialDialog embalagemIdInicial={compraAlvo} onToast={onToast} onClose={() => setCompraAlvo(null)} />}

      {excluirAlvo && (
        <ConfirmDialog
          titulo="Excluir embalagem"
          mensagem={usoMsg(excluirAlvo)}
          confirmarLabel="Excluir"
          perigo
          onConfirm={() => {
            excluir(excluirAlvo.id, excluirAlvo.variacoesComItem);
            setExcluirAlvo(null);
          }}
          onCancel={() => setExcluirAlvo(null)}
        />
      )}

      {editItem && (
        <EditarDialog titulo="Editar embalagem" salvando={salvandoEdicao} onSalvar={salvarEdicao} onCancelar={() => setEditItem(null)}>
          <div className="row3">
            <div className="field">
              <label>Nome</label>
              <input
                type="text"
                value={edicaoForm.nome}
                onChange={(e) => setEdicaoForm((p) => ({ ...p, nome: e.target.value }))}
              />
            </div>
            <div className="field">
              <label>Preço por unidade (R$)</label>
              <input
                type="number"
                step="0.01"
                min="0"
                value={edicaoForm.preco}
                onChange={(e) => setEdicaoForm((p) => ({ ...p, preco: e.target.value }))}
              />
            </div>
            <div className="field">
              <label>Unidade</label>
              <select
                value={edicaoForm.unidade}
                onChange={(e) => setEdicaoForm((p) => ({ ...p, unidade: e.target.value }))}
              >
                {opcoesUnidade(edicaoForm.unidade).map((u) => (
                  <option key={u.value} value={u.value}>{u.label}</option>
                ))}
              </select>
            </div>
          </div>
          <div className="field">
            <label>Peso por unidade (g)</label>
            <input type="number" step="1" min="0" placeholder="opcional" value={edicaoForm.peso_g} onChange={(e) => setEdicaoForm((p) => ({ ...p, peso_g: e.target.value }))} />
          </div>
          <CalculadoraPreco
            unidade={edicaoForm.unidade.trim() || "un"}
            onAplicar={(v) => setEdicaoForm((p) => ({ ...p, preco: String(v) }))}
          />
          <div className="field">
            <label>Observação (opcional)</label>
            <input
              type="text"
              value={edicaoForm.observacao}
              onChange={(e) => setEdicaoForm((p) => ({ ...p, observacao: e.target.value }))}
            />
          </div>
        </EditarDialog>
      )}
    </div>
  );
}
