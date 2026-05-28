"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Card from "@/components/ui/Card";
import { useAuth } from "@/contexts/AuthContext";
import { createClient } from "@/utils/supabase/client";
import StaffManagement from "@/components/staff/StaffManagement";

export default function ProfilePage() {
  const { user, loading, authSession, isAdmin, authError, logout, updateProfile } = useAuth();
  const router = useRouter();
  const supabase = createClient();
  const [saving, setSaving] = useState(false);
  const [saveMsg, setSaveMsg] = useState("");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [role, setRole] = useState("");
  const [notificationCorner, setNotificationCorner] = useState("top-right");
  const [isEditing, setIsEditing] = useState(false);
  const initialRole = useRef<string | null>(null);

  useEffect(() => {
    if (user) {
      setName(user.name || "");
      setEmail(user.email || "");
      setPhone(user.phone || "");
      setNotificationCorner(user.notification_corner || "top-right");
      if (!initialRole.current) {
        setRole(user.role || "");
        initialRole.current = user.role || null;
      }
    } else if (authSession?.user) {
      setName(authSession.user.user_metadata?.name ?? authSession.user.email ?? "");
      setEmail(authSession.user.email ?? "");
      setPhone(authSession.user.user_metadata?.phone ?? "");
      
      if (!initialRole.current) {
        // Fallback to user_metadata role or default to "administrator" if this is the admin panel
        const fallbackRole = authSession.user.user_metadata?.role || "administrator";
        setRole(fallbackRole);
        initialRole.current = fallbackRole;
      }
    }
  }, [user, authSession]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSaveMsg("");

    const payload: { name: string; email: string; phone: string | null; role?: string; notification_corner?: string } = { name, email, phone, notification_corner: notificationCorner };
    const roleChanged = isAdmin && role !== initialRole.current;
    if (roleChanged && !window.confirm("Are you sure you want to change this account's role?")) {
      setSaving(false);
      return;
    }
    if (roleChanged) payload.role = role;

    const err = await updateProfile(payload);
    setSaving(false);

    if (err) {
      setSaveMsg(err);
    } else {
      setSaveMsg("Profile saved!");
      initialRole.current = role;
      setIsEditing(false);
    }
  };

  useEffect(() => {
    if (!loading && !user && !authSession) {
      router.push("/auth/login");
    }
  }, [loading, user, authSession, router]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Profile & Staff Management</h1>
        <p className="text-sm text-muted">Manage your profile and staff access</p>
      </div>

      <Card>
        <div className="flex items-center justify-between mb-4">
          <h2 className="font-semibold text-sm">Your Profile</h2>
          <div className="flex items-center gap-2">
            <button onClick={() => logout()}
              className="cursor-pointer rounded-xl border border-red-500/30 px-4 py-2 text-xs font-medium text-red-400 hover:bg-red-500/10 transition-colors">
              Sign Out
            </button>
            <button onClick={() => setIsEditing(!isEditing)}
              className="cursor-pointer rounded-xl border border-border px-4 py-2 text-xs font-medium text-muted hover:text-foreground hover:bg-surface transition-colors">
              {isEditing ? "Cancel" : "Edit"}
            </button>
          </div>
        </div>

        {authError && !user && (
          <div className="mb-5 rounded-xl bg-red-500/10 border border-red-500/20 px-4 py-3">
            <p className="text-sm text-red-400 font-medium">Could not load profile</p>
            <p className="text-xs text-red-400/70 mt-1">{authError}</p>
          </div>
        )}

        {!user && authSession?.user && (
          <div className="mb-5 rounded-xl bg-yellow-500/10 border border-yellow-500/20 px-4 py-3">
            <p className="text-sm text-yellow-700 font-medium">Logged in from auth session, but the app could not load the full user profile from the database.</p>
            <p className="text-xs text-yellow-700/80 mt-1">The form is populated from your auth data while this is resolved.</p>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-5 max-w-full">
          <div className="grid gap-5 sm:grid-cols-2">
            <div>
              <label className="block text-sm font-medium">Full Name</label>
              <input type="text" value={name} onChange={(e) => setName(e.target.value)} disabled={!isEditing}
                className="mt-1.5 block w-full rounded-xl border border-border bg-transparent px-4 py-2.5 text-sm focus:border-primary/50 focus:ring-1 focus:ring-primary/30 transition-colors placeholder:text-muted disabled:opacity-50 disabled:cursor-not-allowed" />
            </div>
            <div>
              <label className="block text-sm font-medium">Email</label>
              <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} disabled={!isEditing || !isAdmin}
                className="mt-1.5 block w-full rounded-xl border border-border bg-transparent px-4 py-2.5 text-sm focus:border-primary/50 focus:ring-1 focus:ring-primary/30 transition-colors placeholder:text-muted disabled:opacity-50 disabled:cursor-not-allowed" />
            </div>
            <div>
              <label className="block text-sm font-medium">Phone</label>
              <input type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} disabled={!isEditing}
                className="mt-1.5 block w-full rounded-xl border border-border bg-transparent px-4 py-2.5 text-sm focus:border-primary/50 focus:ring-1 focus:ring-primary/30 transition-colors placeholder:text-muted disabled:opacity-50 disabled:cursor-not-allowed" />
            </div>
            <div>
              <label className="block text-sm font-medium">Role</label>
              {isAdmin && isEditing ? (
                <select value={role} onChange={(e) => setRole(e.target.value)}
                  className="mt-1.5 block w-full rounded-xl border border-border bg-transparent px-4 py-2.5 text-sm focus:border-primary/50 focus:ring-1 focus:ring-primary/30 transition-colors">
                  <option value="administrator">Administrator</option>
                  <option value="staff">Staff</option>
                  <option value="client">Client</option>
                </select>
              ) : (
                <input type="text" value={role === "administrator" ? "Administrator" : role === "staff" ? "Staff" : role === "client" ? "Client" : role ? role.charAt(0).toUpperCase() + role.slice(1) : "Administrator"} disabled
                  className="mt-1.5 block w-full rounded-xl border border-border bg-transparent px-4 py-2.5 text-sm opacity-50 cursor-not-allowed" />
              )}
            </div>
            <div>
              <label className="block text-sm font-medium">Notification Corner</label>
              <select value={notificationCorner} onChange={(e) => setNotificationCorner(e.target.value)} disabled={!isEditing}
                className="mt-1.5 block w-full rounded-xl border border-border bg-transparent px-4 py-2.5 text-sm focus:border-primary/50 focus:ring-1 focus:ring-primary/30 transition-colors disabled:opacity-50 disabled:cursor-not-allowed">
                <option value="top-right">Top Right</option>
                <option value="top-left">Top Left</option>
                <option value="bottom-right">Bottom Right</option>
                <option value="bottom-left">Bottom Left</option>
              </select>
            </div>
          </div>

          {saveMsg && (
            <p className={`text-sm ${saveMsg === "Profile saved!" ? "text-primary" : "text-red-400"}`}>{saveMsg}</p>
          )}

          {isEditing && (
            <button type="submit" disabled={saving}
              className="cursor-pointer rounded-xl bg-primary w-full py-2.5 text-sm font-medium text-white hover:bg-primary-dark disabled:opacity-50 transition-colors">
              {saving ? "Saving..." : "Save Changes"}
            </button>
          )}
        </form>
      </Card>

      {!loading && !user && (
        <Card>
          <div className="space-y-2">
            <p className="text-sm font-semibold">Auth state</p>
            <p className="text-sm text-red-400">No active user profile was loaded. Check the auth session and profile lookup.</p>
          </div>
        </Card>
      )}

      <Card>
        <div className="flex items-center justify-between mb-4">
          <div>
            <h2 className="font-semibold text-sm">Auth debug</h2>
            <p className="text-xs text-muted">Raw auth session and profile load details</p>
          </div>
          <span className="text-xs text-muted">{loading ? "Loading..." : "Ready"}</span>
        </div>
        <pre className="max-h-72 overflow-auto rounded-xl border border-border bg-surface p-4 text-xs text-muted">
          {JSON.stringify({ authSession, user, authError }, null, 2)}
        </pre>
      </Card>

      {isAdmin && <StaffManagement />}
    </div>
  );
}
