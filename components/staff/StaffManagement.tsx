"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Card from "@/components/ui/Card";
import StatusBadge from "@/components/ui/StatusBadge";
import Pagination from "@/components/ui/Pagination";
import { createClient } from "@/utils/supabase/client";

type AccessLevel = "none" | "view" | "edit";
type StaffPermissions = Record<string, AccessLevel | boolean>;

interface StaffMember {
  id: number;
  name: string;
  email: string;
  password_display: string | null;
  role: "staff" | "administrator";
  permissions: StaffPermissions;
  status: "active" | "inactive";
}

interface FormState {
  name: string;
  email: string;
  password: string;
  role: "staff" | "administrator";
  status: "active" | "inactive";
  permissions: StaffPermissions;
}

const pagePermissions = [
  { key: "deposits", label: "Deposits", desc: "Manage deposit requests" },
  { key: "withdrawals", label: "Withdrawals", desc: "Manage withdrawal requests" },
  { key: "transactions", label: "History", desc: "View transaction history" },
  { key: "payment-numbers", label: "Payment Numbers", desc: "Manage payment numbers" },
  { key: "earnings", label: "Earnings", desc: "View platform earnings" },
];

const dashboardComponents = [
  { key: "dashboard-revenue", label: "Revenue Stats", desc: "Show revenue & volume cards" },
  { key: "dashboard-limits", label: "Number Limits", desc: "Show payment number limit cards" },
];

function generatePassword() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789!@#$";
  let pwd = "";
  for (let i = 0; i < 8; i++) pwd += chars[Math.floor(Math.random() * chars.length)];
  return pwd;
}

const ROWS_PER_PAGE = 10;

const emptyForm: FormState = {
  name: "",
  email: "",
  password: "",
  role: "staff",
  status: "active",
  permissions: {},
};

const accessLabel: Record<string, string> = { none: "No Access", view: "View", edit: "Edit" };
const accessColor: Record<string, string> = { none: "bg-zinc-500/10 text-zinc-400", view: "bg-blue-500/10 text-blue-400", edit: "bg-primary/10 text-primary" };

