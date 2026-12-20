-- Phase K1: Full Schema Sync Migration for Bantar Gebang Trash Tycoon (Part 1 Complete)
-- Covers: material_catalog (84), station_catalog (27 / 6 clusters),
--         recipe_catalog (70), and satire_and_worker_tuning.
-- Safe to run multiple times (IF NOT EXISTS).

create table if not exists public.material_catalog (
  id text primary key,
  stage text not null check (stage in ('raw', 'intermediate', 'final')),
  group_code text not null check (group_code in ('A', 'B', 'C', 'D', 'E')),
  bag_id text not null,
  form_factor text not null,
  name_id text not null,
  name_en text not null,
  tags jsonb not null default '[]'::jsonb,
  unit_weight_kg numeric not null default 1,
  market_rp_per_kg integer not null default 0,
  buyer_tier text not null default 'pengepul_besar',
  hazardous_if_stored boolean not null default false,
  mesh_asset_key text not null default '',
  color_hex text not null default '#64748b',
  accent_hex text not null default '#cbd5e1',
  edu_note_id text not null default '',
  edu_note_en text not null default '',
  is_published boolean not null default true,
  updated_at timestamptz not null default now()
);

create table if not exists public.station_catalog (
  id text primary key,
  cluster_id text not null,
  tier numeric not null default 2,
  name_id text not null,
  name_en text not null,
  desc_id text not null default '',
  desc_en text not null default '',
  x numeric not null,
  z numeric not null,
  facing_yaw numeric not null default 0,
  inbound_anchor jsonb not null default '{"x":-2.2,"y":0,"z":2.8}'::jsonb,
  outbound_anchor jsonb not null default '{"x":2.2,"y":0,"z":2.8}'::jsonb,
  modes jsonb,
  in_max_kg_lv1 numeric not null default 60,
  out_max_kg_lv1 numeric not null default 60,
  in_max_kg_per_level numeric not null default 20,
  out_max_kg_per_level numeric not null default 20,
  upgrade_costs_rp jsonb not null default '[50000,100000,200000,350000,500000]'::jsonb,
  max_level integer not null default 5,
  accent_hex text not null default '#22c55e',
  legacy_machine_id text,
  is_published boolean not null default true,
  updated_at timestamptz not null default now()
);

create table if not exists public.recipe_catalog (
  id text primary key,
  station_id text not null references public.station_catalog(id) on delete cascade,
  mode text,
  inputs jsonb not null default '[]'::jsonb,
  outputs jsonb not null default '[]'::jsonb,
  base_duration_sec numeric not null default 5,
  energy_kwh_per_batch numeric not null default 0.5,
  subsidy_rp_per_batch integer not null default 0,
  environment_score_delta numeric not null default 0,
  edu_process_summary_id text not null default '',
  edu_process_summary_en text not null default '',
  is_published boolean not null default true,
  updated_at timestamptz not null default now()
);

create table if not exists public.satire_and_worker_tuning (
  id text primary key default 'default',
  config jsonb not null default '{}'::jsonb,
  is_published boolean not null default true,
  updated_at timestamptz not null default now()
);

-- Enable Row Level Security (RLS)
alter table public.material_catalog enable row level security;
alter table public.station_catalog enable row level security;
alter table public.recipe_catalog enable row level security;
alter table public.satire_and_worker_tuning enable row level security;

-- Public read policies (published rows only)
drop policy if exists "public_read_published_materials" on public.material_catalog;
create policy "public_read_published_materials"
  on public.material_catalog for select
  using (is_published = true);

drop policy if exists "public_read_published_stations" on public.station_catalog;
create policy "public_read_published_stations"
  on public.station_catalog for select
  using (is_published = true);

drop policy if exists "public_read_published_recipes" on public.recipe_catalog;
create policy "public_read_published_recipes"
  on public.recipe_catalog for select
  using (is_published = true);

drop policy if exists "public_read_published_satire_tuning" on public.satire_and_worker_tuning;
create policy "public_read_published_satire_tuning"
  on public.satire_and_worker_tuning for select
  using (is_published = true);

-- Admin write policies (restricted to public.admin_users)
drop policy if exists "admin_manage_materials" on public.material_catalog;
create policy "admin_manage_materials"
  on public.material_catalog for all
  using (exists (select 1 from public.admin_users where user_id = auth.uid()))
  with check (exists (select 1 from public.admin_users where user_id = auth.uid()));

drop policy if exists "admin_manage_stations" on public.station_catalog;
create policy "admin_manage_stations"
  on public.station_catalog for all
  using (exists (select 1 from public.admin_users where user_id = auth.uid()))
  with check (exists (select 1 from public.admin_users where user_id = auth.uid()));

drop policy if exists "admin_manage_recipes" on public.recipe_catalog;
create policy "admin_manage_recipes"
  on public.recipe_catalog for all
  using (exists (select 1 from public.admin_users where user_id = auth.uid()))
  with check (exists (select 1 from public.admin_users where user_id = auth.uid()));

drop policy if exists "admin_manage_satire_tuning" on public.satire_and_worker_tuning;
create policy "admin_manage_satire_tuning"
  on public.satire_and_worker_tuning for all
  using (exists (select 1 from public.admin_users where user_id = auth.uid()))
  with check (exists (select 1 from public.admin_users where user_id = auth.uid()));
