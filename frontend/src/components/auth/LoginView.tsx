"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { useRouter, useSearchParams } from "next/navigation";
import { AnimatePresence, MotionConfig, motion } from "framer-motion";
import { AlertCircle, Eye, EyeOff, Loader2 } from "lucide-react";
import { sanitizeNextPath, useAuth } from "@/components/auth/AuthProvider";
import { toast } from "@/lib/toast";

const DEMO_EMAIL = "demo@krio.lexgov.in";
const DEMO_PASSWORD = "KrioDemo@2026";

const EASE_OUT_EXPO: [number, number, number, number] = [0.16, 1, 0.3, 1];

const INTENT_COPY: Record<string, string> = {
  bookmark: "Sign in to bookmark this order and add notes.",
  watch: "Sign in to follow this entity for new matches.",
  save_view: "Sign in to save this filter view to Ctrl/⌘ + K.",
  save_brief: "Sign in to archive this AI risk brief.",
  workspace: "Continue with your KRIO account to reach your workspace.",
  admin: "Sign in with an administrator account.",
};

const containerVariants = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: {
      staggerChildren: 0.045,
      delayChildren: 0.02,
    },
  },
};

const itemVariants = {
  hidden: { opacity: 0, y: 10 },
  visible: {
    opacity: 1,
    y: 0,
    transition: {
      duration: 0.26,
      ease: EASE_OUT_EXPO,
    },
  },
};

