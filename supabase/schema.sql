-- =====================================================================
-- Relay — 6-Store Product Transfer Tracker
-- Supabase Schema + Realtime + Seed Data
-- Run this once in Supabase Dashboard -> SQL Editor -> New Query -> Run
-- =====================================================================

-- 1. Stores (6 retail locations)
create table if not exists public.stores (
  id text primary key,
  code text not null,
  name text not null,
  short_name text not null,
  district text not null default '',
  manager text not null default '',
  color text not null default '#1B4D7A',
  capacity integer not null default 40,
  map_x integer not null default 480,
  map_y integer not null default 220,
  sort_order integer not null default 0,
  updated_at timestamptz not null default now()
);

-- 2. Products / Transfers
create table if not exists public.products (
  id text primary key,
  sku text not null,
  name text not null,
  category text not null default 'General',
  quantity integer not null default 1 check (quantity >= 1),
  unit text not null default 'units',
  original_location text not null references public.stores(id) on update cascade,
  current_location text not null references public.stores(id) on update cascade,
  target_location text not null references public.stores(id) on update cascade,
  status text not null default 'pending'
    check (status in ('pending', 'dispatched', 'in_transit', 'delayed', 'delivered')),
  priority text not null default 'normal'
    check (priority in ('low', 'normal', 'high', 'urgent')),
  ship_date date,
  target_date date,
  pinned_note text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  updated_by text not null default 'Team Member'
);

-- 3. Notes & Audit History (normalized so concurrent posts never collide)
create table if not exists public.notes (
  id text primary key,
  product_id text not null references public.products(id) on delete cascade,
  type text not null default 'note' check (type in ('note', 'system')),
  author text not null default 'Team Member',
  author_color text not null default '#1B4D7A',
  store text,
  text text not null,
  tag text not null default 'Note',
  created_at timestamptz not null default now()
);

create index if not exists idx_notes_product_created on public.notes (product_id, created_at asc);
create index if not exists idx_products_updated on public.products (updated_at desc);

-- 4. Table Permissions & Row Level Security (RLS)
-- NOTE: Newer Supabase projects require explicit GRANTs for anon/authenticated.
-- For tighter security in production, enable Supabase Auth and replace `true`
-- with `auth.role() = 'authenticated'` (and revoke anon grants).
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on table public.stores, public.products, public.notes to anon, authenticated;

alter table public.stores enable row level security;
alter table public.products enable row level security;
alter table public.notes enable row level security;

drop policy if exists "relay_stores_all" on public.stores;
create policy "relay_stores_all" on public.stores for all to anon, authenticated using (true) with check (true);

drop policy if exists "relay_products_all" on public.products;
create policy "relay_products_all" on public.products for all to anon, authenticated using (true) with check (true);

drop policy if exists "relay_notes_all" on public.notes;
create policy "relay_notes_all" on public.notes for all to anon, authenticated using (true) with check (true);

-- 5. Enable Realtime updates for all 3 tables
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'stores'
  ) then
    alter publication supabase_realtime add table public.stores;
  end if;
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'products'
  ) then
    alter publication supabase_realtime add table public.products;
  end if;
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'notes'
  ) then
    alter publication supabase_realtime add table public.notes;
  end if;
end $$;

-- 6. Seed 6 stores
insert into public.stores (id, code, name, short_name, district, manager, color, capacity, map_x, map_y, sort_order) values
  ('DTN', 'DTN', 'Downtown Flagship', 'Downtown',   'Market St · SF',              'Elena Morales', '#1B4D7A', 60,  495, 195, 1),
  ('NOR', 'NOR', 'Northside Gallery', 'Northside',  'Chestnut St · Marina',        'Marcus Chen',   '#2F6F5E', 40,  255, 98,  2),
  ('WST', 'WST', 'Westlake Plaza',    'Westlake',   'Ocean Ave · West',            'Priya Nair',    '#8C5A2B', 45,  160, 280, 3),
  ('EST', 'EST', 'Eastport Commons',  'Eastport',   'Embarcadero · Pier 14',       'Devon Brooks',  '#5B6270', 50,  735, 120, 4),
  ('HTH', 'HTH', 'Hawthorne Studio',  'Hawthorne',  'Division St · Design Dist.',  'Hannah Sato',   '#9A3D4B', 38,  540, 365, 5),
  ('BAY', 'BAY', 'Harbor Warehouse',  'Harbor Hub', 'Pier 24 · Central Depot',     'Tomas Alvarez', '#3D5A80', 120, 810, 315, 6)
on conflict (id) do nothing;

