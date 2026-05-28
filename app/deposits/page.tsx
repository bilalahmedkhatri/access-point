"use client";

import { useEffect, useState, useMemo, useCallback } from "react";
import { useAuth } from "@/contexts/AuthContext";
import Card from "@/components/ui/Card";
import StatusBadge from "@/components/ui/StatusBadge";
import Pagination from "@/components/ui/Pagination";
import { removeShownNotification } from "@/lib/notificationStorage";
import {
  getPendingDeposits,
  getDepositHistory,
  approveDeposit,
  rejectDeposit,
  revertDeposit,
  getUserDetail,
  getUserDeposits,
  type PendingDeposit,
  type HistoryDeposit,
  type UserDetail,
  type UserDepositRecord,
} from "@/app/actions/deposits";
function timeAgo(dateStr: string): string {
  const date = new Date(dateStr);
  const now = new Date();
  const diffMs = now.getTime() - date.getTime();
  const secs = Math.floor(diffMs / 1000);
  if (secs < 60) return `${secs}s ago`;
  const mins = Math.floor(secs / 60);
  if (mins < 60) return `${mins} min ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 30) return `${days}d ago`;
  return date.toLocaleDateString();
}

function formatTxn(txn: string) {
  return txn.length > 15 ? txn.slice(0, 11) + "..." : txn;
}

function SortIcon({ active, dir }: { active: boolean; dir: "asc" | "desc" }) {
  return <span className="ml-1 text-[10px]">{active ? (dir === "asc" ? "\u25B2" : "\u25BC") : "\u25B4\u25BE"}</span>;
}

function RowsPerPageSelect({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  return (
    <div className="flex items-center gap-3 text-sm">
      <span className="text-muted">Show</span>
      <select value={value} onChange={(e) => onChange(Number(e.target.value))}
        className="rounded-lg border border-border bg-background px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-primary/20">
        <option value={10}>10</option>
        <option value={50}>50</option>
        <option value={100}>100</option>
      </select>
      <span className="text-muted">entries</span>
    </div>
  );
}

function sortData<T>(data: T[], sort: { key: string; dir: "asc" | "desc" } | null): T[] {
  if (!sort) return data;
  return [...data].sort((a, b) => {
    const aVal = (a as any)[sort.key];
    const bVal = (b as any)[sort.key];
    if (typeof aVal === "number") return sort.dir === "asc" ? aVal - bVal : bVal - aVal;
    return sort.dir === "asc" ? String(aVal).localeCompare(String(bVal)) : String(bVal).localeCompare(String(aVal));
  });
}

function SortTh({ label, sortKey, sort, setSort, className = "" }: { label: string; sortKey: string; sort: { key: string; dir: "asc" | "desc" } | null; setSort: (s: { key: string; dir: "asc" | "desc" } | null) => void; className?: string }) {
  return (
    <th className={`pb-3 text-left font-medium text-muted text-xs uppercase tracking-wider cursor-pointer select-none hover:text-foreground ${className}`} onClick={() => setSort(sort?.key === sortKey ? { key: sortKey, dir: sort.dir === "asc" ? "desc" : "asc" } : { key: sortKey, dir: "asc" })}>
      {label}<SortIcon active={sort?.key === sortKey} dir={sort?.key === sortKey ? sort.dir : "asc"} />
    </th>
  );
}

export default function DepositRequestsPage() {
  const { user } = useAuth();
  const isAdmin = user?.role === "administrator";
  const canEdit = isAdmin || (user?.permissions?.deposits === "edit");

  const [pending, setPending] = useState<PendingDeposit[]>([]);
  const [history, setHistory] = useState<HistoryDeposit[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [search, setSearch] = useState("");

  const [pendingPage, setPendingPage] = useState(1);
  const [pendingRows, setPendingRows] = useState(10);
  const [pendingSort, setPendingSort] = useState<{ key: string; dir: "asc" | "desc" } | null>(null);

  const [historyPage, setHistoryPage] = useState(1);
  const [historyRows, setHistoryRows] = useState(10);
  const [historySort, setHistorySort] = useState<{ key: string; dir: "asc" | "desc" } | null>(null);

  const [confirmAction, setConfirmAction] = useState<{ type: "approve" | "reject"; id: number; amount?: number; method?: string; userId?: number; metadata?: Record<string, any> | null } | null>(null);
  const [adminNotes, setAdminNotes] = useState("");
  const [customAmount, setCustomAmount] = useState("");
  const [userDetail, setUserDetail] = useState<{ user: UserDetail; deposits: UserDepositRecord[] } | null>(null);
  const [userDetailLoading, setUserDetailLoading] = useState(false);

  const fetchData = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [p, h] = await Promise.all([getPendingDeposits(), getDepositHistory()]);
      setPending(p);
      setHistory(h);
    } catch (e: any) {
      setError(e.message || "Failed to load deposits");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { fetchData(); }, [fetchData]);

  const filteredPending = useMemo(() => {
    if (!search.trim()) return pending;
    const q = search.toLowerCase();
    return pending.filter((r) =>
      r.user_name.toLowerCase().includes(q) || r.phone.toLowerCase().includes(q) ||
      r.amount.toString().includes(q) || r.method.toLowerCase().includes(q) ||
      r.transaction_id.toLowerCase().includes(q)
    );
  }, [pending, search]);

  const filteredHistory = useMemo(() => {
    if (!search.trim()) return history;
    const q = search.toLowerCase();
    return history.filter((r) =>
      r.user_name.toLowerCase().includes(q) || r.phone.toLowerCase().includes(q) ||
      r.amount.toString().includes(q) || r.method.toLowerCase().includes(q) ||
      r.transaction_id.toLowerCase().includes(q) || r.status.toLowerCase().includes(q)
    );
  }, [history, search]);

  const sortedPending = sortData(filteredPending, pendingSort);
  const sortedHistory = sortData(filteredHistory, historySort);

  const pendingTotalPages = Math.ceil(sortedPending.length / pendingRows);
  const historyTotalPages = Math.ceil(sortedHistory.length / historyRows);

  const paginatedPending = useMemo(() => {
    const s = (pendingPage - 1) * pendingRows;
    return sortedPending.slice(s, s + pendingRows);
  }, [sortedPending, pendingPage, pendingRows]);

  const paginatedHistory = useMemo(() => {
    const s = (historyPage - 1) * historyRows;
    return sortedHistory.slice(s, s + historyRows);
  }, [sortedHistory, historyPage, historyRows]);

  const handleConfirmAction = async () => {
    if (!confirmAction) return;
    if (!adminNotes.trim()) {
      alert("Comments are required");
      return;
    }
    try {
      const amt = customAmount ? Number(customAmount) : undefined;
      if (confirmAction.type === "approve" && amt !== undefined && (isNaN(amt) || amt <= 0)) {
        alert("Please enter a valid amount");
        return;
      }
      if (confirmAction.type === "approve") {
        // Crypto deposits use pre-stored amount + bonus from DB — no custom calculation
        const result = await approveDeposit(confirmAction.id, adminNotes, amt, undefined);
        if (!result.success) throw new Error(result.message);
      } else {
        const result = await rejectDeposit(confirmAction.id, adminNotes);
        if (!result.success) throw new Error(result.message);
      }
    } catch (e: any) {
      alert(e.message);
      return;
    }
    setConfirmAction(null);
    setAdminNotes("");
    setCustomAmount("");
    removeShownNotification("deposit", confirmAction.id);
    fetchData();
  };

  const handleRevert = async (id: number) => {
    if (!confirm(`Revert deposit #${id} to pending? This will undo balance and investment changes.`)) return;
    try {
      const result = await revertDeposit(id);
      if (!result.success) throw new Error(result.message);
      removeShownNotification("deposit", id);
      fetchData();
    } catch (e: any) {
      alert(e.message);
    }
  };

  const openUserDetail = async (userId: number) => {
    setUserDetailLoading(true);
    try {
      const [u, d] = await Promise.all([getUserDetail(userId), getUserDeposits(userId)]);
      if (u) setUserDetail({ user: u, deposits: d });
    } catch { /* ignore */ } finally {
      setUserDetailLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4 flex-wrap">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Deposit Requests</h1>
          <p className="text-sm text-muted">Approve or reject incoming deposits</p>
        </div>
        <div className="relative w-full sm:w-72">
          <svg className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-5.197-5.197m0 0A7.5 7.5 0 105.196 5.196a7.5 7.5 0 0010.607 10.607z" />
          </svg>
          <input type="text" value={search} onChange={(e) => setSearch(e.target.value)}
            className="block w-full rounded-xl border border-border bg-white pl-10 pr-4 py-2.5 text-sm focus:border-primary/50 focus:ring-1 focus:ring-primary/30 transition-colors placeholder:text-muted"
            placeholder="Search by user, phone, amount, TXN..." />
        </div>
      </div>

      {error && (
        <Card>
          <p className="text-sm text-red-500 text-center py-4">{error}</p>
          <div className="flex justify-center pb-4">
            <button onClick={fetchData}
              className="cursor-pointer rounded-lg bg-primary/10 px-3 py-1.5 text-xs font-medium text-primary hover:bg-primary/20 transition-colors">
              Retry
            </button>
          </div>
        </Card>
      )}

      {/* {!error && pending.length === 0 && history.length === 0 && (
        <Card><p className="text-sm text-muted text-center py-8">No deposits found.</p></Card>
      )} */}

      {sortedPending.length > 0 && (
        <Card>
          <h2 className="font-semibold text-sm mb-1">Pending Approval</h2>
          <p className="text-xs text-muted mb-4">{sortedPending.length} request(s) awaiting action</p>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border">
                  <SortTh label="User" sortKey="user_name" sort={pendingSort} setSort={setPendingSort} />
                  <SortTh label="Phone" sortKey="phone" sort={pendingSort} setSort={setPendingSort} />
                  <SortTh label="Amount" sortKey="amount" sort={pendingSort} setSort={setPendingSort} />
                  <SortTh label="Method" sortKey="method" sort={pendingSort} setSort={setPendingSort} />
                  <SortTh label="TXN ID" sortKey="transaction_id" sort={pendingSort} setSort={setPendingSort} />
                  <SortTh label="Status" sortKey="status" sort={pendingSort} setSort={setPendingSort} />
                  <SortTh label="Date" sortKey="created_at" sort={pendingSort} setSort={setPendingSort} />
                  {canEdit && <th className="pb-3 text-right font-medium text-muted text-xs uppercase tracking-wider">Action</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {paginatedPending.map((r) => (
                  <tr key={r.id}>
                    <td className="py-3"><button onClick={() => openUserDetail(r.user_id)} className="text-sm font-medium text-primary hover:underline text-left cursor-pointer">{r.user_name}</button></td>
                    <td className="py-3 text-sm text-muted">{r.phone}</td>
                    <td className="py-3 text-sm font-medium">Rs.{Number(r.amount).toLocaleString()}</td>
                    <td className="py-3 text-sm">
                      {r.method}
                      {r.method === "Crypto" && r.metadata?.crypto_amount && (
                        <span className="ml-1.5 text-xs text-muted/60">
                          {Number(r.metadata.crypto_amount).toFixed(4)} {r.metadata.crypto_currency}
                        </span>
                      )}
                    </td>
                    <td className="py-3 text-xs font-mono text-muted max-w-[140px] truncate" title={r.transaction_id}>
                      {r.transaction_id.substring(0, 10) + (r.transaction_id.length > 10 ? '...' : '')}
                    </td>
                    <td className="py-3"><StatusBadge status="pending" /></td>
                    <td className="py-3 text-sm text-muted">{timeAgo(r.created_at)}</td>
                    {canEdit && (
                      <td className="py-3 text-right">
                        <div className="flex items-center justify-end gap-2">
                          <button onClick={() => setConfirmAction({ type: "approve", id: r.id, amount: r.amount, method: r.method, userId: r.user_id, metadata: r.metadata })}
                            className="cursor-pointer rounded-lg bg-primary/10 px-3 py-1.5 text-xs font-medium text-primary hover:bg-primary/20 transition-colors">Approve</button>
                          <button onClick={() => setConfirmAction({ type: "reject", id: r.id })}
                            className="cursor-pointer rounded-lg bg-red-500/10 px-3 py-1.5 text-xs font-medium text-red-400 hover:bg-red-500/20 transition-colors">Reject</button>
                        </div>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex flex-col gap-4 border-t border-border pt-4 md:flex-row md:items-center md:justify-between">
            <RowsPerPageSelect value={pendingRows} onChange={(v) => { setPendingRows(v); setPendingPage(1); }} />
            <Pagination currentPage={pendingPage} totalPages={pendingTotalPages} onPageChange={setPendingPage} />
          </div>
        </Card>
      )}

      {sortedHistory.length > 0 && (
        <Card>
          <h2 className="font-semibold text-sm mb-1">History</h2>
          <p className="text-xs text-muted mb-4">Previously processed deposits</p>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border">
                  <SortTh label="User" sortKey="user_name" sort={historySort} setSort={setHistorySort} />
                  <SortTh label="Phone" sortKey="phone" sort={historySort} setSort={setHistorySort} />
                  <SortTh label="Amount" sortKey="amount" sort={historySort} setSort={setHistorySort} />
                  <SortTh label="Method" sortKey="method" sort={historySort} setSort={setHistorySort} />
                  <SortTh label="TXN ID" sortKey="transaction_id" sort={historySort} setSort={setHistorySort} />
                  <SortTh label="Status" sortKey="status" sort={historySort} setSort={setHistorySort} />
                  <SortTh label="Date" sortKey="created_at" sort={historySort} setSort={setHistorySort} className="text-right" />
                  {isAdmin && <th className="pb-3 text-right font-medium text-muted text-xs uppercase tracking-wider">Action</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {paginatedHistory.map((r) => (
                  <tr key={r.id}>
                    <td className="py-3"><button onClick={() => openUserDetail(r.user_id)} className="text-sm font-medium text-primary hover:underline text-left cursor-pointer">{r.user_name}</button></td>
                    <td className="py-3 text-sm text-muted">{r.phone}</td>
                    <td className="py-3 text-sm font-medium">Rs.{Number(r.amount).toLocaleString()}</td>
                    <td className="py-3 text-sm">{r.method}</td>
                    <td className="py-3 text-xs font-mono text-muted">{formatTxn(r.transaction_id)}</td>
                    <td className="py-3"><StatusBadge status={r.status as any} /></td>
                    <td className="py-3 text-right text-sm text-muted">
                      <span title={new Date(r.created_at).toLocaleString()}>{timeAgo(r.created_at)}</span>
                      {r.admin_notes && <span className="ml-2 text-xs text-muted/50">({r.admin_notes})</span>}
                    </td>
                    {isAdmin && (
                      <td className="py-3 text-right">
                        <button onClick={() => handleRevert(r.id)}
                          className="cursor-pointer rounded-lg bg-yellow-500/10 px-3 py-1.5 text-xs font-medium text-yellow-500 hover:bg-yellow-500/20 transition-colors">Revert</button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex flex-col gap-4 border-t border-border pt-4 md:flex-row md:items-center md:justify-between">
            <RowsPerPageSelect value={historyRows} onChange={(v) => { setHistoryRows(v); setHistoryPage(1); }} />
            <Pagination currentPage={historyPage} totalPages={historyTotalPages} onPageChange={setHistoryPage} />
          </div>
        </Card>
      )}

      {confirmAction && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50" onClick={() => { setConfirmAction(null); setAdminNotes(""); setCustomAmount(""); }}>
          <div className="mx-4 w-full max-w-md rounded-2xl border border-border bg-background p-6" onClick={(e) => e.stopPropagation()}>
            <h3 className="text-lg font-bold mb-1">
              {confirmAction.type === "approve" ? "Approve" : "Reject"} Deposit #{confirmAction.id}
            </h3>
            <p className="text-sm text-muted mb-4">
              {confirmAction.type === "approve" ? "This will credit the user's balance and create an investment." : "The deposit will be marked as rejected."}
            </p>

            {confirmAction.type === "approve" && confirmAction.method === "Crypto" && confirmAction.metadata?.crypto_amount && (
              <div className="mb-4 rounded-xl border border-border bg-surface/30 p-3">
                <p className="text-xs text-muted">
                  Raw crypto: <span className="font-medium text-foreground">{Number(confirmAction.metadata.crypto_amount).toFixed(8)} {confirmAction.metadata.crypto_currency}</span>
                </p>
                <p className="text-xs text-muted/60 mt-1">Amount and bonus were pre-calculated at submission time. No conversion needed.</p>
              </div>
            )}

            {confirmAction.type === "approve" && (
              <div className="mb-4">
                <label className="block text-sm font-medium mb-1.5">Amount</label>
                <input type="number" value={customAmount} onChange={(e) => setCustomAmount(e.target.value)}
                  className="block w-full rounded-xl border border-border bg-transparent px-4 py-2.5 text-sm focus:border-primary/50 focus:ring-1 focus:ring-primary/30 transition-colors placeholder:text-muted"
                  placeholder={String(confirmAction.amount ?? "")} />
              </div>
            )}

            <div className="mb-4">
              <label className="block text-sm font-medium mb-1.5">Comments <span className="text-red-500">*</span></label>
              <textarea value={adminNotes} onChange={(e) => setAdminNotes(e.target.value)}
                className="block w-full rounded-xl border border-border bg-transparent px-4 py-2.5 text-sm focus:border-primary/50 focus:ring-1 focus:ring-primary/30 transition-colors placeholder:text-muted resize-none"
                rows={3} placeholder="Add a comment (required)..." />
            </div>
            <div className="flex items-center justify-end gap-2">
              <button onClick={() => { setConfirmAction(null); setAdminNotes(""); setCustomAmount(""); }}
                className="cursor-pointer rounded-xl border border-border px-4 py-2 text-sm font-medium text-muted hover:text-foreground hover:bg-surface transition-colors">Cancel</button>
              <button onClick={handleConfirmAction}
                className={`cursor-pointer rounded-xl px-4 py-2 text-sm font-medium text-white transition-colors ${confirmAction.type === "approve" ? "bg-primary hover:bg-primary-dark" : "bg-red-500 hover:bg-red-600"}`}>
                {confirmAction.type === "approve" ? "Approve" : "Reject"}
              </button>
            </div>
          </div>
        </div>
      )}

      {userDetail && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50" onClick={() => setUserDetail(null)}>
          <div className="mx-4 w-full max-w-4xl rounded-2xl border border-border bg-background p-6 max-h-[85vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-5">
              <div>
                <h2 className="text-lg font-bold">{userDetail.user.name}</h2>
                <p className="text-sm text-muted">Deposit records</p>
              </div>
              <button onClick={() => setUserDetail(null)} className="cursor-pointer p-1.5 rounded-lg hover:bg-surface transition-colors">
                <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}><path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" /></svg>
              </button>
            </div>
            {userDetail.deposits.length === 0 ? (
              <p className="text-sm text-muted">No deposit records found for this user.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-border">
                      <th className="pb-3 text-left font-medium text-muted text-xs uppercase tracking-wider">ID</th>
                      <th className="pb-3 text-left font-medium text-muted text-xs uppercase tracking-wider">Phone</th>
                      <th className="pb-3 text-left font-medium text-muted text-xs uppercase tracking-wider">Amount</th>
                      <th className="pb-3 text-left font-medium text-muted text-xs uppercase tracking-wider">Method</th>
                      <th className="pb-3 text-left font-medium text-muted text-xs uppercase tracking-wider">Account</th>
                      <th className="pb-3 text-left font-medium text-muted text-xs uppercase tracking-wider">Status</th>
                      <th className="pb-3 text-right font-medium text-muted text-xs uppercase tracking-wider">Date</th>
                      <th className="pb-3 text-right font-medium text-muted text-xs uppercase tracking-wider">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {userDetail.deposits.map((d) => (
                      <tr key={d.id}>
                        <td className="py-3 text-xs font-mono text-muted">{d.id}</td>
                        <td className="py-3 text-sm text-muted">{d.phone}</td>
                        <td className="py-3 text-sm font-medium">Rs.{Number(d.amount).toLocaleString()}</td>
                        <td className="py-3 text-sm">{d.method}</td>
                        <td className="py-3 text-sm text-muted">{d.sender_number || "—"}</td>
                        <td className="py-3"><StatusBadge status={d.status as any} /></td>
                        <td className="py-3 text-right text-sm text-muted">{timeAgo(d.created_at)}</td>
                        <td className="py-3 text-right">
                          {d.status === "pending" ? (
                            <div className="flex items-center justify-end gap-2">
                              <button onClick={() => { const uid = userDetail?.user.id; setUserDetail(null); setConfirmAction({ type: "approve", id: d.id, amount: d.amount, method: d.method, userId: uid, metadata: (d as any).metadata }); }}
                                className="cursor-pointer rounded-lg bg-primary/10 px-3 py-1.5 text-xs font-medium text-primary hover:bg-primary/20 transition-colors">Approve</button>
                              <button onClick={() => { setConfirmAction({ type: "reject", id: d.id }); setUserDetail(null); }}
                                className="cursor-pointer rounded-lg bg-red-500/10 px-3 py-1.5 text-xs font-medium text-red-400 hover:bg-red-500/20 transition-colors">Reject</button>
                            </div>
                          ) : (
                            <button onClick={() => { handleRevert(d.id); setUserDetail(null); }}
                              className="cursor-pointer rounded-lg bg-yellow-500/10 px-3 py-1.5 text-xs font-medium text-yellow-500 hover:bg-yellow-500/20 transition-colors">Revert</button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {userDetailLoading && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50">
          <Card><p className="text-sm text-muted px-6 py-4">Loading user details...</p></Card>
        </div>
      )}
    </div>
  );
}
