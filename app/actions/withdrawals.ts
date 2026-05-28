"use server";

import { cookies } from "next/headers";
import { createClient } from "@/utils/supabase/server";

export interface PendingWithdrawal {
  id: number;
  user_id: number;
  user_name: string;
  phone: string;
  amount: number;
  method: string;
  account_number: string;
  admin_notes: string | null;
  created_at: string;
}

export interface HistoryWithdrawal {
  id: number;
  user_id: number;
  user_name: string;
  phone: string;
  amount: number;
  method: string;
  account_number: string;
  status: string;
  admin_notes: string | null;
  approved_by_name: string | null;
  created_at: string;
  updated_at: string;
}

export interface UserWithdrawalRecord {
  id: number;
  amount: number;
  method: string;
  account_number: string;
  phone: string;
  status: string;
  created_at: string;
  admin_notes: string | null;
}

export async function getPendingWithdrawals(): Promise<PendingWithdrawal[]> {
  const cookieStore = await cookies();
  const supabase = createClient(cookieStore);
  const { data, error } = await supabase.rpc("admin_get_pending_withdrawals", { p_site_id: null });
  if (error) throw new Error(error.message);
  return (data || []) as PendingWithdrawal[];
}

export async function getWithdrawalHistory(): Promise<HistoryWithdrawal[]> {
  const cookieStore = await cookies();
  const supabase = createClient(cookieStore);
  const { data, error } = await supabase.rpc("admin_get_withdrawal_history", { p_site_id: null });
  if (error) throw new Error(error.message);
  return (data || []) as HistoryWithdrawal[];
}

export async function approveWithdrawal(withdrawalId: number, adminNotes?: string): Promise<{ success: boolean; message: string }> {
  const cookieStore = await cookies();
  const supabase = createClient(cookieStore);
  const { data, error } = await supabase.rpc("admin_approve_withdrawal", {
    p_withdrawal_id: withdrawalId,
    p_admin_notes: adminNotes || null,
  });
  if (error) throw new Error(error.message);
  return data as { success: boolean; message: string };
}

export async function rejectWithdrawal(withdrawalId: number, adminNotes?: string): Promise<{ success: boolean; message: string }> {
  const cookieStore = await cookies();
  const supabase = createClient(cookieStore);
  const { data, error } = await supabase.rpc("admin_reject_withdrawal", {
    p_withdrawal_id: withdrawalId,
    p_admin_notes: adminNotes || null,
  });
  if (error) throw new Error(error.message);
  return data as { success: boolean; message: string };
}

export async function revertWithdrawal(withdrawalId: number): Promise<{ success: boolean; message: string }> {
  const cookieStore = await cookies();
  const supabase = createClient(cookieStore);
  const { data, error } = await supabase.rpc("admin_revert_withdrawal", {
    p_withdrawal_id: withdrawalId,
  });
  if (error) throw new Error(error.message);
  return data as { success: boolean; message: string };
}

export async function getUserWithdrawals(userId: number): Promise<UserWithdrawalRecord[]> {
  const cookieStore = await cookies();
  const supabase = createClient(cookieStore);
  const { data, error } = await supabase.rpc("admin_get_user_withdrawals", {
    p_user_id: userId,
  });
  if (error) throw new Error(error.message);
  return (data || []) as UserWithdrawalRecord[];
}
