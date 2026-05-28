"use client";

import { useState } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { useRouter } from "next/navigation";
import { createClient } from "@/utils/supabase/client";

export default function LoginPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [showSetup, setShowSetup] = useState(false);
  const [setupMsg, setSetupMsg] = useState("");
  const { login } = useAuth();
  const router = useRouter();
  const supabase = createClient();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setSubmitting(true);
    const err = await login(email, password);
    setSubmitting(false);
    if (err) {
      setError(err);
    } else {
      router.push("/");
    }
  };

  const handleSetup = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setSetupMsg("");
    setSubmitting(true);

    const { data, error: signUpError } = await supabase.auth.signUp({
      email,
      password,
      options: {
        data: { role: "administrator", name: email.split("@")[0] },
      },
    });

    setSubmitting(false);

    if (signUpError) {
      setError(signUpError.message);
      return;
    }

    if (data?.user?.identities?.length === 0) {
      setError("This email is already registered. Try signing in.");
      return;
    }

    if (data?.user?.email_confirmed_at) {
      setSetupMsg("Account created! You are now logged in as admin.");
      await login(email, password);
      router.push("/");
    } else {
      setSetupMsg(
        "Account created! Check your email for a confirmation link, then sign in above."
      );
    }
  };

  return (
    <div className="flex min-h-[80vh] items-center justify-center px-4 py-12">
      <div className="w-full max-w-sm">
        <div className="text-center mb-8">
          <div className="inline-flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-primary to-primary-dark">
              <span className="text-xs font-bold text-white">A</span>
            </div>
          </div>
          <h1 className="mt-5 text-2xl font-bold tracking-tight">Welcome back</h1>
          <p className="mt-1.5 text-sm text-muted">Sign in to the admin panel</p>
        </div>

        <div className="rounded-2xl border border-border bg-surface-elevated p-6">
          <form onSubmit={handleSubmit} className="space-y-4">
            {error && (
              <div className="rounded-xl bg-red-500/10 border border-red-500/20 px-4 py-3 text-sm text-red-400">
                {error}
              </div>
            )}
            {setupMsg && (
              <div className="rounded-xl bg-primary/10 border border-primary/20 px-4 py-3 text-sm text-primary">
                {setupMsg}
              </div>
            )}
            <div>
              <label htmlFor="email" className="block text-sm font-medium">Email</label>
              <input id="email" type="email" value={email} onChange={(e) => setEmail(e.target.value)}
                className="mt-1.5 block w-full rounded-xl border border-border bg-transparent px-4 py-2.5 text-sm focus:border-primary/50 focus:ring-1 focus:ring-primary/30 transition-colors placeholder:text-muted"
                placeholder="you@example.com" required />
            </div>
            <div>
              <label htmlFor="password" className="block text-sm font-medium">Password</label>
              <input id="password" type="password" value={password} onChange={(e) => setPassword(e.target.value)}
                className="mt-1.5 block w-full rounded-xl border border-border bg-transparent px-4 py-2.5 text-sm focus:border-primary/50 focus:ring-1 focus:ring-primary/30 transition-colors placeholder:text-muted"
                placeholder="Enter your password" required />
            </div>
            <button type="submit" disabled={submitting}
              className="w-full rounded-xl bg-primary py-2.5 text-sm font-medium text-white hover:bg-primary-dark transition-colors disabled:opacity-50">
              {submitting ? "Please wait..." : "Sign in"}
            </button>
          </form>

          <div className="mt-4 text-center">
            <button onClick={() => { setShowSetup(!showSetup); setError(""); setSetupMsg(""); }}
              className="text-xs text-muted hover:text-foreground transition-colors">
              {showSetup ? "Back to sign in" : "First time? Create admin account"}
            </button>
          </div>

          {showSetup && (
            <form onSubmit={handleSetup} className="mt-4 pt-4 border-t border-border space-y-3">
              <p className="text-xs text-muted">
                This creates the first admin account. After setup, sign in above.
              </p>
              <button type="submit" disabled={submitting || !email || !password}
                className="w-full rounded-xl border border-primary/30 py-2.5 text-sm font-medium text-primary hover:bg-primary/5 transition-colors disabled:opacity-50">
                {submitting ? "Creating..." : "Create Admin Account"}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
