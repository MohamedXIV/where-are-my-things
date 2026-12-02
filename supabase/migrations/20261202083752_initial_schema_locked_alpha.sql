-- ============================================================================
-- أين أشيائي؟ (Where Are My Things?) — Initial PostgreSQL Schema & Security
-- ============================================================================
-- Security principles:
-- 1. Row Level Security (RLS) enabled on ALL exposed tables.
-- 2. Access strictly scoped by authenticated user's space_memberships row.
-- 3. Role hierarchy enforced: owner > editor > viewer.
-- 4. Database-level cycle prevention on containment hierarchy & non-negative qty.
-- 5. Idempotent atomic movement RPC backed by processed_operations.
-- ============================================================================

create extension if not exists "pgcrypto";

-- 1. Profiles (mirrors auth.users)
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default '',
  avatar_url text,
  preferred_language text not null default 'ar' check (preferred_language in ('ar', 'en')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 2. Spaces (personal or shared family spaces)
create table if not exists public.spaces (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) > 0),
  name_ar text,
  is_personal boolean not null default false,
  created_by uuid not null references auth.users(id) on delete restrict,
  version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

-- 3. Space Memberships
create table if not exists public.space_memberships (
  id uuid primary key default gen_random_uuid(),
  space_id uuid not null references public.spaces(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('owner', 'editor', 'viewer')),
  display_name text not null default '',
  created_at timestamptz not null default now(),
  unique (space_id, user_id)
);

-- 4. Space Invitations (private, invitation-only)
create table if not exists public.space_invitations (
  id uuid primary key default gen_random_uuid(),
  space_id uuid not null references public.spaces(id) on delete cascade,
  invited_email text not null,
  role text not null default 'editor' check (role in ('editor', 'viewer')),
  token_hash text not null unique,
  invited_by uuid not null references auth.users(id) on delete cascade,
  expires_at timestamptz not null default (now() + interval '7 days'),
  accepted_at timestamptz,
  created_at timestamptz not null default now()
);

-- 5. Unified Containment Nodes (Fixed Locations + Movable Containers)
create table if not exists public.containment_nodes (
  id uuid primary key default gen_random_uuid(),
  space_id uuid not null references public.spaces(id) on delete cascade,
  parent_id uuid references public.containment_nodes(id) on delete set null,
  kind text not null default 'location' check (kind in ('location', 'container')),
  location_type text, -- organizational aid only (room, furniture, shelf, drawer, bag, box, vehicle, etc.)
  name text not null check (length(trim(name)) > 0),
  name_ar text,
  description text,
  tags text[] not null default '{}',
  is_favorite boolean not null default false,
  is_reusable_bag boolean not null default false,
  version integer not null default 1,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  check (parent_id is distinct from id)
);

create index if not exists idx_nodes_space_parent on public.containment_nodes(space_id, parent_id) where deleted_at is null;

-- Prevent circular parent relationships at the database layer
create or replace function public.prevent_containment_cycle()
returns trigger
language plpgsql
as $$
declare
  cycle_found boolean;
begin
  if new.parent_id is null then
    return new;
  end if;

  if new.parent_id = new.id then
    raise exception 'Circular containment hierarchy is not allowed';
  end if;

  with recursive ancestors as (
    select id, parent_id
    from public.containment_nodes
    where id = new.parent_id
    union all
    select n.id, n.parent_id
    from public.containment_nodes n
    join ancestors a on a.parent_id = n.id
  )
  select exists (select 1 from ancestors where id = new.id) into cycle_found;

  if cycle_found then
    raise exception 'Circular containment hierarchy is not allowed';
  end if;

  return new;
end;
$$;

drop trigger if exists trg_prevent_containment_cycle on public.containment_nodes;
create trigger trg_prevent_containment_cycle
before insert or update of parent_id on public.containment_nodes
for each row execute function public.prevent_containment_cycle();

