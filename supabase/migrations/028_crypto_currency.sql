-- ============================================================
-- Migration 028: Add crypto_currency column to deposits
-- Tracks which cryptocurrency was used (BTC, ETH, USDT)
-- ============================================================
alter table public.deposits
  add column if not exists crypto_currency text
  check (crypto_currency in ('BTC', 'ETH', 'USDT'));
