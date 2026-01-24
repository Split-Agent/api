-- Create expenses table
create table if not exists public.expenses (
  id uuid default gen_random_uuid() primary key,
  group_id uuid not null references public.groups(id) on delete cascade,
  description text not null,
  amount_cents int not null check (amount_cents > 0),
  paid_by_user_id uuid not null references public.users(id),
  created_at timestamp with time zone default now(),
  updated_at timestamp with time zone default now()
);

-- Add indexes for performance
create index if not exists idx_expenses_group_id on public.expenses(group_id);
create index if not exists idx_expenses_paid_by_user_id on public.expenses(paid_by_user_id);
