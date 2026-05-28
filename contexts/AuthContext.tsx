"use client";

import { createContext, useContext, useEffect, useState } from "react";
import { createClient } from "@/utils/supabase/client";
import { useRouter } from "next/navigation";

type AccessLevel = "none" | "view" | "edit";

interface UserProfile {
  id: number;
  uuid: string;
  name: string;
  email: string;
  phone: string | null;
  role: "administrator" | "staff" | "client";
  status: "active" | "inactive";
  site_id: number;
  notification_corner: string;
  permissions: Record<string, AccessLevel | boolean>;
}

interface UpdateProfilePayload {
  name?: string;
  email?: string;
  phone?: string | null;
  role?: string;
  notification_corner?: string;
}

interface AuthContextType {
  user: UserProfile | null;
  loading: boolean;
  authError: string;
  authSession: any | null;
  isAdmin: boolean;
  isStaff: boolean;
  canAccess: boolean;
  login: (email: string, password: string) => Promise<string | null>;
  logout: () => Promise<void>;
  updateProfile: (payload: UpdateProfilePayload) => Promise<string | null>;
}

const AuthContext = createContext<AuthContextType>({
  user: null,
  loading: true,
  authError: "",
  authSession: null,
  isAdmin: false,
  isStaff: false,
  canAccess: false,
  login: async () => null,
  logout: async () => {},
  updateProfile: async () => null,
});

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [authSession, setAuthSession] = useState<any | null>(null);
  const router = useRouter();
  const supabase = createClient();

  const isAdmin = user?.role === "administrator";
  const isStaff = user?.role === "staff";
  const canAccess = isAdmin || isStaff;

  const [authError, setAuthError] = useState("");

  const fetchProfile = async (authId: string, email?: string) => {
    // Try matching by auth_id first
    let { data, error } = await supabase
      .from("users")
      .select("id, uuid, name, email, phone, role, status, site_id, notification_corner")
      .eq("auth_id", authId)
      .single();

    // Fallback: match by email (covers users created before the DB trigger existed)
    if ((error || !data) && email) {
      const r = await supabase
        .from("users")
        .select("id, uuid, name, email, phone, role, status, site_id, notification_corner")
        .eq("email", email)
        .single();
      data = r.data;
      error = r.error;
    }

    if (error || !data) {
      setAuthError(error?.message || "No profile found");
      setUser(null);
      return;
    }

    setAuthError("");

    let permissions: Record<string, AccessLevel | boolean> = {};
    if (data.role === "staff") {
      const { data: perms } = await supabase
        .from("staff_permissions")
        .select("page_key, access_level")
        .eq("staff_id", data.id);

      if (perms) {
        for (const p of perms) {
          permissions[p.page_key] = p.access_level as AccessLevel;
        }
      }
    }

    setUser({ ...data, permissions });
  };

  useEffect(() => {
    let cancelled = false;

    // Safety timeout — force loading false after 6s no matter what
    const safetyTimer = setTimeout(() => {
      if (!cancelled) { setLoading(false); }
    }, 6000);

    const init = async () => {
      try {
        const { data: { session } } = await supabase.auth.getSession();
        setAuthSession(session ?? null);

        if (session?.user) {
          await fetchProfile(session.user.id, session.user.email);
        } else {
          const { data: { user } } = await supabase.auth.getUser();
          if (user && !cancelled) {
            setAuthSession({ user });
            await fetchProfile(user.id, user.email);
          }
        }
      } catch {
        // user stays null — proxy handles redirect
      } finally {
        clearTimeout(safetyTimer);
        if (!cancelled) setLoading(false);
      }
    };

    init();

    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      async (event, session) => {
        setAuthSession(session ?? null);
        if (session?.user) {
          await fetchProfile(session.user.id, session.user.email);
        } else {
          setUser(null);
        }
      }
    );

    return () => {
      cancelled = true;
      clearTimeout(safetyTimer);
      subscription.unsubscribe();
    };
  }, []);

  const updateProfile = async ({ name, email, phone, role, notification_corner }: UpdateProfilePayload): Promise<string | null> => {
    if (!authSession?.user?.id) return "Not authenticated";

    const { data, error } = await supabase.rpc("update_my_profile", {
      p_name: name ?? null,
      p_phone: phone ?? null,
      p_email: email ?? null,
      p_role: role ?? null,
      p_notification_corner: notification_corner ?? null,
    });

    if (error) return error.message;

    const result = data as { success: boolean; message: string } | null;
    if (!result?.success) return result?.message || "Update failed";

    fetchProfile(authSession.user.id, authSession.user.email ?? undefined).catch(() => {});
    return null;
  };

  const login = async (email: string, password: string): Promise<string | null> => {
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) return error.message;
    return null;
  };

  const logout = async () => {
    setUser(null);
    setAuthError("");

    // Clear Supabase cookies immediately (client-side)
    const cookies = document.cookie.split("; ");
    for (const c of cookies) {
      const name = c.split("=")[0];
      if (name.startsWith("sb-")) {
        document.cookie = `${name}=; Path=/; Expires=Thu, 01 Jan 1970 00:00:00 GMT; SameSite=Lax`;
      }
    }

    // Navigate NOW — don't wait for the signOut network call
    window.location.href = "/auth/login";

    // Fire-and-forget: invalidate the server-side session
    supabase.auth.signOut().catch(() => {});
  };

  return (
    <AuthContext.Provider
      value={{ user, loading, authError, authSession, isAdmin, isStaff, canAccess, login, logout, updateProfile }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);
