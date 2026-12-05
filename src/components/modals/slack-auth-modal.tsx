"use client";

import React, { useState } from "react";
import {
  Mail,
  Lock,
  Eye,
  EyeOff,
  ArrowRight,
  X,
  Building2,
  AlertCircle,
  ShieldCheck,
} from "lucide-react";
import { WorkspaceMember, Department, Organization } from "@/types";
import { createClient } from "@/lib/supabase/client";

interface SlackAuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  departments: Department[];
  currentUser: WorkspaceMember;
  teamMembers?: WorkspaceMember[];
  organizations?: Organization[];
  initialInviteCode?: string;
  onLoginSuccess: (user: WorkspaceMember, org?: Organization) => void;
  isDismissible?: boolean;
}

export function SlackAuthModal({
  isOpen,
  onClose,
  organizations = [],
  onLoginSuccess,
  isDismissible = false,
}: SlackAuthModalProps) {
  const supabase = createClient();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");

  const handlePasswordLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanEmail = email.trim().toLowerCase();
    const cleanPassword = password;

    if (!cleanEmail || !cleanPassword) {
      setErrorMsg("Please enter both your work email and password.");
      return;
    }

    setLoading(true);
    setErrorMsg("");

    try {
      await supabase.auth.signOut({ scope: "local" }).catch(() => {});

      const { data, error } = await supabase.rpc("verify_staff_login", {
        p_email: cleanEmail,
        p_password: cleanPassword,
      });

      if (error) {
        setErrorMsg(error.message || "Unable to verify credentials. Please try again.");
        setLoading(false);
        return;
      }

      const account = Array.isArray(data) ? data[0] : data;
      if (!account || !account.id) {
        setErrorMsg("Invalid email or password. Contact your workspace admin if you need an account.");
        setLoading(false);
        return;
      }

      const member: WorkspaceMember = {
        id: account.id,
        name: account.full_name || cleanEmail.split("@")[0],
        email: account.email || cleanEmail,
        avatar:
          account.avatar_url ||
          `https://api.dicebear.com/7.x/initials/svg?seed=${encodeURIComponent(account.full_name || cleanEmail)}`,
        role: (account.role as WorkspaceMember["role"]) || "member",
        department: (account.department as WorkspaceMember["department"]) || "dev",
        status: "online",
        statusText: `🟢 ${String(account.role || "member").toUpperCase()} • ${String(
          account.department || "dev"
        ).toUpperCase()}`,
        online: true,
        isActive: true,
      };

      try {
        await supabase.from("user_presence").upsert({
          user_id: member.id,
          name: member.name,
          avatar: member.avatar,
          department: member.department,
          role: member.role,
          status: "online",
          status_text: member.statusText,
        });
      } catch {}

      onLoginSuccess(member, organizations[0]);
      setPassword("");
      onClose();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Sign in failed. Please try again.";
      setErrorMsg(msg);
    } finally {
      setLoading(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div
      onClick={(e) => {
        if (isDismissible && e.target === e.currentTarget) {
          onClose();
        }
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-md p-4 animate-in fade-in duration-150"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[92vh]"
      >
        {/* Header */}
        <div className="p-6 pb-4 border-b border-neutral-100 dark:border-neutral-800 flex items-start justify-between">
          <div className="flex items-center space-x-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-indigo-500 via-purple-500 to-fuchsia-500 flex items-center justify-center shadow-lg text-white">
              <Building2 className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center space-x-2">
                <h2 className="font-extrabold text-lg text-neutral-900 dark:text-white tracking-tight">
                  Sign in to MayaChat
                </h2>
                {!isDismissible && (
                  <span className="text-[9px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded bg-indigo-500/20 text-indigo-600 dark:text-indigo-400 border border-indigo-500/30">
                    Required
                  </span>
                )}
              </div>
              <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
                Enter your staff email and password provided by your admin
              </p>
            </div>
          </div>

          {isDismissible && (
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-neutral-400 hover:text-neutral-700 dark:hover:text-white hover:bg-neutral-100 dark:hover:bg-neutral-800 transition cursor-pointer"
              title="Close"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        <div className="p-6 overflow-y-auto space-y-5 scrollbar-thin">
          {errorMsg && (
            <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-900/60 flex items-start space-x-2 text-rose-700 dark:text-rose-300 text-xs">
              <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          <form onSubmit={handlePasswordLogin} className="space-y-4">
            <div>
              <label className="block text-xs font-bold text-neutral-700 dark:text-neutral-300 mb-1.5">
                Staff Email Address
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-neutral-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@company.com"
                  className="w-full pl-10 pr-4 py-2.5 bg-neutral-50 dark:bg-neutral-800/80 border border-neutral-300 dark:border-neutral-700 rounded-xl text-sm text-neutral-900 dark:text-white placeholder-neutral-400 focus:outline-none focus:ring-2 focus:ring-emerald-500 transition"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-neutral-700 dark:text-neutral-300 mb-1.5">
                Password
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-neutral-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type={showPassword ? "text" : "password"}
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  className="w-full pl-10 pr-10 py-2.5 bg-neutral-50 dark:bg-neutral-800/80 border border-neutral-300 dark:border-neutral-700 rounded-xl text-sm text-neutral-900 dark:text-white placeholder-neutral-400 focus:outline-none focus:ring-2 focus:ring-emerald-500 transition"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-200 cursor-pointer"
                  title={showPassword ? "Hide password" : "Show password"}
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={loading || !email.trim() || !password}
              className="w-full py-2.5 px-4 bg-[#14855F] hover:bg-[#106e4e] text-white font-bold text-sm rounded-xl shadow-md transition flex items-center justify-center space-x-2 disabled:opacity-50 cursor-pointer"
            >
              <span>{loading ? "Signing in..." : "Sign In"}</span>
              {!loading && <ArrowRight className="w-4 h-4" />}
            </button>
          </form>

          <div className="pt-3 border-t border-neutral-100 dark:border-neutral-800 flex items-center space-x-2 text-[11px] text-neutral-500 dark:text-neutral-400">
            <ShieldCheck className="w-4 h-4 text-emerald-500 flex-shrink-0" />
            <span>
              Staff accounts are created exclusively by your Workspace Admin.
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
