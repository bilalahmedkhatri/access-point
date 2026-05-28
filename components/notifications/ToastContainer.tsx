"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/utils/supabase/client";
import {
  getUnreadDepositNotifications,
  getUnreadWithdrawalNotifications,
  getNotificationCorner,
  markNotificationRead,
  DepositNotification,
  WithdrawalNotification,
} from "@/app/actions/notifications";
import {
  getShownNotifications,
  addShownNotification,
  removeShownNotification,
  removeShownNotificationsByType,
  StoredNotification,
} from "@/lib/notificationStorage";

interface ToastItem {
  id: string;
  type: "deposit" | "withdrawal";
  referenceId: number;
  notificationId: number;
  amount: number;
  userName: string;
  createdAt: string;
}

const POLL_INTERVAL = 180000;

export default function ToastContainer() {
  const router = useRouter();
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [corner, setCorner] = useState("top-right");
  const shownRef = useRef<Set<string>>(new Set());
  const pollTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // Load corner preference
  useEffect(() => {
    getNotificationCorner().then(setCorner).catch(() => {});
  }, []);

  // Merge new notifications from server into toasts
  const mergeNotifications = useCallback(
    (
      deposits: DepositNotification[],
      withdrawals: WithdrawalNotification[]
    ) => {
      const newToasts: ToastItem[] = [];

      for (const d of deposits) {
        const key = `deposit-${d.deposit_id}`;
        if (!shownRef.current.has(key)) {
          shownRef.current.add(key);
          addShownNotification({
            type: "deposit",
            referenceId: d.deposit_id,
            notificationId: d.notification_id,
            amount: d.amount,
            userName: d.user_name,
            shownAt: Date.now(),
          });
          newToasts.push({
            id: key,
            type: "deposit",
            referenceId: d.deposit_id,
            notificationId: d.notification_id,
            amount: d.amount,
            userName: d.user_name,
            createdAt: d.created_at,
          });
        }
      }

      for (const w of withdrawals) {
        const key = `withdrawal-${w.withdrawal_id}`;
        if (!shownRef.current.has(key)) {
          shownRef.current.add(key);
          addShownNotification({
            type: "withdrawal",
            referenceId: w.withdrawal_id,
            notificationId: w.notification_id,
            amount: w.amount,
            userName: w.user_name,
            shownAt: Date.now(),
          });
          newToasts.push({
            id: key,
            type: "withdrawal",
            referenceId: w.withdrawal_id,
            notificationId: w.notification_id,
            amount: w.amount,
            userName: w.user_name,
            createdAt: w.created_at,
          });
        }
      }

      if (newToasts.length > 0) {
        setToasts((prev) => {
          const existing = new Set(prev.map((t) => t.id));
          const unique = newToasts.filter((t) => !existing.has(t.id));
          return [...prev, ...unique];
        });
      }
    },
    []
  );

  // Remove toasts that were confirmed (no longer in server response)
  const syncConfirmed = useCallback(
    (
      deposits: DepositNotification[],
      withdrawals: WithdrawalNotification[]
    ) => {
      const depositIds = new Set(deposits.map((d) => d.deposit_id));
      const withdrawalIds = new Set(withdrawals.map((w) => w.withdrawal_id));

      const toRemove: string[] = [];
      const seenIds = getShownNotifications();

      for (const stored of seenIds) {
        if (stored.type === "deposit" && !depositIds.has(stored.referenceId)) {
          toRemove.push(`deposit-${stored.referenceId}`);
          shownRef.current.delete(`deposit-${stored.referenceId}`);
        }
        if (stored.type === "withdrawal" && !withdrawalIds.has(stored.referenceId)) {
          toRemove.push(`withdrawal-${stored.referenceId}`);
          shownRef.current.delete(`withdrawal-${stored.referenceId}`);
        }
      }

      if (toRemove.length > 0) {
        removeShownNotificationsByType(
          "deposit",
          seenIds.filter((s) => s.type === "deposit" && !depositIds.has(s.referenceId)).map((s) => s.referenceId)
        );
        removeShownNotificationsByType(
          "withdrawal",
          seenIds.filter((s) => s.type === "withdrawal" && !withdrawalIds.has(s.referenceId)).map((s) => s.referenceId)
        );
        setToasts((prev) => prev.filter((t) => !toRemove.includes(t.id)));
      }
    },
    []
  );

  // Fetch unread notifications from server
  const fetchNotifications = useCallback(async () => {
    try {
      const [deposits, withdrawals] = await Promise.all([
        getUnreadDepositNotifications(),
        getUnreadWithdrawalNotifications(),
      ]);
      mergeNotifications(deposits, withdrawals);
      syncConfirmed(deposits, withdrawals);
    } catch {
      // ignore
    }
  }, [mergeNotifications, syncConfirmed]);

  // Restore from localStorage on mount
  useEffect(() => {
    const stored = getShownNotifications();
    if (stored.length > 0) {
      const restored: ToastItem[] = [];
      for (const s of stored) {
        const key = `${s.type}-${s.referenceId}`;
        shownRef.current.add(key);
        restored.push({
          id: key,
          type: s.type,
          referenceId: s.referenceId,
          notificationId: s.notificationId,
          amount: s.amount,
          userName: s.userName,
          createdAt: new Date(s.shownAt).toISOString(),
        });
      }
      setToasts(restored);
    }
  }, []);

  // Initial fetch + 3-min poll
  useEffect(() => {
    fetchNotifications();
    pollTimerRef.current = setInterval(fetchNotifications, POLL_INTERVAL);
    return () => {
      if (pollTimerRef.current) clearInterval(pollTimerRef.current);
    };
  }, [fetchNotifications]);

  // Supabase Realtime: subscribe to deposits/withdrawals changes
  useEffect(() => {
    const supabase = createClient();

    const depositsChannel = supabase
      .channel("deposits-notifications")
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "deposits" },
        () => {
          fetchNotifications();
        }
      )
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "deposits" },
        (payload) => {
          const status = (payload.new as { status?: string }).status;
          if (status && status !== "pending") {
            const depositId = (payload.new as { id?: number }).id;
            if (depositId) {
              removeShownNotification("deposit", depositId);
              shownRef.current.delete(`deposit-${depositId}`);
              setToasts((prev) => prev.filter((t) => t.id !== `deposit-${depositId}`));
            }
          }
        }
      )
      .subscribe();

    const withdrawalsChannel = supabase
      .channel("withdrawals-notifications")
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "withdrawals" },
        () => {
          fetchNotifications();
        }
      )
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "withdrawals" },
        (payload) => {
          const status = (payload.new as { status?: string }).status;
          if (status && status !== "pending") {
            const withdrawalId = (payload.new as { id?: number }).id;
            if (withdrawalId) {
              removeShownNotification("withdrawal", withdrawalId);
              shownRef.current.delete(`withdrawal-${withdrawalId}`);
              setToasts((prev) => prev.filter((t) => t.id !== `withdrawal-${withdrawalId}`));
            }
          }
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(depositsChannel);
      supabase.removeChannel(withdrawalsChannel);
    };
  }, [fetchNotifications]);

  const dismissToast = async (id: string, notificationId: number) => {
    try {
      await markNotificationRead(notificationId);
    } catch {
      // ignore
    }
    const parts = id.split("-");
    const type = parts[0] as "deposit" | "withdrawal";
    const refId = parseInt(parts[1], 10);
    removeShownNotification(type, refId);
    shownRef.current.delete(id);
    setToasts((prev) => prev.filter((t) => t.id !== id));
  };

  const clickToast = (t: ToastItem) => {
    const path = t.type === "deposit" ? "/deposits" : "/withdrawals";
    router.push(path);
    markNotificationRead(t.notificationId).catch(() => {});
    removeShownNotification(t.type, t.referenceId);
    shownRef.current.delete(t.id);
    setToasts((prev) => prev.filter((x) => x.id !== t.id));
  };

  const cornerClasses: Record<string, string> = {
    "top-left": "top-4 left-4",
    "top-right": "top-4 right-4",
    "bottom-left": "bottom-4 left-4",
    "bottom-right": "bottom-4 right-4",
  };

  if (toasts.length === 0) return null;

  return (
    <div
      className={`fixed z-[100] flex flex-col gap-3 w-[calc(100%-2rem)] sm:w-80 md:w-96 pointer-events-none ${cornerClasses[corner] || "top-4 right-4"}`}
    >
      {toasts.map((t) => (
        <div
          key={t.id}
          className="pointer-events-auto animate-slide-in rounded-xl border border-border bg-background shadow-xl transition-all duration-300"
        >
          <div className="flex items-start gap-3 p-3 sm:p-4">
            <div
              className={`mt-0.5 h-2.5 w-2.5 shrink-0 rounded-full ${t.type === "deposit" ? "bg-blue-500" : "bg-amber-500"}`}
            />
            <button
              onClick={() => clickToast(t)}
              className="flex-1 text-left min-w-0 cursor-pointer"
            >
              <p className="text-sm sm:text-base font-semibold leading-tight">
                New {t.type === "deposit" ? "Deposit" : "Withdrawal"}
              </p>
              <p className="text-xs sm:text-sm text-muted mt-0.5 leading-snug">
                Rs. {t.amount.toLocaleString()} — {t.userName}
              </p>
              <p className="text-[10px] sm:text-xs text-muted/60 mt-1">
                Click to review
              </p>
            </button>
            <button
              onClick={() => dismissToast(t.id, t.notificationId)}
              className="shrink-0 p-1 rounded-lg hover:bg-surface transition-colors cursor-pointer"
              title="Dismiss"
            >
              <svg className="h-4 w-4 text-muted" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          </div>
        </div>
      ))}
    </div>
  );
}
