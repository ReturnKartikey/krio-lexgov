import React, { Suspense } from "react";
import { LoginView } from "@/components/auth/LoginView";

export const metadata = {
  title: "Sign In",
  description: "Sign in or create a KRIO LexGov analyst workspace account.",
};

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen w-full bg-[#09090b] flex items-center justify-center">
          <div className="w-5 h-5 border-2 border-white/20 border-t-white rounded-full animate-spin" />
        </div>
      }
    >
      <LoginView />
    </Suspense>
  );
}
