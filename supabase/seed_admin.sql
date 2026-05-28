-- ============================================================
-- Seed: Create initial admin user
-- Run this in Supabase Dashboard → SQL Editor
-- Change email/password below before running
-- ============================================================

-- Create auth user with admin role in metadata
-- The handle_new_user trigger reads raw_user_meta_data->>'role'
-- and creates the public.users record with role='administrator'
INSERT INTO auth.users (
  instance_id,
  id,
  aud,
  role,
  email,
  encrypted_password,
  email_confirmed_at,
  recovery_sent_at,
  last_sign_in_at,
  raw_app_meta_data,
  raw_user_meta_data,
  created_at,
  updated_at,
  confirmation_token,
  email_change,
  email_change_token_new,
  recovery_token
)
VALUES (
  '00000000-0000-0000-0000-000000000000',
  gen_random_uuid(),
  'authenticated',
  'authenticated',
  'bilalahmedkhatri@outlook.com',
  crypt('Huriya)2', gen_salt('bf')),
  now(),
  now(),
  now(),
  '{"provider":"email","providers":["email"]}',
  '{"name":"Admin","role":"administrator"}',
  now(),
  now(),
  '',
  '',
  '',
  ''
);

-- Verify the user was created
SELECT id, email, role, status FROM public.users WHERE email = 'bilalahmedkhatri@outlook.com';