-- 7. Seed sample products & transfers
insert into public.products (id, sku, name, category, quantity, unit, original_location, current_location, target_location, status, priority, ship_date, target_date, pinned_note, created_at, updated_at, updated_by) values
  ('prd_1001', 'FRN-4028', 'Alder Lounge Chair (Oat Linen)',     'Furniture',     4,  'units',  'BAY', 'DTN', 'WST', 'in_transit', 'high',   '2026-12-22', '2026-12-26', 'VIP showroom floor refresh at Westlake. Wrap brass legs separately before loading onto the afternoon van.', now() - interval '74 hours', now() - interval '72 minutes', 'Elena Morales'),
  ('prd_1002', 'LGT-1184', 'Brushed Brass Linear Pendant 48"',   'Lighting',      6,  'boxes',  'EST', 'EST', 'NOR', 'delayed',    'urgent', '2026-12-20', '2026-12-23', 'Hold lifted after canopy bracket replacement arrived. Needs expedited courier to Northside Gallery.',     now() - interval '125 hours', now() - interval '24 minutes', 'Devon Brooks'),
  ('prd_1003', 'CER-8820', 'Kinto Stoneware Espresso Set (6pc)', 'Homeware',      18, 'sets',   'BAY', 'HTH', 'HTH', 'delivered',  'normal', '2026-12-19', '2026-12-23', 'Received intact and checked into backroom shelf C4. Ready for weekend table display.',                    now() - interval '148 hours', now() - interval '19 hours',   'Hannah Sato'),
  ('prd_1004', 'TEX-3310', 'Merino Bouclé Throw — Warm Fog',     'Textiles',      24, 'units',  'NOR', 'DTN', 'EST', 'in_transit', 'normal', '2026-12-24', '2026-12-27', 'Rebalancing post-holiday stock from Northside to Eastport waterfront display.',                           now() - interval '30 hours', now() - interval '168 minutes','Marcus Chen'),
  ('prd_1005', 'AUD-5502', 'Acoustic Felt Wall Panels (Charcoal)','Architectural',12, 'packs',  'WST', 'BAY', 'DTN', 'dispatched', 'normal', '2026-12-25', '2026-12-28', 'Leftover unopened packs from Westlake listening room remodel returning via Harbor.',                       now() - interval '16 hours', now() - interval '270 minutes','Priya Nair'),
  ('prd_1006', 'FRN-7120', 'White Oak Dining Bench 72"',         'Furniture',     2,  'units',  'DTN', 'HTH', 'NOR', 'in_transit', 'high',   '2026-12-23', '2026-12-26', 'Keep flat on padded blankets — oiled oak top is sensitive to moisture.',                                  now() - interval '54 hours', now() - interval '186 minutes','Hannah Sato'),
  ('prd_1007', 'APP-2091', 'Canvas Weekender Tote (Moss)',       'Accessories',   15, 'units',  'BAY', 'BAY', 'EST', 'pending',    'normal', '2026-12-26', '2026-12-29', 'Picking queued for Dec 26 morning shift. Include brass luggage tags inside pocket.',                      now() - interval '9 hours',  now() - interval '6 hours',    'Tomas Alvarez'),
  ('prd_1008', 'FRN-4095', 'Travertine Plinth Side Table',       'Furniture',     3,  'units',  'HTH', 'WST', 'WST', 'delivered',  'high',   '2026-12-18', '2026-12-22', 'Two units placed in front window vignette; third held wrapped in stockroom.',                             now() - interval '170 hours',now() - interval '42 hours',   'Priya Nair'),
  ('prd_1009', 'OPT-6140', 'Arched Floor Mirror — Smoked Oak',   'Decor',         2,  'crates', 'NOR', 'NOR', 'BAY', 'dispatched', 'high',   '2026-12-25', '2026-12-27', 'Glass crates MUST remain upright. Lift-gate van booked for 3:00 PM pickup.',                              now() - interval '12 hours', now() - interval '54 minutes', 'Marcus Chen'),
  ('prd_1010', 'KIT-9421', 'Cast Iron Dutch Oven 5.5qt (Slate)', 'Homeware',      9,  'boxes',  'EST', 'DTN', 'DTN', 'delivered',  'normal', '2026-12-21', '2026-12-24', 'Emergency replenishment after weekend cooking demo sold out all floor stock.',                            now() - interval '98 hours', now() - interval '10 hours',   'Elena Morales'),
  ('prd_1011', 'LGT-1290', 'Opal Glass Table Lamp (Matte Black)','Lighting',      8,  'boxes',  'WST', 'EST', 'HTH', 'delayed',    'high',   '2026-12-21', '2026-12-24', 'Misrouted to Eastport on Dec 23 van. Flagged for morning transfer down to Hawthorne.',                    now() - interval '102 hours',now() - interval '108 minutes','Devon Brooks'),
  ('prd_1012', 'FRN-5018', 'Sculpted Walnut Stool (Pair)',       'Furniture',     5,  'pairs',  'HTH', 'BAY', 'NOR', 'in_transit', 'normal', '2026-12-23', '2026-12-27', 'Check felt glide pads upon receipt at Northside.',                                                        now() - interval '48 hours', now() - interval '432 minutes','Tomas Alvarez')
on conflict (id) do nothing;

