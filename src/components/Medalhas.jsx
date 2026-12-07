import { useMedalhas } from "../hooks/useMedalhas.js";
import { COR_RECORDE, NIVEIS_MEDALHA } from "../lib/medalhas.js";
import Ajuda from "./Ajuda.jsx";

// Metas → Medalhas do mês (07/12/2026, aprovado pela prévia "Metas da loja"). SÓ LÊ;
// a conta é lib/medalhas.js e o faturado/sobrou vêm do "Estou ganhando?".
const brl0 = (v) => "R$ " + Math.round(Number(v) || 0).toLocaleString("pt-BR");
const dm = (s) => `${s.slice(8, 10)}/${s.slice(5, 7)}`;
const NOMES_MES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const nomeMes = (m) => {
  const n = NOMES_MES[Number(m.slice(5, 7)) - 1] || m;
  return n[0].toUpperCase() + n.slice(1);
};
const DIA = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];

/** Medalha desenhada (com anel de progresso opcional). apagada = sem lucro / sem medalha. */
export function MedalhaSvg({ cor = NIVEIS_MEDALHA[0].cor, prog = null, tam = 200, apagada = false, vazia = false }) {
  const r = 86;
  const c = 2 * Math.PI * r;
  return (
    <svg viewBox="0 0 220 220" width={tam} height={tam} aria-hidden="true" style={{ opacity: apagada ? 0.4 : 1, filter: apagada ? "grayscale(.8)" : undefined }}>
      {prog != null && (
        <>
          <circle cx="110" cy="110" r={r} fill="none" stroke="var(--border)" strokeWidth="12" />
          <circle cx="110" cy="110" r={r} fill="none" stroke="var(--accent)" strokeWidth="12" strokeLinecap="round" strokeDasharray={`${c * prog} ${c}`} transform="rotate(-90 110 110)" />
        </>
      )}
      {vazia ? (
        <circle cx="110" cy="114" r="58" fill="none" stroke="var(--border-strong)" strokeWidth="6" strokeDasharray="14 10" />
      ) : (
        <>
          <path d="M78 22 L96 70 L110 62 L124 70 L142 22" fill={cor} opacity=".35" />
          <circle cx="110" cy="114" r="58" fill={cor} />
          <circle cx="110" cy="114" r="48" fill="none" stroke="#fff" strokeOpacity=".45" strokeWidth="3" />
          <path d="M110 86 l8 17 18 2 -13 12 4 18 -17 -9 -17 9 4 -18 -13 -12 18 -2z" fill="#fff" fillOpacity=".9" />
          <ellipse cx="92" cy="94" rx="16" ry="8" fill="#fff" opacity=".25" transform="rotate(-30 92 94)" />
        </>
      )}
    </svg>
  );
}

