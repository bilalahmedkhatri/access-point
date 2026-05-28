"use server";

import { cookies } from "next/headers";
import { createClient } from "@/utils/supabase/server";

export interface PendingDeposit {
  id: number;
  user_id: number;
  user_name: string;
  phone: string;
  amount: number;
  method: string;
  transaction_id: string;
  sender_name: string | null;
  sender_number: string | null;
  admin_notes: string | null;
  metadata: Record<string, any> | null;
  created_at: string;
}

export interface HistoryDeposit {
  id: number;
  user_id: number;
  user_name: string;
  phone: string;
  amount: number;
  method: string;
  transaction_id: string;
  status: string;
  admin_notes: string | null;
  approved_by_name: string | null;
  created_at: string;
  updated_at: string;
}

export interface UserDetail {
  id: number;
  name: string;
  email: string;
  phone: string | null;
  balance: number;
  status: string;
}

export interface UserDepositRecord {
  id: number;
  amount: number;
  method: string;
  transaction_id: string;
  phone: string;
  sender_number: string | null;
  status: string;
  created_at: string;
  admin_notes: string | null;
}

export async function getPendingDeposits(): Promise<PendingDeposit[]> {
  const cookieStore = await cookies();
  const supabase = createClient(cookieStore);
  const { data, error } = await supabase.rpc("admin_get_pending_deposits", { p_site_id: null });
  if (error) throw new Error(error.message);
  return (data || []) as PendingDeposit[];
}

export async function getDepositHistory(): Promise<HistoryDeposit[]> {
  const cookieStore = await cookies();
  const supabase = createClient(cookieStore);
  const { data, error } = await supabase.rpc("admin_get_deposit_history", { p_site_id: null });
  if (error) throw new Error(error.message);
  return (data || []) as HistoryDeposit[];
}

export async function approveDeposit(depositId: number, adminNotes?: string, customAmount?: number, cryptoCurrency?: string): Promise<{ success: boolean; message: string }> {
  const cookieStore = await cookies();
  const supabase = createClient(cookieStore);
  const { data, error } = await supabase.rpc("admin_approve_deposit", {
    p_deposit_id: depositId,
    p_admin_notes: adminNotes || null,
    p_custom_amount: customAmount || null,
    p_crypto_currency: cryptoCurrency || null,
  });
  if (error) throw new Error(error.message);
  return data as { success: boolean; message: string };
}

export async function rejectDeposit(depositId: number, adminNotes?: string): Promise<{ success: boolean; message: string }> {
  const cookieStore = await cookies();
  const supabase = createClient(cookieStore);
  const { data, error } = await supabase.rpc("admin_reject_deposit", {
    p_deposit_id: depositId,
    p_admin_notes: adminNotes || null,
  });
  if (error) throw new Error(error.message);
  return data as { success: boolean; message: string };
}

export async function revertDeposit(depositId: number): Promise<{ success: boolean; message: string }> {
  const cookieStore = await cookies();
  const supabase = createClient(cookieStore);
  const { data, error } = await supabase.rpc("admin_revert_deposit", {
    p_deposit_id: depositId,
  });
  if (error) throw new Error(error.message);
  return data as { success: boolean; message: string };
}

export async function getUserCountry(userId: number): Promise<string | null> {
  const cookieStore = await cookies();
  const supabase = createClient(cookieStore);
  const { data, error } = await supabase
    .from("users")
    .select("country")
    .eq("id", userId)
    .single();
  if (error) return null;
  return data.country;
}

export async function getUserDetail(userId: number): Promise<UserDetail | null> {
  const cookieStore = await cookies();
  const supabase = createClient(cookieStore);
  const { data, error } = await supabase
    .from("users")
    .select("id, name, email, phone, balance, status")
    .eq("id", userId)
    .single();
  if (error) return null;
  return data as UserDetail;
}

export async function getUserDeposits(userId: number): Promise<UserDepositRecord[]> {
  const cookieStore = await cookies();
  const supabase = createClient(cookieStore);
  const { data, error } = await supabase.rpc("admin_get_user_deposits", {
    p_user_id: userId,
  });
  if (error) throw new Error(error.message);
  return (data || []) as UserDepositRecord[];
}
