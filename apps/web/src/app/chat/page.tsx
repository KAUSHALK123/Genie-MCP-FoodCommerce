"use client";

import React, { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { GenieWorkspace } from "@/components/GenieWorkspace";
import { RequireAuthGuard } from "@/components/RequireAuthGuard";

function ChatPageInner() {
  const searchParams = useSearchParams();
  const initialPrompt = searchParams.get("prompt") || undefined;
  return <GenieWorkspace initialPrompt={initialPrompt} />;
}

export default function ChatPage() {
  return (
    <RequireAuthGuard>
      <Suspense
        fallback={<div className="p-8 text-sm text-[#57534E]">Opening Genie workspace...</div>}
      >
        <ChatPageInner />
      </Suspense>
    </RequireAuthGuard>
  );
}