export function LoginView() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user, isLoading, login, register } = useAuth();

  const nextPath = sanitizeNextPath(searchParams.get("next"), "/workspace");
  const intentKey = searchParams.get("intent") || "";
  const intentSubtitle = INTENT_COPY[intentKey] || "";
  const initialMode = searchParams.get("mode") === "register" ? "register" : "login";

  const [mode, setMode] = useState<"login" | "register">(initialMode);
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [errorKey, setErrorKey] = useState(0);
  const [submitting, setSubmitting] = useState(false);

  const nameRef = useRef<HTMLInputElement>(null);
  const emailRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    document.title = mode === "login" ? "Sign in" : "Create account";
  }, [mode]);

  useEffect(() => {
    if (!isLoading && user) {
      router.replace(nextPath);
    }
  }, [isLoading, user, router, nextPath]);

  const showError = (msg: string) => {
    setError(msg);
    setErrorKey((k) => k + 1);
  };

  const handleModeSwitch = (nextMode: "login" | "register") => {
    if (nextMode === mode) return;
    setMode(nextMode);
    setError("");
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");

    const trimmedEmail = email.trim().toLowerCase();
    const trimmedName = fullName.trim();

    if (mode === "register" && trimmedName.length < 2) {
      showError("Enter your full name (at least 2 characters).");
      nameRef.current?.focus();
      return;
    }

    if (
      !trimmedEmail ||
      !trimmedEmail.includes("@") ||
      !trimmedEmail.split("@")[1]?.includes(".")
    ) {
      showError("Enter a valid email address.");
      emailRef.current?.focus();
      return;
    }

    if (!password) {
      showError("Enter your password.");
      passwordRef.current?.focus();
      return;
    }

    if (mode === "register" && password.length < 8) {
      showError("Password must be at least 8 characters.");
      passwordRef.current?.focus();
      return;
    }

    setSubmitting(true);
    try {
      if (mode === "login") {
        const profile = await login({
          email: trimmedEmail,
          password,
          remember_me: true,
        });
        toast.success("Welcome back", `Signed in as ${profile.full_name}`);
      } else {
        const profile = await register({
          email: trimmedEmail,
          full_name: trimmedName,
          password,
          remember_me: true,
        });
        toast.success("Account created", `Welcome to KRIO, ${profile.full_name}`);
      }
      router.push(nextPath);
    } catch (err: any) {
      showError(err?.detail || err?.message || "Authentication failed. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <MotionConfig reducedMotion="user">
      <main className="relative min-h-screen w-full overflow-hidden bg-[#09090b] text-white flex items-center justify-center px-6 py-12 selection:bg-white/20 selection:text-white">
        {/* Subtle breathing ambient light */}
        <motion.div
          aria-hidden="true"
          initial={{ opacity: 0.45 }}
          animate={{ opacity: [0.45, 0.72, 0.45] }}
          transition={{ duration: 8, repeat: Infinity, ease: "easeInOut" }}
          className="pointer-events-none absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-[54%] w-[640px] h-[440px] rounded-full"
          style={{
            background:
              "radial-gradient(ellipse at center, rgba(255,255,255,0.06) 0%, rgba(37,99,235,0.03) 40%, rgba(9,9,11,0) 72%)",
          }}
        />

        <motion.div
          variants={containerVariants}
          initial="hidden"
          animate="visible"
          className="relative z-10 w-full max-w-[336px] -translate-y-4 text-left"
        >
          {/* Brand Mark */}
          <motion.div variants={itemVariants} className="mb-10">
            <Link
              href="/"
              aria-label="KRIO home"
              className="group inline-flex items-center gap-2 opacity-95 hover:opacity-100 transition-opacity duration-150 ease-out"
            >
              <motion.span
                whileHover={{ scale: 1.06 }}
                transition={{ duration: 0.16, ease: EASE_OUT_EXPO }}
                className="inline-flex shrink-0"
              >
                <Image
                  src="/k_glyph_white.png"
                  alt=""
                  width={20}
                  height={20}
                  className="block w-5 h-5 object-contain -translate-y-[1px]"
                  priority
                />
              </motion.span>
              <span className="text-[15px] font-semibold tracking-[0.16em] leading-none text-white">
                KRIO
              </span>
            </Link>
          </motion.div>

          {/* Heading & Subtitle */}
          <motion.div variants={itemVariants} className="mb-8 min-h-[78px]">
            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={mode}
                initial={{ opacity: 0, y: 5 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -5 }}
                transition={{ duration: 0.16, ease: EASE_OUT_EXPO }}
                className="space-y-2"
              >
                <h1 className="text-[28px] font-semibold tracking-[-0.025em] leading-[1.15] text-white">
                  {mode === "login" ? "Sign in" : "Create account"}
                </h1>
                <p className="text-[13.5px] leading-[1.5] text-zinc-400">
                  {mode === "login"
                    ? intentSubtitle ||
                      "Continue with your KRIO account to reach your workspace."
                    : "Create a KRIO account for saved orders, watchlists, and AI briefs."}
                </p>
              </motion.div>
            </AnimatePresence>
          </motion.div>

          {/* Form */}
          <motion.form
            variants={itemVariants}
            layout
            onSubmit={handleSubmit}
            noValidate
            className="space-y-4"
          >
            <AnimatePresence initial={false} mode="popLayout">
              {mode === "register" && (
                <motion.div
                  key="auth-name-wrap"
                  layout
                  initial={{ opacity: 0, y: -6, scale: 0.985 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -6, scale: 0.985 }}
                  transition={{ duration: 0.18, ease: EASE_OUT_EXPO }}
                  className="space-y-1.5"
                >
                  <label htmlFor="auth-name" className="block text-xs font-medium text-zinc-400">
                    Full name
                  </label>
                  <input
                    ref={nameRef}
                    id="auth-name"
                    name="name"
                    type="text"
                    autoComplete="name"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Aarav Mehta"
                    className="w-full h-11 px-3.5 rounded-lg bg-white/[0.04] border border-white/[0.11] text-base sm:text-sm text-white placeholder:text-zinc-600 outline-none focus:bg-white/[0.06] focus:border-white/35 focus:ring-2 focus:ring-white/10 transition-[background-color,border-color,box-shadow] duration-150"
                  />
                </motion.div>
              )}
            </AnimatePresence>

            <motion.div layout transition={{ duration: 0.2, ease: EASE_OUT_EXPO }} className="space-y-1.5">
              <label htmlFor="auth-email" className="block text-xs font-medium text-zinc-400">
                Email address
              </label>
              <input
                ref={emailRef}
                id="auth-email"
                name="email"
                type="email"
                spellCheck={false}
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@firm.in"
                className="w-full h-11 px-3.5 rounded-lg bg-white/[0.04] border border-white/[0.11] text-base sm:text-sm text-white placeholder:text-zinc-600 outline-none focus:bg-white/[0.06] focus:border-white/35 focus:ring-2 focus:ring-white/10 transition-[background-color,border-color,box-shadow] duration-150"
              />
            </motion.div>

            <motion.div layout transition={{ duration: 0.2, ease: EASE_OUT_EXPO }} className="space-y-1.5">
              <label htmlFor="auth-password" className="block text-xs font-medium text-zinc-400">
                Password
              </label>
              <div className="relative">
                <input
                  ref={passwordRef}
                  id="auth-password"
                  name="password"
                  type={showPassword ? "text" : "password"}
                  spellCheck={false}
                  autoComplete={mode === "login" ? "current-password" : "new-password"}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={mode === "login" ? "••••••••" : "At least 8 characters"}
                  className="w-full h-11 pl-3.5 pr-11 rounded-lg bg-white/[0.04] border border-white/[0.11] text-base sm:text-sm text-white placeholder:text-zinc-600 outline-none focus:bg-white/[0.06] focus:border-white/35 focus:ring-2 focus:ring-white/10 transition-[background-color,border-color,box-shadow] duration-150"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  className="absolute inset-y-0 right-0 w-11 flex items-center justify-center text-zinc-500 hover:text-zinc-200 transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/25 rounded-r-lg"
                >
                  <AnimatePresence mode="wait" initial={false}>
                    <motion.span
                      key={showPassword ? "eye-off" : "eye"}
                      initial={{ opacity: 0, scale: 0.85 }}
                      animate={{ opacity: 1, scale: 1 }}
                      exit={{ opacity: 0, scale: 0.85 }}
                      transition={{ duration: 0.12, ease: EASE_OUT_EXPO }}
                      className="inline-flex"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </motion.span>
                  </AnimatePresence>
                </button>
              </div>
            </motion.div>

            <AnimatePresence initial={false}>
              {error && (
                <motion.div
                  key={`err-${errorKey}`}
                  role="alert"
                  initial={{ opacity: 0, y: -4, x: 0 }}
                  animate={{ opacity: 1, y: 0, x: [0, -5, 5, -3, 3, 0] }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={{
                    opacity: { duration: 0.16, ease: EASE_OUT_EXPO },
                    y: { duration: 0.16, ease: EASE_OUT_EXPO },
                    x: { duration: 0.28, ease: "easeOut" },
                  }}
                  className="px-3 py-2.5 rounded-lg bg-rose-500/10 border border-rose-500/25 text-rose-300 text-xs flex items-start gap-2"
                >
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
                  <span className="leading-relaxed">{error}</span>
                </motion.div>
              )}
            </AnimatePresence>

            <motion.button
              layout
              type="submit"
              disabled={submitting}
              whileTap={{ scale: 0.985 }}
              transition={{ duration: 0.15, ease: EASE_OUT_EXPO }}
              className="w-full h-11 mt-1 rounded-lg bg-[#f4f4f5] hover:bg-white text-[#09090b] text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors duration-150 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/50 focus-visible:ring-offset-2 focus-visible:ring-offset-[#09090b] disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer"
            >
              <AnimatePresence mode="wait" initial={false}>
                <motion.span
                  key={submitting ? "loading" : mode}
                  initial={{ opacity: 0, y: 3 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -3 }}
                  transition={{ duration: 0.14, ease: EASE_OUT_EXPO }}
                  className="inline-flex items-center gap-2"
                >
                  {submitting ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>{mode === "login" ? "Signing in..." : "Creating account..."}</span>
                    </>
                  ) : (
                    <span>{mode === "login" ? "Sign in" : "Create account"}</span>
                  )}
                </motion.span>
              </AnimatePresence>
            </motion.button>
          </motion.form>

          {/* Quiet Footer Links */}
          <motion.div variants={itemVariants} layout className="mt-7 space-y-2 text-xs text-zinc-500">
            <p>
              {mode === "login" ? "New to KRIO? " : "Already have an account? "}
              <button
                type="button"
                onClick={() => handleModeSwitch(mode === "login" ? "register" : "login")}
                className="text-zinc-300 hover:text-white underline underline-offset-4 decoration-zinc-600 hover:decoration-white transition-colors duration-150 cursor-pointer"
              >
                {mode === "login" ? "Create account" : "Sign in"}
              </button>
              {mode === "login" && (
                <>
                  <span className="mx-2 text-zinc-700">·</span>
                  <button
                    type="button"
                    onClick={() => {
                      setEmail(DEMO_EMAIL);
                      setPassword(DEMO_PASSWORD);
                      setError("");
                    }}
                    className="text-zinc-400 hover:text-white underline underline-offset-4 decoration-zinc-700 hover:decoration-white transition-colors duration-150 cursor-pointer"
                  >
                    Use demo account
                  </button>
                </>
              )}
            </p>
            <p>
              Trouble signing in? Email{" "}
              <a
                href="mailto:Krio27180@gmail.com"
                className="text-zinc-400 hover:text-zinc-200 underline underline-offset-4 decoration-zinc-700 hover:decoration-zinc-400 transition-colors duration-150"
              >
                Krio27180@gmail.com
              </a>
            </p>
          </motion.div>
        </motion.div>
      </main>
    </MotionConfig>
  );
}
