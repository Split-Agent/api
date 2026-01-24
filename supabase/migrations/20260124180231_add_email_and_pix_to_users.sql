-- Add email and pix_key columns to users table
alter table public.users 
add column if not exists email text,
add column if not exists pix_key text;
