-- Margem Real — schema v76 (05/12/2026): EXPEDIÇÃO — etiquetas guardadas por 7 dias
-- Cole no SQL Editor do Supabase e rode. Idempotente; só ADICIONA (nada é apagado).
--
-- Uma linha por loja × pedido do marketplace que passou pela Expedição (etiqueta com SKU).
-- SEM dado de cliente: só o nº do pedido, o rastreio e os itens (SKU, nome do produto, qtd, peças).
-- O desenho da etiqueta (que tem nome e endereço) fica SÓ no aparelho que imprimiu, nunca aqui.
-- O app apaga sozinho a linha quando o pedido vira Enviado/Entregue nos pedidos importados
-- ou quando passa de 7 dias.
create table if not exists public.expedicao_etiquetas (
  id uuid primary key default gen_random_uuid(),
  loja_id uuid references public.lojas(id) on delete cascade,
  pedido text not null,
  rastreio text,
  itens jsonb not null default '[]'::jsonb,
  pecas numeric not null default 0,
  conferido text,
  lote text,
  criado_em timestamptz not null default now(),
  impresso_em timestamptz
);

-- data limite de despacho (vem do exportado da Shopee) — pra reimprimir na mesma ordem
alter table public.expedicao_etiquetas add column if not exists prazo date;

create unique index if not exists expedicao_etiquetas_uk on public.expedicao_etiquetas (loja_id, pedido);

do $$
declare t text;
begin
  foreach t in array array['expedicao_etiquetas'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "anon pode ler %1$s" on public.%1$I', t);
    execute format('create policy "anon pode ler %1$s" on public.%1$I for select to anon using (true)', t);
    execute format('drop policy if exists "anon pode inserir %1$s" on public.%1$I', t);
    execute format('create policy "anon pode inserir %1$s" on public.%1$I for insert to anon with check (true)', t);
    execute format('drop policy if exists "anon pode atualizar %1$s" on public.%1$I', t);
    execute format('create policy "anon pode atualizar %1$s" on public.%1$I for update to anon using (true) with check (true)', t);
    execute format('drop policy if exists "anon pode excluir %1$s" on public.%1$I', t);
    execute format('create policy "anon pode excluir %1$s" on public.%1$I for delete to anon using (true)', t);
    begin
      execute format('alter publication supabase_realtime add table public.%I', t);
    exception when duplicate_object then null;
    end;
  end loop;
end $$;
