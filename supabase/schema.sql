-- Danfrost Supabase SQL Schema
-- Run this in Supabase Dashboard -> SQL Editor -> New Query

-- 1. Admin users table (stores admin credentials and profile info)
create table if not exists admins (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  email text unique not null,
  password_hash text not null,
  role text not null default 'admin' check (role in ('super_admin', 'admin', 'editor')),
  is_active boolean not null default true,
  last_login_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 2. Pages metadata (maps to your static HTML pages by slug)
create table if not exists pages (
  id uuid primary key default gen_random_uuid(),
  slug text unique not null,              -- e.g. 'index', 'about', 'coffee-machine'
  title text not null,
  meta_description text default '',
  updated_by uuid references admins(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 3. Editable sections inside each page
create table if not exists page_sections (
  id uuid primary key default gen_random_uuid(),
  page_id uuid not null references pages(id) on delete cascade,
  section_key text not null,              -- e.g. 'hero_title', 'hero_subtitle'
  content_type text not null default 'text' check (content_type in ('text', 'html', 'image')),
  content_value text not null default '',
  sort_order int not null default 0,
  updated_by uuid references admins(id) on delete set null,
  updated_at timestamptz not null default now(),
  unique (page_id, section_key)
);

-- Enable Row Level Security (RLS) so public anon keys cannot read/write admins
alter table admins enable row level security;
alter table pages enable row level security;
alter table page_sections enable row level security;

-- Public read-only access for published pages and sections (backend uses service_role key)
drop policy if exists "Public can read pages" on pages;
create policy "Public can read pages"
  on pages for select
  using (true);

drop policy if exists "Public can read page_sections" on page_sections;
create policy "Public can read page_sections"
  on page_sections for select
  using (true);
