-- Margem Real — schema v78 (13/12/2026): ROBÔ DO TELEGRAM (etapa 1)
-- Cole no SQL Editor do Supabase e rode. Idempotente; só ADICIONA (nada é apagado).
--
-- telegram_chats   = os chats do Telegram ligados a cada loja (pelo código de Configuração → Telegram).
-- telegram_retrato = o retrato do Início que o app grava (os mesmos números do app) e o robô lê;
--                    enviados = urgentes já mandados (não repete); bom_dia_em = último Bom dia.
-- Sem dado de cliente: só totais, títulos dos avisos e as contas a pagar.
create table if not exists public.telegram_chats (
  id uuid primary key default gen_random_uuid(),
  loja_id uuid references public.lojas(id) on delete cascade,
  chat_id bigint not null,
  nome text,
  ativo boolean not null default true,
  criado_em timestamptz not null default now()
);
create unique index if not exists telegram_chats_uk on public.telegram_chats (loja_id, chat_id);

create table if not exists public.telegram_retrato (
  loja_id uuid primary key references public.lojas(id) on delete cascade,
  dados jsonb,
  enviados jsonb not null default '{}'::jsonb,
  bom_dia_em date,
  atualizado_em timestamptz not null default now()
);

do $$
declare t text;
begin
  foreach t in array array['telegram_chats', 'telegram_retrato'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "anon pode ler %1$s" on public.%1$I', t);
    execute format('create policy "anon pode ler %1$s" on public.%1$I for select to anon using (true)', t);
    execute format('drop policy if exists "anon pode inserir %1$s" on public.%1$I', t);
    execute format('create policy "anon pode inserir %1$s" on public.%1$I for insert to anon with check (true)', t);
    execute format('drop policy if exists "anon pode atualizar %1$s" on public.%1$I', t);
    execute format('create policy "anon pode atualizar %1$s" on public.%1$I for update to anon using (true) with check (true)', t);
    execute format('drop policy if exists "anon pode excluir %1$s" on public.%1$I', t);
    execute format('create policy "anon pode excluir %1$s" on public.%1$I for delete to anon using (true)', t);
  end loop;
end $$;