-- 8. Seed notes & activity entries
insert into public.notes (id, product_id, type, author, author_color, store, text, tag, created_at) values
  ('nt_1',  'prd_1001', 'system', 'Tomas Alvarez', '#3D5A80', 'BAY', 'Created transfer from Harbor Warehouse to Westlake Plaza (4 units).', 'Created', now() - interval '74 hours'),
  ('nt_2',  'prd_1001', 'note',   'Tomas Alvarez', '#3D5A80', 'BAY', 'All four cartons inspected and sealed with corner guards. No fabric blemishes.', 'Verified', now() - interval '68 hours'),
  ('nt_3',  'prd_1001', 'system', 'Elena Morales', '#1B4D7A', 'DTN', 'Moved current location from Harbor Warehouse → Downtown Flagship (consolidation stop).', 'Location', now() - interval '5 hours'),
  ('nt_4',  'prd_1001', 'note',   'Elena Morales', '#1B4D7A', 'DTN', 'Staged at Bay 2 awaiting cross-town courier. Expected at Westlake before 11 AM tomorrow.', 'Transfer Ready', now() - interval '72 minutes'),
  ('nt_5',  'prd_1002', 'system', 'Devon Brooks',  '#5B6270', 'EST', 'Created transfer from Eastport Commons to Northside Gallery (6 boxes).', 'Created', now() - interval '125 hours'),
  ('nt_6',  'prd_1002', 'note',   'Devon Brooks',  '#5B6270', 'EST', 'Paused dispatch — one box was missing mounting canopy hardware. Replacement pulled from display stock.', 'Delay', now() - interval '26 hours'),
  ('nt_7',  'prd_1002', 'note',   'Marcus Chen',   '#2F6F5E', 'NOR', 'Installer is confirmed for Dec 27 morning. Please message when courier scans out.', 'Customer Hold', now() - interval '24 minutes'),
  ('nt_8',  'prd_1003', 'system', 'Tomas Alvarez', '#3D5A80', 'BAY', 'Created transfer from Harbor Warehouse to Hawthorne Studio (18 sets).', 'Created', now() - interval '148 hours'),
  ('nt_9',  'prd_1003', 'system', 'Hannah Sato',   '#9A3D4B', 'HTH', 'Arrived at target location Hawthorne Studio. Status changed to Delivered.', 'Delivered', now() - interval '19 hours'),
  ('nt_10', 'prd_1003', 'note',   'Hannah Sato',   '#9A3D4B', 'HTH', 'Zero breakage across all 18 sets. Logged into POS receiving sheet #419.', 'Verified', now() - interval '19 hours'),
  ('nt_11', 'prd_1004', 'system', 'Marcus Chen',   '#2F6F5E', 'NOR', 'Created transfer from Northside Gallery to Eastport Commons (24 units).', 'Created', now() - interval '30 hours'),
  ('nt_12', 'prd_1004', 'note',   'Elena Morales', '#1B4D7A', 'DTN', 'Cross-docked at Downtown with the evening shuttle manifest #88.', 'Condition', now() - interval '168 minutes'),
  ('nt_13', 'prd_1005', 'system', 'Priya Nair',    '#8C5A2B', 'WST', 'Created transfer from Westlake Plaza to Downtown Flagship (12 packs).', 'Created', now() - interval '16 hours'),
  ('nt_14', 'prd_1005', 'note',   'Tomas Alvarez', '#3D5A80', 'BAY', 'Checked into Harbor rack B2. Scheduled on Monday morning flatbed route.', 'Transfer Ready', now() - interval '270 minutes'),
  ('nt_15', 'prd_1006', 'note',   'Hannah Sato',   '#9A3D4B', 'HTH', 'Transferred via Hawthorne briefly to swap out one bench with a smoother grain finish.', 'Condition', now() - interval '186 minutes'),
  ('nt_16', 'prd_1007', 'note',   'Tomas Alvarez', '#3D5A80', 'BAY', 'Waiting on updated SKU barcode labels from merchandising before sealing.', 'Transfer Ready', now() - interval '6 hours'),
  ('nt_17', 'prd_1008', 'system', 'Priya Nair',    '#8C5A2B', 'WST', 'Arrived at target location Westlake Plaza. Status changed to Delivered.', 'Delivered', now() - interval '42 hours'),
  ('nt_18', 'prd_1009', 'note',   'Marcus Chen',   '#2F6F5E', 'NOR', 'Both crates strapped on upright A-frame dolly at loading door.', 'Verified', now() - interval '54 minutes'),
  ('nt_19', 'prd_1010', 'system', 'Elena Morales', '#1B4D7A', 'DTN', 'Arrived at target location Downtown Flagship. Status changed to Delivered.', 'Delivered', now() - interval '10 hours'),
  ('nt_20', 'prd_1011', 'note',   'Devon Brooks',  '#5B6270', 'EST', 'Located all 8 cartons intact in Eastport overflow aisle. Repacked with orange Hawthorne tags.', 'Delay', now() - interval '108 minutes'),
  ('nt_21', 'prd_1012', 'note',   'Tomas Alvarez', '#3D5A80', 'BAY', 'Queued with afternoon Northside shuttle alongside mirror return run.', 'Transfer Ready', now() - interval '432 minutes')
on conflict (id) do nothing;
