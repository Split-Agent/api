-- Rename provider_id to external_id in groups table
alter table public.groups 
rename column provider_id to external_id;