-- 6. Belongings
create table if not exists public.belongings (
  id uuid primary key default gen_random_uuid(),
  space_id uuid not null references public.spaces(id) on delete cascade,
  name text not null check (length(trim(name)) > 0),
  name_ar text,
  description text,
  category text not null default 'other',
  tags text[] not null default '{}',
  color text,
  tracking_mode text not null default 'individual' check (tracking_mode in ('individual', 'quantity')),
  total_quantity integer not null default 1 check (total_quantity >= 0),
  unit text,
  is_container boolean not null default false,
  container_node_id uuid unique references public.containment_nodes(id) on delete set null,
  owner_member_id uuid references auth.users(id) on delete set null,
  owner_label text,
  notes text,
  last_accessed_at timestamptz,
  version integer not null default 1,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create index if not exists idx_belongings_space on public.belongings(space_id) where deleted_at is null;

-- 7. Quantity & Location Allocations (single source of truth for where a belonging is)
create table if not exists public.item_allocations (
  id uuid primary key default gen_random_uuid(),
  space_id uuid not null references public.spaces(id) on delete cascade,
  belonging_id uuid not null references public.belongings(id) on delete cascade,
  node_id uuid references public.containment_nodes(id) on delete set null, -- NULL when state is 'unknown' or 'lent'
  state text not null default 'stored' check (state in ('stored', 'unknown', 'lent')),
  lent_to text,
  quantity integer not null default 1 check (quantity > 0),
  updated_at timestamptz not null default now()
);

create index if not exists idx_allocations_belonging on public.item_allocations(belonging_id);
create index if not exists idx_allocations_node on public.item_allocations(node_id);

-- 8. Photos (linked to belongings or containment nodes; stored in private bucket)
create table if not exists public.photos (
  id uuid primary key default gen_random_uuid(),
  space_id uuid not null references public.spaces(id) on delete cascade,
  belonging_id uuid references public.belongings(id) on delete cascade,
  node_id uuid references public.containment_nodes(id) on delete cascade,
  storage_path text not null,
  thumb_path text,
  image_hash text,
  is_primary boolean not null default false,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  check ((belonging_id is not null) or (node_id is not null))
);

-- 9. Movement History (append-only audit trail)
create table if not exists public.movement_history (
  id uuid primary key default gen_random_uuid(),
  space_id uuid not null references public.spaces(id) on delete cascade,
  belonging_id uuid references public.belongings(id) on delete cascade,
  node_id uuid references public.containment_nodes(id) on delete cascade,
  from_node_id uuid references public.containment_nodes(id) on delete set null,
  to_node_id uuid references public.containment_nodes(id) on delete set null,
  from_state text not null default 'stored',
  to_state text not null default 'stored',
  lent_to text,
  quantity integer not null default 1 check (quantity > 0),
  moved_by uuid references auth.users(id) on delete set null,
  moved_by_name text not null default '',
  note text,
  operation_id uuid unique,
  moved_at timestamptz not null default now()
);

create index if not exists idx_movements_space_time on public.movement_history(space_id, moved_at desc);

-- 10. Trips, Bags, Packing Entries & Templates
create table if not exists public.trips (
  id uuid primary key default gen_random_uuid(),
  space_id uuid not null references public.spaces(id) on delete cascade,
  name text not null,
  destination text not null default '',
  departure_date date not null,
  return_date date,
  travelers text[] not null default '{}',
  notes text,
  status text not null default 'upcoming' check (status in ('upcoming', 'active', 'returned')),
  version integer not null default 1,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table if not exists public.trip_bags (
  id uuid primary key default gen_random_uuid(),
  space_id uuid not null references public.spaces(id) on delete cascade,
  trip_id uuid not null references public.trips(id) on delete cascade,
  container_node_id uuid not null references public.containment_nodes(id) on delete cascade,
  label text not null,
  unique (trip_id, container_node_id)
);

create table if not exists public.packing_entries (
  id uuid primary key default gen_random_uuid(),
  space_id uuid not null references public.spaces(id) on delete cascade,
  trip_id uuid not null references public.trips(id) on delete cascade,
  belonging_id uuid references public.belongings(id) on delete set null,
  custom_name text,
  quantity integer not null default 1 check (quantity > 0),
  state text not null default 'planned' check (state in ('planned', 'packed', 'unpacked', 'skipped')),
  needs_purchase boolean not null default false,
  trip_bag_id uuid references public.trip_bags(id) on delete set null,
  previous_node_id uuid references public.containment_nodes(id) on delete set null,
  note text,
  version integer not null default 1,
  updated_at timestamptz not null default now()
);

create table if not exists public.packing_templates (
  id uuid primary key default gen_random_uuid(),
  space_id uuid not null references public.spaces(id) on delete cascade,
  name text not null,
  items jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);

-- 11. Idempotency & AI Analysis Cache
create table if not exists public.processed_operations (
  operation_id uuid primary key,
  space_id uuid not null references public.spaces(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  processed_at timestamptz not null default now()
);

create table if not exists public.ai_analysis_cache (
  id uuid primary key default gen_random_uuid(),
  space_id uuid not null references public.spaces(id) on delete cascade,
  image_hash text not null,
  model text not null,
  result jsonb not null,
  created_at timestamptz not null default now(),
  unique (space_id, image_hash, model)
);

-- ============================================================================
-- Authorization Helper Functions (SECURITY DEFINER to avoid recursive RLS)
-- ============================================================================

create or replace function public.is_space_member(p_space_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.space_memberships sm
    where sm.space_id = p_space_id
      and sm.user_id = auth.uid()
  );
$$;

create or replace function public.has_space_role(p_space_id uuid, p_roles text[])
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.space_memberships sm
    where sm.space_id = p_space_id
      and sm.user_id = auth.uid()
      and sm.role = any(p_roles)
  );
$$;

-- ============================================================================
-- Enable RLS & Policies
-- ============================================================================

alter table public.profiles enable row level security;
alter table public.spaces enable row level security;
alter table public.space_memberships enable row level security;
alter table public.space_invitations enable row level security;
alter table public.containment_nodes enable row level security;
alter table public.belongings enable row level security;
alter table public.item_allocations enable row level security;
alter table public.photos enable row level security;
alter table public.movement_history enable row level security;
alter table public.trips enable row level security;
alter table public.trip_bags enable row level security;
alter table public.packing_entries enable row level security;
alter table public.packing_templates enable row level security;
alter table public.processed_operations enable row level security;
alter table public.ai_analysis_cache enable row level security;

-- Profiles: users read/update only their own profile
create policy "profiles_select_own" on public.profiles
  for select using (id = auth.uid());
create policy "profiles_upsert_own" on public.profiles
  for all using (id = auth.uid()) with check (id = auth.uid());

-- Spaces: visible only to members; only owners update/delete
create policy "spaces_select_member" on public.spaces
  for select using (public.is_space_member(id));
create policy "spaces_insert_authenticated" on public.spaces
  for insert with check (created_by = auth.uid());
create policy "spaces_update_owner" on public.spaces
  for update using (public.has_space_role(id, array['owner']))
  with check (public.has_space_role(id, array['owner']));

-- Space memberships: members can list fellow members; only owners manage roles
create policy "memberships_select_member" on public.space_memberships
  for select using (public.is_space_member(space_id));
create policy "memberships_insert_owner_or_creator" on public.space_memberships
  for insert with check (
    public.has_space_role(space_id, array['owner'])
    or (
      user_id = auth.uid()
      and role = 'owner'
      and exists (select 1 from public.spaces s where s.id = space_id and s.created_by = auth.uid())
    )
  );
create policy "memberships_update_owner" on public.space_memberships
  for update using (public.has_space_role(space_id, array['owner']))
  with check (public.has_space_role(space_id, array['owner']));
create policy "memberships_delete_owner_or_self" on public.space_memberships
  for delete using (public.has_space_role(space_id, array['owner']) or user_id = auth.uid());

-- Invitations: owners manage invitations
create policy "invitations_owner_all" on public.space_invitations
  for all using (public.has_space_role(space_id, array['owner']))
  with check (public.has_space_role(space_id, array['owner']));

-- Space-scoped data policies (Read: any member; Write: owner or editor)
create policy "nodes_select" on public.containment_nodes
  for select using (public.is_space_member(space_id));
create policy "nodes_write" on public.containment_nodes
  for all using (public.has_space_role(space_id, array['owner', 'editor']))
  with check (public.has_space_role(space_id, array['owner', 'editor']));

create policy "belongings_select" on public.belongings
  for select using (public.is_space_member(space_id));
create policy "belongings_write" on public.belongings
  for all using (public.has_space_role(space_id, array['owner', 'editor']))
  with check (public.has_space_role(space_id, array['owner', 'editor']));

create policy "allocations_select" on public.item_allocations
  for select using (public.is_space_member(space_id));
create policy "allocations_write" on public.item_allocations
  for all using (public.has_space_role(space_id, array['owner', 'editor']))
  with check (public.has_space_role(space_id, array['owner', 'editor']));

create policy "photos_select" on public.photos
  for select using (public.is_space_member(space_id));
create policy "photos_write" on public.photos
  for all using (public.has_space_role(space_id, array['owner', 'editor']))
  with check (public.has_space_role(space_id, array['owner', 'editor']));

create policy "movements_select" on public.movement_history
  for select using (public.is_space_member(space_id));
create policy "movements_insert" on public.movement_history
  for insert with check (public.has_space_role(space_id, array['owner', 'editor']));

create policy "trips_select" on public.trips
  for select using (public.is_space_member(space_id));
create policy "trips_write" on public.trips
  for all using (public.has_space_role(space_id, array['owner', 'editor']))
  with check (public.has_space_role(space_id, array['owner', 'editor']));

create policy "trip_bags_select" on public.trip_bags
  for select using (public.is_space_member(space_id));
create policy "trip_bags_write" on public.trip_bags
  for all using (public.has_space_role(space_id, array['owner', 'editor']))
  with check (public.has_space_role(space_id, array['owner', 'editor']));

create policy "packing_entries_select" on public.packing_entries
  for select using (public.is_space_member(space_id));
create policy "packing_entries_write" on public.packing_entries
  for all using (public.has_space_role(space_id, array['owner', 'editor']))
  with check (public.has_space_role(space_id, array['owner', 'editor']));

create policy "packing_templates_select" on public.packing_templates
  for select using (public.is_space_member(space_id));
create policy "packing_templates_write" on public.packing_templates
  for all using (public.has_space_role(space_id, array['owner', 'editor']))
  with check (public.has_space_role(space_id, array['owner', 'editor']));

create policy "processed_ops_member" on public.processed_operations
  for all using (public.has_space_role(space_id, array['owner', 'editor']))
  with check (public.has_space_role(space_id, array['owner', 'editor']) and user_id = auth.uid());

create policy "ai_cache_member" on public.ai_analysis_cache
  for all using (public.is_space_member(space_id))
  with check (public.has_space_role(space_id, array['owner', 'editor']));

-- ============================================================================
-- Atomic, Idempotent Movement RPC
-- ============================================================================

create or replace function public.move_belonging_atomic(
  p_operation_id uuid,
  p_space_id uuid,
  p_belonging_id uuid,
  p_from_node_id uuid,
  p_to_node_id uuid,
  p_to_state text,
  p_lent_to text,
  p_quantity integer,
  p_note text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_source_alloc public.item_allocations%rowtype;
  v_belonging public.belongings%rowtype;
begin
  if v_user_id is null or not public.has_space_role(p_space_id, array['owner', 'editor']) then
    raise exception 'Unauthorized space mutation';
  end if;

  if p_quantity is null or p_quantity <= 0 then
    raise exception 'Quantity must be positive';
  end if;

  -- Idempotency check
  if exists (select 1 from public.processed_operations where operation_id = p_operation_id) then
    return jsonb_build_object('status', 'already_processed');
  end if;

  select * into v_belonging
  from public.belongings
  where id = p_belonging_id and space_id = p_space_id and deleted_at is null
  for update;

  if not found then
    raise exception 'Belonging not found';
  end if;

  -- If movable container, move the node itself so all descendants inherit new parent
  if v_belonging.is_container and v_belonging.container_node_id is not null then
    update public.containment_nodes
    set parent_id = p_to_node_id, version = version + 1, updated_at = now()
    where id = v_belonging.container_node_id and space_id = p_space_id;
  end if;

  -- Update or split item_allocations
  select * into v_source_alloc
  from public.item_allocations
  where belonging_id = p_belonging_id
    and space_id = p_space_id
    and (node_id is not distinct from p_from_node_id)
  limit 1
  for update;

  if found then
    if v_source_alloc.quantity < p_quantity then
      raise exception 'Insufficient quantity in source location';
    elsif v_source_alloc.quantity = p_quantity then
      delete from public.item_allocations where id = v_source_alloc.id;
    else
      update public.item_allocations
      set quantity = quantity - p_quantity, updated_at = now()
      where id = v_source_alloc.id;
    end if;
  end if;

  insert into public.item_allocations (space_id, belonging_id, node_id, state, lent_to, quantity)
  values (p_space_id, p_belonging_id, p_to_node_id, p_to_state, p_lent_to, p_quantity);

  insert into public.movement_history (
    space_id, belonging_id, node_id, from_node_id, to_node_id,
    from_state, to_state, lent_to, quantity, moved_by, note, operation_id
  )
  values (
    p_space_id, p_belonging_id, v_belonging.container_node_id, p_from_node_id, p_to_node_id,
    coalesce(v_source_alloc.state, 'stored'), p_to_state, p_lent_to, p_quantity, v_user_id, p_note, p_operation_id
  );

  update public.belongings set version = version + 1, updated_at = now() where id = p_belonging_id;

  insert into public.processed_operations (operation_id, space_id, user_id)
  values (p_operation_id, p_space_id, v_user_id);

  return jsonb_build_object('status', 'ok');
end;
$$;

-- ============================================================================
-- Private Storage Bucket & Space-Scoped Policies
-- ============================================================================

insert into storage.buckets (id, name, public)
values ('space-photos', 'space-photos', false)
on conflict (id) do nothing;

-- Storage client policies intentionally deferred until authorization is verified.

-- Alpha release gate: client access stays disabled until authorization and sync are verified.
revoke all privileges on table public.profiles, public.spaces, public.space_memberships, public.space_invitations, public.containment_nodes, public.belongings, public.item_allocations, public.photos, public.movement_history, public.trips, public.trip_bags, public.packing_entries, public.packing_templates, public.processed_operations, public.ai_analysis_cache from public, anon, authenticated;
revoke execute on function public.is_space_member(uuid), public.has_space_role(uuid,text[]), public.move_belonging_atomic(uuid,uuid,uuid,uuid,uuid,text,text,integer,text), public.prevent_containment_cycle() from public, anon, authenticated;
