-- Users table (pessoa única)
create table if not exists public.users (
  id uuid default gen_random_uuid() primary key,
  name text not null,
  created_at timestamp with time zone default now(),
  updated_at timestamp with time zone default now()
);

-- User providers (telegram, whatsapp, email vinculados ao user)
create table if not exists public.user_providers (
  id uuid default gen_random_uuid() primary key,
  user_id uuid references public.users(id) on delete cascade,
  provider text not null,
  provider_id text not null,
  username text,
  metadata jsonb default '{}',
  created_at timestamp with time zone default now(),
  unique(provider, provider_id)
);

create index if not exists idx_user_providers_user_id on public.user_providers(user_id);
create index if not exists idx_user_providers_provider on public.user_providers(provider, provider_id);

-- Groups table
create table if not exists public.groups (
  id uuid default gen_random_uuid() primary key,
  provider text not null,
  provider_id text not null,
  title text,
  created_at timestamp with time zone default now(),
  updated_at timestamp with time zone default now(),
  unique(provider, provider_id)
);

create index if not exists idx_groups_provider on public.groups(provider, provider_id);

-- Group members
create table if not exists public.group_members (
  id uuid default gen_random_uuid() primary key,
  group_id uuid references public.groups(id) on delete cascade,
  user_id uuid references public.users(id) on delete cascade,
  joined_at timestamp with time zone default now(),
  unique(group_id, user_id)
);

create index if not exists idx_group_members_group_id on public.group_members(group_id);
create index if not exists idx_group_members_user_id on public.group_members(user_id);

-- Add foreign keys to messages table
alter table public.messages
  add constraint fk_messages_user
  foreign key (user_id) references public.users(id) on delete set null;

alter table public.messages
  add constraint fk_messages_group
  foreign key (group_id) references public.groups(id) on delete set null;
