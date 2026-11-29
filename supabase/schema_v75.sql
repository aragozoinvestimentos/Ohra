-- schema_v75 (29/11/2026): compra de EMBALAGEM no mesmo formulário da compra de material.
-- compras_material passa a aceitar uma embalagem no lugar do material: o preço da
-- embalagem vira a média das 3 últimas compras (igual ao filamento). Nada que já
-- existe muda — as compras antigas continuam com o material.
alter table public.compras_material add column if not exists embalagem_id uuid references public.embalagens(id) on delete cascade;
alter table public.compras_material alter column material_id drop not null;
alter table public.compras_material drop constraint if exists compras_material_item_chk;
alter table public.compras_material add constraint compras_material_item_chk check (material_id is not null or embalagem_id is not null);
create index if not exists compras_material_emb_idx on public.compras_material (embalagem_id, data desc);
