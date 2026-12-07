-- schema v77 (07/12/2026): CONGELAR o resultado de cada venda no dia em que ela
-- entrou no app. Regra do Gustavo: "se eu mudar alguma informação que mexe no
-- custo, deve começar a contar a partir do momento que eu alterar" — o passado
-- não é recalculado com o custo/taxa de hoje.
-- pedidos_itens.congelado = { itemId, q, pago, custoUn, lucro, recebe, imposto,
-- partes (por unidade: material, revenda, energia, maquina, reserva, frete), em }.
-- A importação não manda essa coluna, então reenviar o arquivo NÃO apaga o congelado.
-- Idempotente: pode rodar de novo.

alter table public.pedidos_itens add column if not exists congelado jsonb;

-- Grava o congelado de várias linhas de uma vez: dados = [{ "id": uuid, "c": {...} }]
create or replace function public.congelar_pedidos(dados jsonb)
returns integer
language sql
as $$
  with d as (
    select (e->>'id')::uuid as id, e->'c' as c
    from jsonb_array_elements(dados) e
  ), u as (
    update public.pedidos_itens p set congelado = d.c
    from d where p.id = d.id
    returning 1
  )
  select count(*)::int from u;
$$;

grant execute on function public.congelar_pedidos(jsonb) to anon, authenticated;
