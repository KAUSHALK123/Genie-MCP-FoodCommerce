"use client";

import React, { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useAuth } from "@/contexts/AuthContext";

export function RequireAuthGuard({ children }: { children: React.ReactNode }) {
  const { session, loading } = useAuth();
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    if (!loading && !session) {
      const nextParam = encodeURIComponent(
        pathname + (typeof window !== "undefined" ? window.location.search : ""),
      );
      router.replace(`/login?next=${nextParam}`);
    }
  }, [loading, session, router, pathname]);

  if (loading || !session) {
    return (
      <div className="mx-auto max-w-5xl px-4 py-12">
        <div className="space-y-4 animate-pulse">
          <div className="h-8 w-56 rounded-xl bg-[#E5DDD0]/70" />
          <div className="h-40 w-full rounded-2xl bg-[#E5DDD0]/50" />
          <div className="h-32 w-2/3 rounded-2xl bg-[#E5DDD0]/40" />
        </div>
      </div>
    );
  }

  return <>{children}</>;
}
