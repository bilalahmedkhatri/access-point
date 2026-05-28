"use server";

import { cookies } from "next/headers";
import { createClient } from "@/utils/supabase/server";

export interface DepositNotification {
  notification_id: number;
  deposit_id: number;
  amount: number;
  user_name: string;
  created_at: string;
}

export interface WithdrawalNotification {
  notification_id: number;
  withdrawal_id: number;
  amount: number;
  user_name: string;
  created_at: string;
}

export async function getUnreadDepositNotifications(): Promise<DepositNotification[]> {
  const cookieStore = await cookies();
  const supabase = createClient(cookieStore);
  const { data, error } = await supabase.rpc("get_unread_deposit_notifications");
  if (error) throw new Error(error.message);
  return (data || []) as DepositNotification[];
}

export async function getUnreadWithdrawalNotifications(): Promise<WithdrawalNotification[]> {
  const cookieStore = await cookies();
  const supabase = createClient(cookieStore);
  const { data, error } = await supabase.rpc("get_unread_withdrawal_notifications");
  if (error) throw new Error(error.message);
  return (data || []) as WithdrawalNotification[];
}

export async function getUnreadNotificationCount(): Promise<number> {
  const cookieStore = await cookies();
  const supabase = createClient(cookieStore);
  const { data, error } = await supabase.rpc("get_unread_notification_count");
  if (error) throw new Error(error.message);
  return (data as number) || 0;
}

export async function markNotificationRead(id: number): Promise<void> {
  const cookieStore = await cookies();
  const supabase = createClient(cookieStore);
  const { error } = await supabase.rpc("mark_notification_read", { p_id: id });
  if (error) throw new Error(error.message);
}

export async function markAllNotificationsRead(): Promise<void> {
  const cookieStore = await cookies();
  const supabase = createClient(cookieStore);
  const { error } = await supabase.rpc("mark_all_notifications_read");
  if (error) throw new Error(error.message);
}

export async function getNotificationCorner(): Promise<string> {
  const cookieStore = await cookies();
  const supabase = createClient(cookieStore);
  const { data, error } = await supabase
    .from("users")
    .select("notification_corner")
    .single();
  if (error) return "top-right";
  return (data as { notification_corner: string }).notification_corner || "top-right";
}

export async function updateNotificationCorner(corner: string): Promise<void> {
  const cookieStore = await cookies();
  const supabase = createClient(cookieStore);
  const { error } = await supabase.rpc("update_notification_corner", { p_corner: corner });
  if (error) throw new Error(error.message);
}