export default function Medalhas() {
  const { andamento: a, retrato, historico, carregando, semBase, congelada } = useMedalhas();
  if (carregando) return <div className="empty">Carregando as metas…</div>;
  if (semBase || !a)
    return (
      <div className="panel">
        <h3>Medalhas do mês</h3>
        <div className="empty">A meta automática precisa de pelo menos 2 meses fechados com vendas importadas. Enquanto isso, use a meta digitada aqui embaixo.</div>
      </div>
    );
  const lucroRuim = a.lucro && !a.lucro.valida;
  const titulo = a.prox ? `${nomeMes(a.mes)}: rumo ao ${a.prox.n}` : `${nomeMes(a.mes)}: Diamante conquistado${lucroRuim ? " no faturamento" : ""}`;
  const sem = a.semana;
  const topoSem = sem ? Math.max(1, ...sem.dias.filter((d) => !d.fora).map((d) => Math.max(d.v || 0, d.meta || 0))) * 1.15 : 1;
  const maxTrilha = (a.niveis[3]?.meta || 1) * 1.06;
  const px = (v) => Math.min(100, (Math.max(0, v) / maxTrilha) * 100);
  const diaSemana = (s) => DIA[new Date(`${s}T12:00:00`).getDay()];
  const primeiroDow = new Date(`${a.mes}-01T12:00:00`).getDay();
  return (
    <div className="med">
      <div className="med-cab">
        <h2 className="med-titulo">{titulo}</h2>
        <p className="med-sub">
          Base: média de {(retrato.meses || []).map((m) => nomeMes(m.mes)).join(", ")} = {brl0(retrato.base)}.{" "}
          {congelada ? `Meta gerada em ${dm(retrato.em || `${a.mes}-01`)} e parada até o fim do mês.` : "Meta do mês."}
          <Ajuda texto="Bronze = a média do faturado dos 3 últimos meses fechados (o mesmo faturado do Estou ganhando?). Prata +10%, Ouro +20%, Diamante +35%. A meta é gerada no começo do mês e não muda até o dia 31; no mês seguinte a média anda com o seu resultado. A medalha só vale com o Sobrou pra você positivo." />
        </p>
      </div>

      <div className="med-topo">
        <div className="panel med-medalha">
          <MedalhaSvg cor={a.alvo.cor} prog={a.prog} tam={200} apagada={!a.prox && lucroRuim} />
          <div className="med-rumo">{a.prox ? <>rumo ao <b>{a.prox.n}</b></> : <b>Diamante ✓</b>}</div>
          <div className="med-grande">{brl0(a.feito)}</div>
          <div className="med-rumo">
            de {brl0(a.alvo.meta)} · <b>{Math.round(a.prog * 100)}%</b>
          </div>
          <div className="med-rumo">{a.ant ? `✓ ${a.ant.n} conquistado${lucroRuim ? " no faturamento" : ""}` : "nenhuma medalha ainda este mês"}</div>
          {a.lucro && (
            <div className="med-lucro">
              <div className="med-rumo">
                <b>Lucro do mês</b> · meta: {a.lucro.sairDoVermelho ? "sair do vermelho" : brl0(a.lucro.meta)}
              </div>
              <div className="med-lucro-linha">
                <span>Sobrou: {brl0(a.lucro.valor)}</span>
                <span className="med-rumo">{a.lucro.ok ? "✓ na meta" : `faltam ${brl0(a.lucro.meta - a.lucro.valor)}`}</span>
              </div>
              <div className="med-barra">
                <span style={{ width: `${a.lucro.meta > 0 ? Math.max(4, Math.min(100, (a.lucro.valor / a.lucro.meta) * 100)) : a.lucro.valor >= 0 ? 100 : 30}%`, background: a.lucro.ok ? "var(--good)" : "var(--accent)" }} />
              </div>
              <div className="med-mini">
                média dos 3 meses: {brl0(retrato.mediaLucro ?? 0)}
                {a.lucro.sairDoVermelho ? " — enquanto for negativa, a meta é fechar acima de zero; depois vira a média + 10%." : " + 10%."}
              </div>
            </div>
          )}
        </div>

        <div className="med-direita">
          <div className="med-kpis">
            {a.hojeMeta != null && (
              <div className="panel med-kpi dest">
                <div className="r">Hoje{sem?.niv ? ` · ${sem.niv.n} da semana` : ""}</div>
                <div className="v">{brl0(a.hojeMeta)}</div>
                <div className="s">
                  já vendeu {brl0(a.vHoje)} · {a.vHoje >= a.hojeMeta ? "✓ bateu" : `faltam ${brl0(a.hojeMeta - a.vHoje)}`}
                </div>
              </div>
            )}
            {sem && (
              <div className="panel med-kpi">
                <div className="r">Esta semana · {sem.niv ? sem.niv.n : "Diamante ✓"}</div>
                <div className="v">
                  {brl0(sem.feito)} <span className="med-de">de {brl0(sem.meta)}</span>
                </div>
                <div className="s">{sem.nivAnt && sem.niv ? `✓ ${sem.nivAnt.n} da semana batido — agora vale o ${sem.niv.n}` : `${Math.round((sem.feito / (sem.meta || 1)) * 100)}% da semana`}</div>
              </div>
            )}
            <div className="panel med-kpi">
              <div className="r">Sequência</div>
              <div className="v">
                {a.sequencia.atual} {a.sequencia.atual === 1 ? "dia" : "dias"}
              </div>
              <div className="s">seguidos batendo o dia (Bronze) · melhor do mês: {a.sequencia.melhor}</div>
            </div>
            {a.ritmo != null && (
              <div className="panel med-kpi">
                <div className="r">No ritmo atual o mês fecha em</div>
                <div className="v">{brl0(a.ritmo)}</div>
                <div className="s">{a.ritmoNivel ? `dá ${a.ritmoNivel.n}` : "abaixo do Bronze"}</div>
              </div>
            )}
          </div>
          <div className="panel">
            <div className="med-linha">
              <b>A trilha do mês</b>
              <span className="med-rumo">
                faturado {brl0(a.feito)} até {a.hojeD > a.dias ? "o fim do mês" : `o dia ${Math.min(a.hojeD, a.dias)}`}
              </span>
            </div>
            <div className="med-trilha">
              <div className="base" />
              {a.ritmo != null && a.ritmo > a.feito && <div className="proj" style={{ left: `${px(a.feito)}%`, width: `${px(a.ritmo) - px(a.feito)}%` }} />}
              <div className="feito" style={{ width: `${px(a.feito)}%` }} />
              <div className="voce" style={{ left: `${px(a.feito)}%` }}>você</div>
              {a.niveis.map((nv) => (
                <div key={nv.k} className="marca" style={{ left: `${px(nv.meta)}%` }}>
                  <div className="dot" style={{ background: nv.cor }} />
                  {nv.n}
                  <div className="val">{brl0(nv.meta)}</div>
                </div>
              ))}
            </div>
            <div className="med-legenda">
              <span><i className="l-feito" />faturado até hoje</span>
              <span><i className="l-proj" />onde fecha no ritmo atual</span>
            </div>
          </div>
        </div>
      </div>

      {a.reta && (
        <div className="aviso-cel med-aviso med-aviso-op">
          <b>Reta final:</b> faltam {brl0(a.reta.falta)} pro {a.reta.niv.n} — {brl0(a.reta.porDia)} por dia.
        </div>
      )}
      {lucroRuim && a.ant && (
        <div className="aviso-cel med-aviso med-aviso-acc">
          <b>Medalha só vale com lucro.</b> {a.ant.n} no faturamento, mas o Sobrou pra você está em {brl0(a.lucro.valor)} — faltam {brl0(-a.lucro.valor)} de lucro pra ela valer.
        </div>
      )}

      <div className="panel">
        <h3>O que falta pra cada medalha</h3>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Medalha</th>
                <th className="num">Meta do mês</th>
                <th className="num">Falta</th>
                <th className="num">Por dia daqui pra frente</th>
                <th className="num">Esta semana</th>
                <th className="num">Sobra pra você</th>
              </tr>
            </thead>
            <tbody>
              {a.niveis.map((nv) => (
                <tr key={nv.k} className={a.prox?.k === nv.k ? "med-atual" : ""}>
                  <td>
                    <span className="med-chip"><i style={{ background: nv.cor }} />{nv.n}</span>{" "}
                    <span className="muted-cel">{nv.pct ? `+${Math.round(nv.pct * 100)}%` : "a média"}{a.prox?.k === nv.k ? " · próxima" : ""}</span>
                  </td>
                  <td className="num">{brl0(nv.meta)}</td>
                  <td className="num">{nv.batida ? <span className="med-ok">✓ batida</span> : brl0(nv.falta)}</td>
                  <td className="num">{nv.batida ? "—" : <>{brl0(nv.porDia)} <span className="muted-cel">em média</span></>}</td>
                  <td className="num">{nv.batida || !nv.semana ? "—" : brl0(nv.semana)}</td>
                  <td className="num">{brl0(nv.sobra)}</td>
                </tr>
              ))}
              {a.recorde > 0 && (
                <tr>
                  <td>
                    <span className="med-chip"><i style={{ background: COR_RECORDE }} />Recorde</span> <span className="muted-cel">passar o melhor mês</span>
                  </td>
                  <td className="num">{brl0(a.recorde + 1)}</td>
                  <td className="num">{a.bateuRecorde ? <span className="med-ok">✓ batido</span> : brl0(a.recorde + 1 - a.feito)}</td>
                  <td className="num">—</td>
                  <td className="num">—</td>
                  <td className="num">—</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <p className="hint">
          "Por dia" é a média; a meta de cada dia pesa os dias da semana em que você mais vende (pelos pedidos das últimas 8 semanas). "Sobra pra você" = estimativa pela margem depois do Ads dos meses da base, menos as contas fixas do mês.
        </p>
      </div>

      <div className="med-duas">
        {sem && (
          <div className="panel">
            <h3>Esta semana ({dm(sem.ini)} a {dm(sem.fim)})</h3>
            <div className="med-dias">
              {sem.dias.map((d) =>
                d.fora ? (
                  <div key={d.data} className="med-dia" />
                ) : (
                  <div key={d.data} className="med-dia">
                    <b>{d.estado === "fut" ? brl0(d.meta) : brl0(d.v)}</b>
                    <div className="col">
                      <div className="meta" style={{ bottom: `${(d.meta / topoSem) * 100}%` }} />
                      <div className={`bar ${d.estado}`} style={{ height: `${((d.estado === "fut" ? d.meta : d.v) / topoSem) * 100}%` }} />
                    </div>
                    {diaSemana(d.data)} {d.dia}
                  </div>
                ),
              )}
            </div>
            <div className="med-legenda">
              <span><i className="l-bat" />bateu a meta do dia</span>
              <span><i className="l-nao" />ficou abaixo</span>
              <span><i className="l-meta" />meta do dia</span>
            </div>
            <p className="hint">A semana tem a própria medalha: bateu a de um nível antes de domingo, os dias que faltam passam pra meta do próximo — ao vivo.</p>
          </div>
        )}
        <div className="panel">
          <h3>O mês dia a dia</h3>
          <div className="med-cal">
            {DIA.map((d) => (
              <div key={d} className="cab">{d}</div>
            ))}
            {Array.from({ length: primeiroDow }).map((_, i) => (
              <div key={`v${i}`} className="cab" />
            ))}
            {a.calendario.map((d) => (
              <div key={d.data} className={d.estado} title={d.v != null ? brl0(d.v) : ""}>
                {d.dia}
              </div>
            ))}
          </div>
          <p className="hint">
            {a.calendario.filter((d) => d.estado === "bat").length} de {a.calendario.filter((d) => d.estado === "bat" || d.estado === "nao").length} dias bateram a parte do dia no Bronze.
          </p>
        </div>
      </div>

      {a.recorde > 0 && (
        <div className="aviso-cel med-aviso med-aviso-rec">
          <b>★ Recorde da loja: {brl0(a.recorde)}.</b> {a.bateuRecorde ? "Este mês já passou dele — selo de Recorde junto com a medalha!" : "Passou dele, o mês ganha o selo de Recorde junto com a medalha."}
        </div>
      )}

      {historico.length > 0 && (
        <div className="panel">
          <h3>Medalhas dos meses que fecharam</h3>
          <div className="med-hist">
            {historico.map((h) => (
              <div key={h.mes} className="med-hist-c">
                <MedalhaSvg cor={h.medalha?.cor} tam={52} vazia={!h.medalha} apagada={h.medalha && !h.valida} />
                <div>
                  <div className="m">
                    {nomeMes(h.mes)} {h.mes.slice(0, 4)}
                  </div>
                  <div className="s">
                    {brl0(h.pago)} · {h.medalha ? (h.valida ? h.medalha.n : `${h.medalha.n} sem lucro`) : `sem medalha (Bronze ${brl0(h.bronze)})`}
                  </div>
                  {h.recorde && <div className="s med-rec">★ recorde</div>}
                  {h.depois && <div className="s">calculada depois</div>}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
      <h2 className="med-titulo med-sec">Sua meta digitada e simulador</h2>
    </div>
  );
}
