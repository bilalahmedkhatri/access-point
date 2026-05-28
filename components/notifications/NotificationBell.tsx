"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  getUnreadNotificationCount,
  markAllNotificationsRead,
  markNotificationRead,
} from "@/app/actions/notifications";

export default function NotificationBell() {
  const router = useRouter();
  const [count, setCount] = useState(0);
  const [open, setOpen] = useState(false);
  const [notifications, setNotifications] = useState<
    { id: number; type: string; title: string; message: string; rid: number; created_at: string }[]
  >([]);
  const dropdownRef = useRef<HTMLDivElement>(null);

  const fetchCount = useCallback(async () => {
    try {
      const c = await getUnreadNotificationCount();
      setCount(c);
    } catch {
      // ignore
    }
  }, []);

  const fetchList = useCallback(async () => {
    try {
      const { getUnreadDepositNotifications, getUnreadWithdrawalNotifications } = await import(
        "@/app/actions/notifications"
      );
      const [deposits, withdrawals] = await Promise.all([
        getUnreadDepositNotifications(),
        getUnreadWithdrawalNotifications(),
      ]);
      const mapped: { id: number; type: string; title: string; message: string; rid: number; created_at: string }[] = [
        ...deposits.map((d) => ({
          id: d.notification_id,
          type: "deposit",
          title: "New Deposit Request",
          message: `Rs. ${d.amount.toLocaleString()} — ${d.user_name}`,
          rid: d.deposit_id,
          created_at: d.created_at,
        })),
        ...withdrawals.map((w) => ({
          id: w.notification_id,
          type: "withdrawal",
          title: "New Withdrawal Request",
          message: `Rs. ${w.amount.toLocaleString()} — ${w.user_name}`,
          rid: w.withdrawal_id,
          created_at: w.created_at,
        })),
      ];
      mapped.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
      setNotifications(mapped);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    fetchCount();
    const interval = setInterval(fetchCount, 180000);
    return () => clearInterval(interval);
  }, [fetchCount]);

  useEffect(() => {
    if (open) fetchList();
  }, [open, fetchList]);

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    if (open) document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [open]);

  const handleClick = async (n: { id: number; type: string; rid: number }) => {
    try {
      await markNotificationRead(n.id);
    } catch {
      // ignore
    }
    setOpen(false);
    setCount((c) => Math.max(0, c - 1));
    const path = n.type === "deposit" ? "/deposits" : "/withdrawals";
    router.push(path);
  };

  const handleMarkAllRead = async () => {
    try {
      await markAllNotificationsRead();
    } catch {
      // ignore
    }
    setCount(0);
    setNotifications([]);
    setOpen(false);
  };

  const timeAgo = (dateStr: string) => {
    const diff = Date.now() - new Date(dateStr).getTime();
    const mins = Math.floor(diff / 60000);
    if (mins < 1) return "just now";
    if (mins < 60) return `${mins}m ago`;
    const hrs = Math.floor(mins / 60);
    if (hrs < 24) return `${hrs}h ago`;
    return `${Math.floor(hrs / 24)}d ago`;
  };

  return (
    <div className="relative" ref={dropdownRef}>
      <button
        onClick={() => setOpen(!open)}
        className="relative p-2 rounded-xl hover:bg-surface transition-colors cursor-pointer"
      >
        <svg className="h-5 w-5 text-muted" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M14.857 17.082a23.848 23.848 0 005.454-1.31A8.967 8.967 0 0118 9.75v-.7V9A6 6 0 006 9v.75a8.967 8.967 0 01-2.312 6.022c1.733.64 3.56 1.085 5.455 1.31m5.714 0a24.255 24.255 0 01-5.714 0m5.714 0a3 3 0 11-5.714 0" />
        </svg>
        {count > 0 && (
          <span className="absolute -top-0.5 -right-0.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-red-500 px-1 text-[10px] font-bold text-white leading-none">
            {count > 99 ? "99+" : count}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 top-full mt-2 w-80 sm:w-96 bg-background border border-border rounded-xl shadow-lg z-50 max-h-[70vh] flex flex-col">
          <div className="flex items-center justify-between px-4 py-3 border-b border-border">
            <span className="text-sm font-semibold">Notifications</span>
            {notifications.length > 0 && (
              <button onClick={handleMarkAllRead}
                className="text-xs text-primary hover:underline cursor-pointer">
                Mark all read
              </button>
            )}
          </div>
          <div className="overflow-y-auto flex-1">
            {notifications.length === 0 ? (
              <div className="px-4 py-8 text-center text-sm text-muted">
                No unread notifications
              </div>
            ) : (
              notifications.slice(0, 10).map((n) => (
                <button
                  key={n.id}
                  onClick={() => handleClick(n)}
                  className="w-full text-left px-4 py-3 hover:bg-surface/50 transition-colors border-b border-border/50 last:border-0 cursor-pointer"
                >
                  <div className="flex items-start gap-3">
                    <div className={`mt-0.5 h-2 w-2 shrink-0 rounded-full ${n.type === "deposit" ? "bg-blue-500" : "bg-amber-500"}`} />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium truncate">{n.title}</p>
                      <p className="text-xs text-muted mt-0.5 truncate">{n.message}</p>
                      <p className="text-[10px] text-muted/60 mt-1">{timeAgo(n.created_at)}</p>
                    </div>
                  </div>
                </button>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
