-- ============================================================
-- Migration 034: Drop old 5-param submit_deposit overload
-- that conflicts with the 6-param version from 032
-- ============================================================

drop function if exists public.submit_deposit(numeric, text, text, text, text);
