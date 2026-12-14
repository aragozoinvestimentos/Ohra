-- Margem Real — schema v79 (14/12/2026): ROBÔ DO TELEGRAM (etapa 3) — fila de avisos,
-- "lembrar mais tarde", propostas da Sede e o RELÓGIO de 15 em 15 minutos.
-- Cole no SQL Editor do Supabase e rode. Idempotente; só ADICIONA (nada é apagado).
--
-- telegram_retrato.fila      = a fila do "➡ Próximo" ({ avisos: [..], propostas: [..] })
-- telegram_retrato.adiados   = "⏰ mais tarde" ({ aviso: quando reenviar })
-- telegram_retrato.propostas = propostas do consultor/equipe que a Sede mostra (pra aprovar pelo botão)
alter table public.telegram_retrato add column if not exists fila jsonb not null default '{}'::jsonb;
alter table public.telegram_retrato add column if not exists adiados jsonb not null default '{}'::jsonb;
alter table public.telegram_retrato add column if not exists propostas jsonb not null default '[]'::jsonb;
alter table public.telegram_retrato add column if not exists propostas_em timestamptz;

-- O relógio: o próprio Supabase chama o robô a cada 15 minutos (Bom dia às 8h, "mais tarde"
-- e o que ficou guardado no horário de silêncio). Troque SEU_SEGREDO pelo TELEGRAM_SEGREDO do Vercel.
create extension if not exists pg_cron;
create extension if not exists pg_net;

do $$
begin
  perform cron.unschedule('margem-real-relogio');
exception when others then null;
end $$;

select cron.schedule(
  'margem-real-relogio',
  '*/15 * * * *',
  $$select net.http_get(url := 'https://ohraa.vercel.app/api/telegram?acao=relogio&segredo=SEU_SEGREDO')$$
);
