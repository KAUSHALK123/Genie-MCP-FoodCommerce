"use client";

import React from "react";
import { useParams } from "next/navigation";
import { GenieWorkspace } from "@/components/GenieWorkspace";
import { RequireAuthGuard } from "@/components/RequireAuthGuard";

export default function ConversationChatPage() {
  const params = useParams<{ id: string }>();
  return (
    <RequireAuthGuard>
      <GenieWorkspace initialConversationId={params.id} />
    </RequireAuthGuard>
  );
}
