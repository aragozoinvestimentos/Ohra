// Configuração → Telegram (13/12/2026, etapa 1 do robô, schema v78).
// Liga o chat do Telegram à loja escolhida (cada loja tem o seu código) e mostra
// o que o robô faz. As mensagens saem da função do Vercel (api/telegram.js).
import { useCallback, useEffect, useState } from "react";
import { useLoja } from "../lib/LojaContext.jsx";
import { COMANDOS, agoraSP } from "../lib/telegram.js";
import { SQL_TELEGRAM, excluirChatTelegram, gerarCodigoTelegram, lerRetratoTelegram, ligarChatTelegram, listarChatsTelegram, testarTelegram } from "../lib/telegramAcoes.js";
import ConfirmDialog from "./ConfirmDialog.jsx";

const dataHora = (iso) => {
  if (!iso) return "—";
  const a = agoraSP(new Date(iso));
  return `${a.data.slice(8, 10)}/${a.data.slice(5, 7)} às ${a.hora}`;
};

export default function TelegramConfig({ onToast }) {
  const { lojaId, lojas } = useLoja();
  const nomeLoja = (lojas || []).find((l) => l.id === lojaId)?.nome || "loja";
  const [chats, setChats] = useState([]);
  const [semTabela, setSemTabela] = useState(false);
  const [retrato, setRetrato] = useState(null);
  const [codigo, setCodigo] = useState(null);
  const [segredo, setSegredo] = useState("");
  const [tirar, setTirar] = useState(null);
  const [ocupado, setOcupado] = useState(false);

  const carregar = useCallback(async () => {
    if (!lojaId) return;
    const r = await listarChatsTelegram(lojaId);
    setSemTabela(!!r.error && /telegram_chats|does not exist|schema cache/i.test(r.error.message || ""));
    setChats(r.chats);
    setRetrato(await lerRetratoTelegram(lojaId));
  }, [lojaId]);

  useEffect(() => {
    let vivo = true;
    (async () => {
      if (vivo) await carregar();
    })();
    const f = () => carregar();
    window.addEventListener("focus", f);
    return () => {
      vivo = false;
      window.removeEventListener("focus", f);
    };
  }, [carregar]);

  async function novoCodigo() {
    const r = await gerarCodigoTelegram(lojaId);
    if (r.error) return onToast?.(`Não deu pra gerar o código: ${r.error.message}`);
    setCodigo(r.codigo);
  }

  async function teste() {
    setOcupado(true);
    const r = await testarTelegram(lojaId);
    setOcupado(false);
    onToast?.(r.erro ? `Teste: ${r.erro}` : `✓ Teste enviado pra ${r.chats} chat${r.chats > 1 ? "s" : ""}`);
  }

  async function alternar(c) {
    const r = await ligarChatTelegram(c.id, !c.ativo);
    if (r.error) return onToast?.(r.error.message);
    carregar();
  }

  const urlConfig = typeof window !== "undefined" && segredo.trim() ? `${window.location.origin}/api/telegram?acao=configurar&segredo=${encodeURIComponent(segredo.trim())}` : null;

  return (
    <div>
      <div className="panel">
        <h3>Robô do Telegram — {nomeLoja}</h3>
        <p className="hint">
          <b>Horário de silêncio: 23h às 7h</b> — nada chega nesse horário; o que aparecer espera até as 7h. Os avisos chegam um de cada vez (➡ Próximo / ⏭ Pular o resto), com ⏰ Mais tarde (2h, 22h ou amanhã 8h). As propostas da Sede (consultor, equipe e ideias) chegam com ✓ Aprovar. Pra o Bom dia sair às 8h em ponto e o “mais tarde” funcionar, rode o <code>supabase/schema_v79.sql</code> (o relógio de 15 em 15 minutos do próprio Supabase).
        </p>
        <p className="hint">
          Todo dia de manhã (~8h) chega o <b>Bom dia</b> (ontem, o mês, a meta, o caixa e as 3 que mais valem dinheiro). Os <b>urgentes</b> chegam na hora em que aparecem no app, uma vez só cada. Os botões (✓ Paguei, ignorar, lembrar em 30 dias) gravam direto no app. Os números vêm do app: ele manda um retrato sempre que o Início é aberto.
        </p>
        {semTabela && <div className="alerta alerta-warn">{SQL_TELEGRAM}</div>}

        <h3>1 · Configurar o robô (uma vez só)</h3>
        <ol className="hint" style={{ margin: "4px 0 8px 18px" }}>
          <li>No Telegram, abra o <b>@BotFather</b>, mande <code>/newbot</code> e escolha o nome e o usuário (termina em <code>bot</code>).</li>
          <li>No Vercel (projeto → Settings → Environment Variables), crie <code>TELEGRAM_TOKEN</code> (a chave do BotFather), <code>TELEGRAM_SEGREDO</code> (um texto inventado) e <code>CRON_SECRET</code> (outro texto inventado — o agendador do Bom dia usa). Depois faça um novo deploy (Deployments → ⋯ → Redeploy).</li>
          <li>Digite aqui o mesmo <code>TELEGRAM_SEGREDO</code> e clique em “Ligar o robô a este app”.</li>
        </ol>
        <div className="toolbar">
          <input type="password" placeholder="TELEGRAM_SEGREDO" value={segredo} onChange={(e) => setSegredo(e.target.value)} style={{ maxWidth: 260 }} autoComplete="off" />
          <a className={`btn${urlConfig ? "" : " disabled"}`} href={urlConfig || undefined} target="_blank" rel="noreferrer" aria-disabled={!urlConfig}>
            Ligar o robô a este app
          </a>
        </div>

        <h3>2 · Ligar o seu chat a esta loja</h3>
        <p className="hint">Gere o código e mande pro robô, no Telegram: <code>/start CÓDIGO</code>. Vale 24 horas. Cada loja tem o seu código — a outra loja não vê nada desta.</p>
        <div className="toolbar">
          <button type="button" className="btn primary" onClick={novoCodigo} disabled={semTabela}>
            {codigo ? "Gerar outro código" : "Gerar código"}
          </button>
          {codigo && (
            <code style={{ fontSize: 18, letterSpacing: 2, userSelect: "all" }}>/start {codigo}</code>
          )}
        </div>

        <h3>Chats ligados</h3>
        {!chats.length ? (
          <p className="muted">Nenhum chat ligado ainda.</p>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Chat</th>
                  <th>Ligado em</th>
                  <th>Situação</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {chats.map((c) => (
                  <tr key={c.id}>
                    <td>{c.nome || c.chat_id}</td>
                    <td>{dataHora(c.criado_em)}</td>
                    <td>{c.ativo ? "recebendo" : "desligado"}</td>
                    <td style={{ textAlign: "right", whiteSpace: "nowrap" }}>
                      <button type="button" className="link-btn" onClick={() => alternar(c)}>
                        {c.ativo ? "desligar" : "religar"}
                      </button>{" "}
                      <button type="button" className="link-btn" onClick={() => setTirar(c)}>
                        × tirar
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div className="toolbar" style={{ marginTop: 8 }}>
          <button type="button" className="btn" onClick={teste} disabled={ocupado || !chats.some((c) => c.ativo)}>
            Mandar uma mensagem de teste
          </button>
          <span className="hint">
            Último retrato do app: {dataHora(retrato?.atualizado_em)} · último Bom dia: {retrato?.bom_dia_em ? `${retrato.bom_dia_em.slice(8, 10)}/${retrato.bom_dia_em.slice(5, 7)}` : "—"}
          </span>
        </div>
      </div>

      <div className="panel">
        <h3>Atalhos do robô</h3>
        <ul className="hint" style={{ margin: "4px 0 0 18px" }}>
          {COMANDOS.map((x) => (
            <li key={x.c}>
              <code>/{x.c}</code> — {x.d}
            </li>
          ))}
        </ul>
        <p className="hint">Também dá pra escrever do seu jeito (“quanto vendi ontem?”, “tenho conta pra pagar?”). O que ele não entender, pergunte pro consultor da Sede no app.</p>
      </div>

      {tirar && (
        <ConfirmDialog
          titulo="Tirar este chat?"
          mensagem={`O chat “${tirar.nome || tirar.chat_id}” para de receber as mensagens da loja ${nomeLoja}. Pra voltar, é só gerar um código novo.`}
          confirmarLabel="Tirar"
          onConfirm={async () => {
            await excluirChatTelegram(tirar.id);
            setTirar(null);
            carregar();
          }}
          onCancel={() => setTirar(null)}
        />
      )}
    </div>
  );
}
