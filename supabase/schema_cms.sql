-- Danfrost Full CMS Schema Extension
-- Run this in Supabase Dashboard -> SQL Editor -> New Query

-- 1. Add username to admins table (for username + password login)
alter table admins
  add column if not exists username text unique;

-- Update role check to support super_admin, admin, editor, viewer
alter table admins drop constraint if exists admins_role_check;
alter table admins
  add constraint admins_role_check check (role in ('super_admin', 'admin', 'editor', 'viewer'));

-- 2. Extend pages table with SEO, status, and editable HTML content
alter table pages
  add column if not exists status text not null default 'published' check (status in ('published', 'draft')),
  add column if not exists seo_title text default '',
  add column if not exists canonical_url text default '',
  add column if not exists robots text default 'index, follow',
  add column if not exists og_title text default '',
  add column if not exists og_description text default '',
  add column if not exists og_image text default '',
  add column if not exists og_image_alt text default '',
  add column if not exists structured_data text default '',
  add column if not exists body_html text default '';

-- 3. Products table
create table if not exists products (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text unique not null,
  main_category text not null default '',
  subcategory text default '',
  status text not null default 'draft' check (status in ('published', 'draft')),
  short_description text default '',
  detailed_description text default '',
  key_features jsonb not null default '[]'::jsonb,
  images jsonb not null default '[]'::jsonb,
  price text default '',
  updated_by uuid references admins(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 4. Media / Image Library table
create table if not exists media (
  id uuid primary key default gen_random_uuid(),
  filename text not null,
  url text not null,
  folder text default 'Website images',
  alt_text text default '',
  size_bytes int default 0,
  dimensions text default '',
  uploaded_by uuid references admins(id) on delete set null,
  created_at timestamptz not null default now()
);

-- 5. Site Settings (Header, Footer, Main Menu, General Settings)
create table if not exists site_settings (
  key text primary key,
  value jsonb not null default '{}'::jsonb,
  updated_by uuid references admins(id) on delete set null,
  updated_at timestamptz not null default now()
);

-- 6. Enquiries / Leads table
create table if not exists enquiries (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  email text default '',
  phone text default '',
  company text default '',
  product text default '',
  source text default '/',
  message text default '',
  status text not null default 'New' check (status in ('New', 'Pending', 'Resolved', 'Spam')),
  assigned_to uuid references admins(id) on delete set null,
  internal_notes text default '',
  is_spam boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 7. Admin Activity Log
create table if not exists admin_activity (
  id uuid primary key default gen_random_uuid(),
  admin_id uuid references admins(id) on delete set null,
  username text not null,
  action text not null,
  target text default '',
  created_at timestamptz not null default now()
);

-- Enable RLS on all new tables
alter table products enable row level security;
alter table media enable row level security;
alter table site_settings enable row level security;
alter table enquiries enable row level security;
alter table admin_activity enable row level security;

-- Grant privileges to service_role (backend)
grant usage on schema public to service_role, anon, authenticated;
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;
