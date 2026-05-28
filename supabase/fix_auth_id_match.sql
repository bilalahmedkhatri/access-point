-- ============================================================
-- Fix: Link public.users records to auth.users
-- Run this in Supabase Dashboard → SQL Editor
-- This matches public.users.email to auth.users.email and
-- updates auth_id to the correct value.
-- ============================================================

-- Step 1: Check current mismatches
SELECT
  u.id AS user_id,
  u.email AS user_email,
  u.auth_id AS current_auth_id,
  a.id AS auth_users_id,
  CASE WHEN u.auth_id = a.id THEN 'MATCH' ELSE 'MISMATCH' END AS status
FROM public.users u
JOIN auth.users a ON a.email = u.email
ORDER BY u.email;

-- Step 2: Fix — update public.users.auth_id to match auth.users.id
UPDATE public.users u
SET auth_id = a.id
FROM auth.users a
WHERE u.email = a.email
  AND (u.auth_id IS NULL OR u.auth_id != a.id);

-- Step 3: Create users that exist in auth but not in public.users
INSERT INTO public.users (auth_id, email, name, role, status, site_id)
SELECT
  a.id,
  a.email,
  COALESCE(a.raw_user_meta_data ->> 'name', split_part(a.email, '@', 1)),
  COALESCE((a.raw_user_meta_data ->> 'role')::public.user_role, 'client'::public.user_role),
  'active'::public.user_status,
  1
FROM auth.users a
WHERE NOT EXISTS (SELECT 1 FROM public.users u WHERE u.email = a.email);

-- Step 4: Verify fix
SELECT
  u.id, u.email, u.name, u.role, u.auth_id IS NOT NULL AS has_auth_id
FROM public.users u
ORDER BY u.id;
