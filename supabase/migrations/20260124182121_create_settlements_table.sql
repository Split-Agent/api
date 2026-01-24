-- Create settlements table
create table if not exists public.settlements (
  id uuid default gen_random_uuid() primary key,
  group_id uuid not null references public.groups(id) on delete cascade,
  from_user_id uuid not null references public.users(id),
  to_user_id uuid not null references public.users(id),
  amount_cents int not null check (amount_cents > 0),
  status text not null default 'pending' check (status in ('pending', 'paid', 'cancelled')),
  paid_at timestamp with time zone,
  pix_code text,
  created_at timestamp with time zone default now(),
  updated_at timestamp with time zone default now()
);

-- Add indexes for performance
create index if not exists idx_settlements_group_id on public.settlements(group_id);
create index if not exists idx_settlements_from_user_id on public.settlements(from_user_id);
create index if not exists idx_settlements_to_user_id on public.settlements(to_user_id);