export default function StaffManagement() {
  const supabase = createClient();
  const [staffList, setStaffList] = useState<StaffMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [dbRawData, setDbRawData] = useState<any[] | null>(null);
  const [staffSort, setStaffSort] = useState<{ key: string; dir: "asc" | "desc" } | null>(null);
  const [currentPage, setCurrentPage] = useState(1);
  const [modalMode, setModalMode] = useState<"add" | "edit" | null>(null);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [form, setForm] = useState<FormState>(emptyForm);
  const [toast, setToast] = useState<{ x: number; y: number } | null>(null);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 1200);
    return () => clearTimeout(t);
  }, [toast]);

  const fetchStaff = useCallback(async () => {
    setLoading(true);
    setFetchError(null);

    const { data: users, error } = await supabase
      .from("users")
      .select("id, uuid, name, email, phone, role, status, site_id, password_display")
      .in("role", ["staff", "administrator"]);

    if (error) {
      setFetchError(error.message);
      setDbRawData(null);
      setStaffList([]);
      setLoading(false);
      return;
    }

    setDbRawData(users as any[]);

    const { data: perms } = await supabase
      .from("staff_permissions")
      .select("staff_id, page_key, access_level");

    const permMap: Record<number, StaffPermissions> = {};
    if (perms) {
      for (const p of perms) {
        if (!permMap[p.staff_id]) permMap[p.staff_id] = {};
        permMap[p.staff_id][p.page_key] = p.access_level as AccessLevel;
      }
    }

    const members: StaffMember[] = (users || [])
      .filter((u) => u.role === "staff" || u.role === "administrator")
      .map((u) => ({
        id: u.id,
        name: u.name,
        email: u.email,
        password_display: u.password_display || null,
        role: u.role as "staff" | "administrator",
        permissions: permMap[u.id] || {},
        status: u.status as "active" | "inactive",
      }));

    setStaffList(members);
    setLoading(false);
  }, []);

  useEffect(() => {
    fetchStaff();
  }, [fetchStaff]);

  const closeModal = () => {
    setModalMode(null);
    setEditingId(null);
    setForm(emptyForm);
  };

  const openAddModal = () => {
    setForm({ ...emptyForm, password: generatePassword() });
    setModalMode("add");
    setEditingId(null);
  };

  const openEditModal = (staff: StaffMember) => {
    setForm({
      name: staff.name,
      email: staff.email,
      password: "",
      role: staff.role,
      status: staff.status,
      permissions: { ...staff.permissions },
    });
    setEditingId(staff.id);
    setModalMode("edit");
  };

  const refreshStaff = () => {
    fetchStaff();
  };

  const setPermLevel = (key: string, level: AccessLevel) => {
    setForm((prev) => ({ ...prev, permissions: { ...prev.permissions, [key]: level } }));
  };

  const toggleDashComp = (key: string) => {
    setForm((prev) => ({ ...prev, permissions: { ...prev.permissions, [key]: !prev.permissions[key] } }));
  };

  const savePermissions = async (staffId: number) => {
    const rows: { staff_id: number; page_key: string; access_level: string }[] = [];

    for (const p of pagePermissions) {
      const level = form.permissions[p.key] as string | undefined;
      if (level && level !== "none") {
        rows.push({ staff_id: staffId, page_key: p.key, access_level: level });
      }
    }
    for (const p of dashboardComponents) {
      if (form.permissions[p.key]) {
        rows.push({ staff_id: staffId, page_key: p.key, access_level: "edit" });
      }
    }

    if (rows.length === 0) return;

    await supabase.from("staff_permissions").insert(rows);
  };

  const handleSave = async () => {
    if (!form.name.trim() || !form.email.trim()) return;

    if (modalMode === "add") {
      const pwd = form.password || generatePassword();

      const { data, error: rpcError } = await supabase.rpc("admin_create_user", {
        p_email: form.email,
        p_password: pwd,
        p_name: form.name,
        p_role: form.role,
      });

      if (rpcError) {
        alert(rpcError.message);
        return;
      }

      const result = data as { success: boolean; message: string; user_id?: number } | null;
      if (!result?.success) {
        alert(result?.message || "Failed to create user");
        return;
      }

      if (result.user_id) {
        await supabase.from("users").update({ password_display: pwd }).eq("id", result.user_id);
        await savePermissions(result.user_id);
      }

      refreshStaff();
    } else if (modalMode === "edit" && editingId) {
      const { error } = await supabase
        .from("users")
        .update({
          name: form.name,
          email: form.email,
          role: form.role,
          status: form.status,
        })
        .eq("id", editingId);

      if (error) {
        alert(error.message);
        return;
      }

      if (form.password) {
        const { error: pwdError } = await supabase.rpc("admin_update_password", {
          p_user_id: editingId,
          p_password: form.password,
        });
        if (pwdError) alert(pwdError.message);
      }
      await supabase.from("staff_permissions").delete().eq("staff_id", editingId);
      await savePermissions(editingId);
      refreshStaff();
    }

    closeModal();
  };

  const toggleStaffStatus = async (id: number) => {
    const current = staffList.find((s) => s.id === id);
    if (!current) return;
    const newStatus = current.status === "active" ? "inactive" : "active";
    const { error } = await supabase.from("users").update({ status: newStatus }).eq("id", id);
    if (!error) refreshStaff();
  };

  const sortedStaff = useMemo(() => {
    if (!staffSort) return staffList;
    return [...staffList].sort((a, b) => {
      const aVal = (a as any)[staffSort.key];
      const bVal = (b as any)[staffSort.key];
      if (typeof aVal === "number") return staffSort.dir === "asc" ? aVal - bVal : bVal - aVal;
      return staffSort.dir === "asc"
        ? String(aVal).localeCompare(String(bVal))
        : String(bVal).localeCompare(String(aVal));
    });
  }, [staffList, staffSort]);

  const totalPages = Math.ceil(sortedStaff.length / ROWS_PER_PAGE);
  const paginatedStaff = sortedStaff.slice((currentPage - 1) * ROWS_PER_PAGE, currentPage * ROWS_PER_PAGE);

  useEffect(() => {
    setCurrentPage(1);
  }, [staffSort]);

  const renderSortIcon = (key: string) => {
    if (staffSort?.key !== key) return null;
    return <span className="ml-1 text-[10px]">{staffSort.dir === "asc" ? "\u25B2" : "\u25BC"}</span>;
  };

  const toggleSort = (key: string) => {
    setStaffSort(staffSort?.key === key ? { key, dir: staffSort.dir === "asc" ? "desc" : "asc" } : { key, dir: "asc" });
  };

  return (
    <>
      <Card>
        <div className="flex items-center justify-between mb-4">
          <div>
            <h2 className="font-semibold text-sm">Staff Management</h2>
            <p className="text-xs text-muted">Manage staff accounts and their access</p>
          </div>
          <button onClick={openAddModal}
            className="cursor-pointer rounded-xl bg-primary px-4 py-2 text-sm font-medium text-white hover:bg-primary-dark transition-colors">
            Add Staff
          </button>
        </div>

        {loading ? (
          <div className="py-8 text-center text-sm text-muted">Loading staff data...</div>
        ) : staffList.length === 0 ? (
          <div className="py-8 text-center text-sm text-muted">No staff or administrator accounts found.</div>
        ) : (
          <>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border">
                <th className="pb-3 text-left font-medium text-muted text-xs uppercase tracking-wider cursor-pointer select-none hover:text-foreground" onClick={() => toggleSort("name")}>Name{renderSortIcon("name")}</th>
                <th className="pb-3 text-left font-medium text-muted text-xs uppercase tracking-wider cursor-pointer select-none hover:text-foreground" onClick={() => toggleSort("email")}>Email{renderSortIcon("email")}</th>
                <th className="pb-3 text-left font-medium text-muted text-xs uppercase tracking-wider">Password</th>
                <th className="pb-3 text-left font-medium text-muted text-xs uppercase tracking-wider cursor-pointer select-none hover:text-foreground" onClick={() => toggleSort("role")}>Role{renderSortIcon("role")}</th>
                <th className="pb-3 text-left font-medium text-muted text-xs uppercase tracking-wider">Access</th>
                <th className="pb-3 text-left font-medium text-muted text-xs uppercase tracking-wider cursor-pointer select-none hover:text-foreground" onClick={() => toggleSort("status")}>Status{renderSortIcon("status")}</th>
                <th className="pb-3 text-right font-medium text-muted text-xs uppercase tracking-wider">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {paginatedStaff.map((s) => (
                <tr
                  key={s.id}
                  className="hover:bg-surface/50 transition-colors"
                >
                  <td className="py-3 text-sm font-medium cursor-pointer hover:text-primary transition-colors" onClick={() => openEditModal(s)}>{s.name}</td>
                  <td className="py-3 text-sm text-muted max-w-[180px] truncate cursor-pointer hover:text-foreground transition-colors" onClick={() => openEditModal(s)}>{s.email}</td>
                  <td className="py-3 text-sm text-muted font-mono max-w-[120px] truncate">
                    {s.password_display ? (
                      <button
                        onClick={(e) => {
                          navigator.clipboard.writeText(s.password_display!);
                          setToast({ x: e.clientX, y: e.clientY });
                        }}
                        className="cursor-pointer hover:text-foreground transition-colors"
                        title="Click to copy password"
                      >
                        ••••••••
                      </button>
                    ) : (
                      <span className="text-xs text-muted/50">—</span>
                    )}
                  </td>
                  <td className="py-3">
                    <span className={`inline-flex items-center rounded-md px-2 py-0.5 text-xs font-medium ${
                      s.role === "administrator" ? "bg-purple-500/10 text-purple-400" : "bg-blue-500/10 text-blue-400"
                    }`}>
                      {s.role === "administrator" ? "Administrator" : "Staff"}
                    </span>
                  </td>
                  <td className="py-3 max-w-[200px]">
                    <div className="flex flex-wrap gap-1.5">
                      {pagePermissions.map((p) => {
                        const level = s.permissions[p.key] as AccessLevel;
                        if (level === "none") return null;
                        return (
                          <span key={p.key} className={`inline-flex items-center rounded-md px-2 py-0.5 text-xs font-medium ${accessColor[level]}`}>
                            {p.label} ({accessLabel[level]})
                          </span>
                        );
                      })}
                      {dashboardComponents.map((p) => {
                        if (!s.permissions[p.key]) return null;
                        return (
                          <span key={p.key} className="inline-flex items-center rounded-md bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">
                            {p.label}
                          </span>
                        );
                      })}
                      {Object.values(s.permissions).every((v) => v === "none" || v === false) && (
                        <span className="text-xs text-muted">No access</span>
                      )}
                    </div>
                  </td>
                  <td className="py-3"><StatusBadge status={s.status} /></td>
                  <td className="py-3 text-right" onClick={(e) => e.stopPropagation()}>
                    <button onClick={() => toggleStaffStatus(s.id)}
                      className={`cursor-pointer rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${s.status === "active"
                          ? "bg-red-500/10 text-red-400 hover:bg-red-500/20"
                          : "bg-primary/10 text-primary hover:bg-primary/20"
                        }`}>
                      {s.status === "active" ? "Deactivate" : "Activate"}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {toast && (
          <div
            className="fixed z-50 pointer-events-none rounded-md bg-green-500/90 px-2.5 py-1 text-xs font-medium text-white shadow-lg animate-fade-in"
            style={{ left: toast.x - 10, top: toast.y - 32 }}
          >
            Copied!
          </div>
        )}

        {totalPages > 1 && (
          <Pagination currentPage={currentPage} totalPages={totalPages} onPageChange={setCurrentPage} />
        )}

        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <div className="rounded-xl border border-border bg-surface-elevated p-4">
            <p className="text-xs font-medium text-muted">Total Staff & Administrators</p>
            <p className="mt-1 text-2xl font-bold">{staffList.length}</p>
          </div>
          <div className="rounded-xl border border-border bg-surface-elevated p-4">
            <p className="text-xs font-medium text-muted">Active</p>
            <p className="mt-1 text-2xl font-bold text-primary">{staffList.filter((s) => s.status === "active").length}</p>
          </div>
        </div>
          </>
        )}
      </Card>

      {modalMode && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50" onClick={closeModal}>
          <div className="mx-4 w-full max-w-2xl rounded-2xl border border-border bg-background p-6 max-h-[90vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-5">
              <h2 className="text-lg font-bold">{modalMode === "add" ? "Add Staff" : "Edit Staff"}</h2>
              <button onClick={closeModal} className="cursor-pointer p-1.5 rounded-lg hover:bg-surface transition-colors">
                <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            <div className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-3">
                <div>
                  <label className="block text-sm font-medium mb-1.5">Full Name</label>
                  <input type="text" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })}
                    className="block w-full rounded-xl border border-border bg-transparent px-4 py-2.5 text-sm focus:border-primary/50 focus:ring-1 focus:ring-primary/30 transition-colors placeholder:text-muted"
                    placeholder="Full name" />
                </div>
                <div>
                  <label className="block text-sm font-medium mb-1.5">Email</label>
                  <input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })}
                    className="block w-full rounded-xl border border-border bg-transparent px-4 py-2.5 text-sm focus:border-primary/50 focus:ring-1 focus:ring-primary/30 transition-colors placeholder:text-muted"
                    placeholder="user@example.com" />
                </div>
                <div>
                  <label className="block text-sm font-medium mb-1.5">Password</label>
                  <div className="flex gap-2">
                    <input type="text" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })}
                      className="block w-full rounded-xl border border-border bg-transparent px-4 py-2.5 text-sm font-mono focus:border-primary/50 focus:ring-1 focus:ring-primary/30 transition-colors placeholder:text-muted"
                      placeholder={modalMode === "edit" ? "Leave empty to keep current" : "Leave empty to auto-generate"} />
                    <button type="button" onClick={() => setForm({ ...form, password: generatePassword() })}
                      className="cursor-pointer shrink-0 rounded-xl border border-border px-4 py-2.5 text-xs font-medium text-muted hover:text-foreground hover:bg-surface transition-colors">
                      Generate
                    </button>
                  </div>
                  {form.password && (
                    <p className="mt-1 text-xs text-muted">Password will be shown once. Copy it before saving.</p>
                  )}
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-3">
                <div>
                  <label className="block text-sm font-medium mb-1.5">Role</label>
                  <select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value as "staff" | "administrator" })}
                    className="block w-full rounded-xl border border-border bg-transparent px-4 py-2.5 text-sm focus:border-primary/50 focus:ring-1 focus:ring-primary/30 transition-colors">
                    <option value="staff">Staff</option>
                    <option value="administrator">Administrator</option>
                  </select>
                </div>
                {modalMode === "edit" && (
                <div>
                  <label className="block text-sm font-medium mb-1.5">Status</label>
                  <select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value as "active" | "inactive" })}
                    className="block w-full rounded-xl border border-border bg-transparent px-4 py-2.5 text-sm focus:border-primary/50 focus:ring-1 focus:ring-primary/30 transition-colors">
                    <option value="active">Active</option>
                    <option value="inactive">Inactive</option>
                  </select>
                </div>
                )}
              </div>

              <div>
                <label className="block text-sm font-medium mb-3">Page Access</label>
                <div className="grid gap-3 sm:grid-cols-2">
                  {pagePermissions.map((p) => (
                    <div key={p.key} className="rounded-xl border border-border p-4">
                      <div className="flex items-center justify-between mb-1">
                        <p className="text-sm font-medium">{p.label}</p>
                        <select value={String(form.permissions[p.key] || "none")} onChange={(e) => setPermLevel(p.key, e.target.value as AccessLevel)}
                          className="rounded-lg border border-border bg-background px-2 py-1 text-xs outline-none focus:ring-2 focus:ring-primary/20">
                          <option value="none">No Access</option>
                          <option value="view">View</option>
                          <option value="edit">Edit</option>
                        </select>
                      </div>
                      <p className="text-xs text-muted">{p.desc}</p>
                    </div>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium mb-3">Dashboard Components</label>
                <div className="grid gap-3 sm:grid-cols-2">
                  {dashboardComponents.map((p) => (
                    <label key={p.key} className="flex items-start gap-3 rounded-xl border border-border p-4 cursor-pointer hover:bg-surface/50 transition-colors">
                      <input type="checkbox" checked={!!form.permissions[p.key]} onChange={() => toggleDashComp(p.key)}
                        className="mt-0.5 h-4 w-4 rounded border-border accent-primary" />
                      <div>
                        <p className="text-sm font-medium">{p.label}</p>
                        <p className="text-xs text-muted">{p.desc}</p>
                      </div>
                    </label>
                  ))}
                </div>
              </div>

              <div className="flex justify-end gap-3 pt-2">
                <button onClick={closeModal}
                  className="cursor-pointer rounded-xl border border-border px-5 py-2.5 text-sm font-medium text-muted hover:text-foreground hover:bg-surface transition-colors">
                  Cancel
                </button>
                <button onClick={handleSave} disabled={!form.name.trim() || !form.email.trim()}
                  className="cursor-pointer rounded-xl bg-primary px-5 py-2.5 text-sm font-medium text-white hover:bg-primary-dark disabled:opacity-40 transition-colors">
                  {modalMode === "add" ? "Add Staff Member" : "Save Changes"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      <Card>
        <div className="flex items-center justify-between mb-4">
          <div>
            <h2 className="font-semibold text-sm">Auth debug</h2>
            <p className="text-xs text-muted">Raw DB response from users table</p>
          </div>
          <span className="text-xs text-muted">{loading ? "Loading..." : `Fetched ${dbRawData?.length ?? 0} rows`}</span>
        </div>
        {fetchError && (
          <div className="mb-3 rounded-xl bg-red-500/10 border border-red-500/20 px-4 py-3">
            <p className="text-sm text-red-400 font-medium">API Error</p>
            <p className="text-xs text-red-400/70 mt-1">{fetchError}</p>
          </div>
        )}
        <pre className="max-h-72 overflow-auto rounded-xl border border-border bg-surface p-4 text-xs text-muted">
          {JSON.stringify(dbRawData ?? [], null, 2)}
        </pre>
      </Card>
    </>
  );
}
