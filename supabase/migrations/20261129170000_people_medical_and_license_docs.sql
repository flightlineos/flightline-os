alter table if exists public.profiles add column if not exists medical_class text, add column if not exists medical_doc_path text, add column if not exists driver_license_expires_at date, add column if not exists driver_license_doc_path text;
insert into storage.buckets (id, name, public) values ('person-documents', 'person-documents', false) on conflict (id) do nothing;
