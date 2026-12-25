"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { motion } from "framer-motion";
import {
  CheckCircle2,
  Clock,
  CloudRain,
  Code2,
  LogOut,
  MapPin,
  Menu,
  MessageSquare,
  Package,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRightClose,
  PanelRightOpen,
  Plus,
  Search,
  Send,
  ShoppingBag,
  Sparkles,
  Square,
  Sun,
  Trash2,
  User,
  Users,
  UtensilsCrossed,
  X,
} from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { useCart } from "@/contexts/CartContext";
import { apiFetch, streamChatSse } from "@/lib/api";
import type {
  OrderPreviewPayload,
  OrderRecordView,
  RecommendationDish,
  RecommendationRestaurant,
  ToolTraceEntry,
} from "@/lib/types";
import { GenieIcon, TwiggyLogo } from "./BrandMark";
import { DishCard } from "./DishCard";
import { LiveCartPanel } from "./LiveCartPanel";
import { OrderPreviewCard } from "./OrderPreviewCard";
import { SafeMarkdown } from "./SafeMarkdown";
import { SafetyBadgeStrip } from "./SafetyBadgeStrip";
import { ToolTracePanel } from "./ToolTracePanel";
import { SpeakMessageControls, VoiceDictationButton } from "./VoiceControls";

interface ConversationSummary {
  id: string;
  title: string;
  activeBudgetRupees: number | null;
  lastConfirmationToken: string | null;
  messageCount: number;
  updatedAt: string;
}

interface ChatMessageItem {
  id: string;
  role: "user" | "assistant";
  content: string;
  provider?: string | null;
  model?: string | null;
  promptTokens?: number | null;
  completionTokens?: number | null;
  latencyMs?: number | null;
  toolTraces?: ToolTraceEntry[];
  recommendations?: {
    sourceTool: "search_restaurants" | "get_menu";
    restaurants?: RecommendationRestaurant[];
    restaurant?: RecommendationRestaurant;
    dishes?: RecommendationDish[];
  };
  preview?: OrderPreviewPayload;
  placedOrder?: OrderRecordView;
}

interface ContextRecommendationData {
  city: string;
  localTimeLabel: string;
  mealSlot: string;
  mealLabel: string;
  weather: {
    status: "live" | "unavailable";
    condition: "rainy" | "hot" | "cool" | "pleasant" | "unknown";
    temperatureC: number | null;
    label: string;
  };
  heuristicNote: string;
  safetyNote: string;
  suggestedPrompts: string[];
  dishes: Array<{
    dishId: string;
    dishName: string;
    priceRupees: number;
    estimatedEtaMinutes: number;
    rating: number;
    spiceLevel: number;
    vegType: string;
    restaurant: { id: string; name: string; cuisine: string };
  }>;
}

const WELCOME_SUGGESTIONS = [
  "Find something spicy under ₹300",
  "Dinner under ₹300",
  "Show vegetarian options",
  "Find highly rated biryani",
  "Reorder my last meal",
  "Track my order",
];

export function GenieWorkspace({
  initialConversationId,
  initialPrompt,
}: {
  initialConversationId?: string;
  initialPrompt?: string;
}) {
  const router = useRouter();
  const { session, logout } = useAuth();
  const { cart, refreshCart, syncCartFromStream } = useCart();

  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [activeConvId, setActiveConvId] = useState<string | undefined>(initialConversationId);
  const [convSearch, setConvSearch] = useState("");
  const [messages, setMessages] = useState<ChatMessageItem[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);

  const [leftOpen, setLeftOpen] = useState(true);
  const [rightOpen, setRightOpen] = useState(true);
  const [mobileLeftOpen, setMobileLeftOpen] = useState(false);
  const [mobileCartOpen, setMobileCartOpen] = useState(false);

  const [input, setInput] = useState("");
  const [voiceNotice, setVoiceNotice] = useState<string | null>(null);
  const [voiceMuted, setVoiceMuted] = useState(false);
  const [contextData, setContextData] = useState<ContextRecommendationData | null>(null);
  const [streaming, setStreaming] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);
  const [activePreview, setActivePreview] = useState<OrderPreviewPayload | null>(null);
  const [highValueStagePending, setHighValueStagePending] = useState(false);
  const [approvalBusy, setApprovalBusy] = useState(false);
  const [approvalError, setApprovalError] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const autoSubmittedPromptRef = useRef(false);

  const loadConversations = useCallback(async () => {
    try {
      const res = await apiFetch<{ conversations: ConversationSummary[] }>("/conversations");
      setConversations(res.conversations);
    } catch {
      // Ignore sidebar load error
    }
  }, []);

  const loadMessages = useCallback(async (convId: string) => {
    setHistoryLoading(true);
    setChatError(null);
    setActivePreview(null);
    setHighValueStagePending(false);
    try {
      const res = await apiFetch<{
        conversation: ConversationSummary;
        messages: Array<{
          id: string;
          role: "user" | "assistant";
          content: string;
          provider?: string | null;
          model?: string | null;
          promptTokens?: number | null;
          completionTokens?: number | null;
          latencyMs?: number | null;
          toolTraces?: ToolTraceEntry[];
        }>;
      }>(`/conversations/${convId}/messages`);
      setMessages(res.messages);
    } catch (err) {
      setChatError(err instanceof Error ? err.message : "Could not load conversation messages.");
    } finally {
      setHistoryLoading(false);
    }
  }, []);

  useEffect(() => {
    if (session) {
      void loadConversations();
    }
  }, [session, loadConversations]);

  useEffect(() => {
    if (!session || messages.length > 0) return;
    let cancelled = false;
    apiFetch<ContextRecommendationData>("/recommendations/context?limit=3")
      .then((res) => {
        if (!cancelled) setContextData(res);
      })
      .catch(() => {
        // Fallback gracefully to static WELCOME_SUGGESTIONS
      });
    return () => {
      cancelled = true;
    };
  }, [session, messages.length]);

  useEffect(() => {
    if (initialConversationId && session) {
      setActiveConvId(initialConversationId);
      void loadMessages(initialConversationId);
    }
  }, [initialConversationId, session, loadMessages]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, streaming, activePreview]);

  const sendMessage = useCallback(
    async (rawText: string) => {
      const text = rawText.trim();
      if (!text || streaming) return;

      setChatError(null);
      setApprovalError(null);
      setInput("");
      setStreaming(true);

      const userMsgId = `u_${Date.now()}`;
      const assistantMsgId = `a_${Date.now()}`;

      setMessages((prev) => [
        ...prev,
        { id: userMsgId, role: "user", content: text },
        { id: assistantMsgId, role: "assistant", content: "", toolTraces: [] },
      ]);

      const controller = new AbortController();
      abortRef.current = controller;
      let resolvedConvId = activeConvId;

      try {
        await streamChatSse({
          conversationId: activeConvId,
          message: text,
          signal: controller.signal,
          onEvent: (eventType, payload) => {
            if (eventType === "conversation") {
              resolvedConvId = String(payload.conversationId ?? "");
              setActiveConvId(resolvedConvId);
              void loadConversations();
            } else if (eventType === "text_delta") {
              const delta = String(payload.delta ?? "");
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantMsgId ? { ...m, content: m.content + delta } : m,
                ),
              );
            } else if (eventType === "tool_call") {
              const entry: ToolTraceEntry = {
                toolCallId: String(payload.toolCallId ?? ""),
                toolName: String(payload.toolName ?? "tool"),
                args: (payload.args as Record<string, unknown>) ?? {},
                status: "running",
                errorCode: null,
                durationMs: 0,
              };
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantMsgId
                    ? { ...m, toolTraces: [...(m.toolTraces ?? []), entry] }
                    : m,
                ),
              );
            } else if (eventType === "tool_result") {
              const tcId = String(payload.toolCallId ?? "");
              setMessages((prev) =>
                prev.map((m) => {
                  if (m.id !== assistantMsgId) return m;
                  const traces = [...(m.toolTraces ?? [])];
                  const idx = traces.findIndex((t) => t.toolCallId === tcId);
                  const updated: ToolTraceEntry = {
                    toolCallId: tcId,
                    toolName: String(payload.toolName ?? "tool"),
                    args: traces[idx]?.args ?? {},
                    status: (payload.status as ToolTraceEntry["status"]) ?? "success",
                    errorCode: (payload.errorCode as string | null) ?? null,
                    durationMs: Number(payload.durationMs ?? 0),
                    resultSummary: (payload.result as Record<string, unknown>) ?? {},
                  };
                  if (idx >= 0) traces[idx] = updated;
                  else traces.push(updated);
                  return { ...m, toolTraces: traces };
                }),
              );
            } else if (eventType === "recommendations") {
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantMsgId
                    ? {
                        ...m,
                        recommendations: {
                          sourceTool: payload.sourceTool as "search_restaurants" | "get_menu",
                          restaurants: payload.restaurants as
                            RecommendationRestaurant[] | undefined,
                          restaurant: payload.restaurant as RecommendationRestaurant | undefined,
                          dishes: payload.dishes as RecommendationDish[] | undefined,
                        },
                      }
                    : m,
                ),
              );
            } else if (eventType === "cart_sync" && payload.cart) {
              syncCartFromStream(payload.cart as Record<string, unknown>);
              setActivePreview(null);
              setHighValueStagePending(false);
            } else if (eventType === "preview_ready") {
              const previewObj = (payload.preview ?? payload) as unknown as OrderPreviewPayload;
              setActivePreview(previewObj);
              setHighValueStagePending(false);
              setMessages((prev) =>
                prev.map((m) => (m.id === assistantMsgId ? { ...m, preview: previewObj } : m)),
              );
            } else if (eventType === "order_placed") {
              const orderObj = (payload.order ?? payload) as unknown as OrderRecordView;
              setActivePreview(null);
              setHighValueStagePending(false);
              void refreshCart();
              setMessages((prev) =>
                prev.map((m) => (m.id === assistantMsgId ? { ...m, placedOrder: orderObj } : m)),
              );
            } else if (eventType === "done") {
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantMsgId
                    ? {
                        ...m,
                        id: String(payload.messageId ?? assistantMsgId),
                        provider: String(payload.provider ?? ""),
                        model: String(payload.model ?? ""),
                        promptTokens: Number(payload.promptTokens ?? 0),
                        completionTokens: Number(payload.completionTokens ?? 0),
                        latencyMs: Number(payload.latencyMs ?? 0),
                      }
                    : m,
                ),
              );
              setStreaming(false);
              void loadConversations();
              void refreshCart();
            } else if (eventType === "error") {
              setStreaming(false);
              setChatError(String(payload.message ?? "Genie encountered an error."));
            }
          },
        });
      } catch (err) {
        if ((err as { name?: string })?.name === "AbortError") {
          setMessages((prev) =>
            prev.map((m) =>
              m.id === assistantMsgId && !m.content
                ? { ...m, content: "*Generation stopped by user.*" }
                : m,
            ),
          );
        } else {
          setChatError(
            err instanceof Error ? err.message : "Connection failed during Genie stream.",
          );
        }
      } finally {
        abortRef.current = null;
        setStreaming(false);
        if (resolvedConvId && resolvedConvId !== initialConversationId) {
          window.history.replaceState(null, "", `/chat/${resolvedConvId}`);
        }
      }
    },
    [
      streaming,
      activeConvId,
      initialConversationId,
      loadConversations,
      refreshCart,
      syncCartFromStream,
    ],
  );

  // Trigger landing prompt seamlessly once session & history settle
  useEffect(() => {
    if (initialPrompt && session && !initialConversationId && !autoSubmittedPromptRef.current) {
      autoSubmittedPromptRef.current = true;
      void sendMessage(initialPrompt);
    }
  }, [initialPrompt, session, initialConversationId, sendMessage]);

  const handleStop = () => {
    abortRef.current?.abort();
  };

  const handleNewConversation = () => {
    setActiveConvId(undefined);
    setMessages([]);
    setActivePreview(null);
    setHighValueStagePending(false);
    setChatError(null);
    setMobileLeftOpen(false);
    router.push("/chat");
  };

  const handleSelectConversation = (id: string) => {
    setActiveConvId(id);
    setMobileLeftOpen(false);
    router.push(`/chat/${id}`);
  };

  const handleDeleteConversation = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      await apiFetch(`/conversations/${id}`, { method: "DELETE" });
      setConversations((prev) => prev.filter((c) => c.id !== id));
      if (activeConvId === id) {
        handleNewConversation();
      }
    } catch {
      // ignore delete error
    }
  };

  const handleManualPreviewFromCart = async () => {
    if (!activeConvId) {
      await sendMessage("Preview my order now.");
      return;
    }
    setMobileCartOpen(false);
    await sendMessage("Preview my order now.");
  };

  const handleApproveOrder = async (highValueConfirmed: boolean) => {
    if (!activeConvId || !activePreview || approvalBusy) return;
    setApprovalBusy(true);
    setApprovalError(null);
    try {
      const res = await apiFetch<{
        status: "placed" | "awaiting_high_value_confirmation";
        order?: OrderRecordView;
        message?: string;
      }>(`/conversations/${activeConvId}/approve`, {
        method: "POST",
        body: JSON.stringify({
          confirmation_id: activePreview.confirmation_id,
          high_value_confirmed: highValueConfirmed,
        }),
      });

      if (res.status === "awaiting_high_value_confirmation") {
        setHighValueStagePending(true);
      } else if (res.status === "placed" && res.order) {
        setActivePreview(null);
        setHighValueStagePending(false);
        await refreshCart();
        setMessages((prev) => [
          ...prev,
          {
            id: `ord_${Date.now()}`,
            role: "assistant",
            content: `Order **${res.order!.order_id ?? res.order!.id}** confirmed and placed via Twiggy MCP!`,
            placedOrder: res.order,
          },
        ]);
      }
    } catch (err) {
      setApprovalError(err instanceof Error ? err.message : "Could not approve order.");
    } finally {
      setApprovalBusy(false);
    }
  };

  const handleRejectOrder = async () => {
    if (!activeConvId || !activePreview || approvalBusy) return;
    setApprovalBusy(true);
    setApprovalError(null);
    try {
      await apiFetch(`/conversations/${activeConvId}/reject`, {
        method: "POST",
        body: JSON.stringify({
          confirmation_id: activePreview.confirmation_id,
          reason: "Rejected by user in chat workspace",
        }),
      });
      setActivePreview(null);
      setHighValueStagePending(false);
      setMessages((prev) => [
        ...prev,
        {
          id: `rej_${Date.now()}`,
          role: "assistant",
          content:
            "Order preview cancelled. Your cart items remain untouched so you can make changes.",
        },
      ]);
    } catch (err) {
      setApprovalError(err instanceof Error ? err.message : "Could not reject preview.");
    } finally {
      setApprovalBusy(false);
    }
  };

  const filteredConversations = useMemo(() => {
    const q = convSearch.trim().toLowerCase();
    if (!q) return conversations;
    return conversations.filter((c) => c.title.toLowerCase().includes(q));
  }, [conversations, convSearch]);

  const cartCount = cart?.itemCount ?? cart?.item_count ?? 0;

  const LeftRailContent = (
    <div className="flex h-full flex-col justify-between bg-[#F3EDE3]/65 p-3.5">
      <div className="min-h-0 flex-1 flex flex-col">
        <div className="flex items-center justify-between px-1 pb-3">
          <TwiggyLogo href="/" />
          <button
            type="button"
            onClick={() => setMobileLeftOpen(false)}
            className="rounded-lg p-1.5 text-[#57534E] lg:hidden"
            aria-label="Close sidebar"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <button
          type="button"
          onClick={handleNewConversation}
          className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#E85D04] px-3 py-2.5 text-xs font-semibold text-white shadow-xs shadow-[#E85D04]/25 hover:bg-[#C94A02]"
        >
          <Plus className="h-4 w-4" />
          New Conversation
        </button>

        <div className="relative mt-3">
          <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-[#57534E]" />
          <input
            value={convSearch}
            onChange={(e) => setConvSearch(e.target.value)}
            placeholder="Search chats..."
            className="w-full rounded-xl border border-[#E5DDD0] bg-[#FFFDF9] py-1.5 pr-3 pl-8 text-xs text-[#1C1917]"
          />
        </div>

        <div className="mt-3 min-h-0 flex-1 space-y-1 overflow-y-auto pr-0.5">
          {filteredConversations.length === 0 ? (
            <p className="px-2 py-4 text-center text-xs text-[#57534E]">No conversations yet.</p>
          ) : (
            filteredConversations.map((c) => {
              const active = c.id === activeConvId;
              return (
                <div
                  key={c.id}
                  onClick={() => handleSelectConversation(c.id)}
                  className={`group flex cursor-pointer items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-xs transition ${
                    active
                      ? "bg-[#FFFDF9] font-semibold text-[#1C1917] shadow-xs border border-[#E5DDD0]"
                      : "text-[#57534E] hover:bg-[#FFFDF9]/60 hover:text-[#1C1917]"
                  }`}
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <MessageSquare className="h-3.5 w-3.5 shrink-0 text-[#E85D04]" />
                    <span className="truncate">{c.title}</span>
                  </span>
                  <button
                    type="button"
                    onClick={(e) => void handleDeleteConversation(c.id, e)}
                    className="opacity-0 group-hover:opacity-100 rounded p-1 text-[#57534E] hover:text-[#DC2626]"
                    aria-label={`Delete conversation ${c.title}`}
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Bottom Navigation & Safety Card */}
      <div className="mt-3 space-y-2 border-t border-[#E5DDD0] pt-3 text-xs">
        {session && (
          <div className="rounded-xl border border-[#E5DDD0] bg-[#FFFDF9] p-2.5">
            <p className="font-semibold text-[#1C1917] truncate">{session.user.name}</p>
            <div className="mt-1.5">
              <SafetyBadgeStrip session={session} compact />
            </div>
          </div>
        )}
        <div className="grid grid-cols-2 gap-1">
          {[
            { href: "/restaurants", label: "Restaurants", icon: UtensilsCrossed },
            { href: "/groups", label: "Group Order", icon: Users },
            { href: "/orders", label: "Orders", icon: Package },
            { href: "/profile", label: "Profile", icon: User },
            { href: "/addresses", label: "Addresses", icon: MapPin },
            { href: "/mcp-docs", label: "MCP Docs", icon: Code2 },
          ].map(({ href, label, icon: Icon }) => (
            <Link
              key={href}
              href={href}
              className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1.5 font-medium text-[#57534E] hover:bg-[#FFFDF9] hover:text-[#1C1917]"
            >
              <Icon className="h-3.5 w-3.5 text-[#E85D04]" />
              {label}
            </Link>
          ))}
          <button
            type="button"
            onClick={() => void logout().then(() => router.push("/login"))}
            className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1.5 font-medium text-[#DC2626] hover:bg-[#FEE2E2]/50"
          >
            <LogOut className="h-3.5 w-3.5" />
            Logout
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex h-screen w-full overflow-hidden bg-[#FAF7F2]">
      {/* Desktop Left Sidebar */}
      {leftOpen && (
        <aside className="hidden h-full w-64 shrink-0 border-r border-[#E5DDD0] lg:block">
          {LeftRailContent}
        </aside>
      )}

      {/* Mobile Left Drawer */}
      {mobileLeftOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div className="h-full w-72 border-r border-[#E5DDD0] bg-[#FAF7F2] shadow-xl">
            {LeftRailContent}
          </div>
          <div
            className="flex-1 bg-[#1C1917]/30 backdrop-blur-xs"
            onClick={() => setMobileLeftOpen(false)}
          />
        </div>
      )}

      {/* Center Streaming Chat Cockpit */}
      <main className="relative flex min-w-0 flex-1 flex-col h-full">
        {/* Liquid-Glass Workspace Top Bar */}
        <div className="glass-nav flex h-14 shrink-0 items-center justify-between px-3 sm:px-5">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setMobileLeftOpen(true)}
              className="rounded-xl border border-[#E5DDD0] bg-[#FFFDF9] p-2 text-[#1C1917] lg:hidden"
              aria-label="Open conversations menu"
            >
              <Menu className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setLeftOpen((v) => !v)}
              className="hidden rounded-xl border border-[#E5DDD0] bg-[#FFFDF9] p-1.5 text-[#57534E] hover:text-[#1C1917] lg:inline-flex"
              aria-label={leftOpen ? "Collapse left sidebar" : "Expand left sidebar"}
            >
              {leftOpen ? (
                <PanelLeftClose className="h-4 w-4" />
              ) : (
                <PanelLeftOpen className="h-4 w-4" />
              )}
            </button>
            <GenieIcon size={28} />
            <div>
              <h1 className="text-sm font-bold leading-none text-[#1C1917]">Genie Workspace</h1>
              <p className="mt-0.5 text-[11px] text-[#57534E]">
                Connected to live <code className="font-mono-code">/mcp</code> (13 tools)
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setMobileCartOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#E5DDD0] bg-[#FFFDF9] px-3 py-1.5 text-xs font-semibold text-[#1C1917] xl:hidden"
            >
              <ShoppingBag className="h-3.5 w-3.5 text-[#E85D04]" />
              Cart ({cartCount})
            </button>
            <button
              type="button"
              onClick={() => setRightOpen((v) => !v)}
              className="hidden rounded-xl border border-[#E5DDD0] bg-[#FFFDF9] p-1.5 text-[#57534E] hover:text-[#1C1917] xl:inline-flex"
              aria-label={rightOpen ? "Collapse cart panel" : "Expand cart panel"}
            >
              {rightOpen ? (
                <PanelRightClose className="h-4 w-4" />
              ) : (
                <PanelRightOpen className="h-4 w-4" />
              )}
            </button>
          </div>
        </div>

        {/* Scrollable Message Stream */}
        <div className="flex-1 overflow-y-auto px-3 py-5 sm:px-6">
          <div className="mx-auto max-w-3xl space-y-5">
            {historyLoading ? (
              <div className="space-y-4 animate-pulse">
                <div className="h-14 w-2/3 rounded-2xl bg-[#E5DDD0]/60" />
                <div className="h-28 w-full rounded-2xl bg-[#E5DDD0]/40" />
              </div>
            ) : messages.length === 0 ? (
              /* Empty Conversation Welcome Screen */
              <div className="py-6 sm:py-10">
                <div className="editorial-card rounded-3xl p-6 sm:p-8 text-center">
                  <div className="mx-auto flex justify-center">
                    <GenieIcon size={48} />
                  </div>
                  <h2 className="mt-4 font-display text-2xl font-bold text-[#1C1917] sm:text-3xl">
                    Hi {session?.user.name ?? "there"}, what are we ordering?
                  </h2>
                  <p className="mt-2 text-sm text-[#57534E]">
                    Genie checks open restaurants, diet rules, declared allergens, ETA, and budgets
                    using Twiggy&apos;s remote MCP server.
                  </p>
                  {session && (
                    <div className="mt-4 flex justify-center">
                      <SafetyBadgeStrip session={session} />
                    </div>
                  )}

                  {contextData && (
                    <div
                      data-testid="context-banner"
                      className="mt-5 rounded-2xl border border-[#E5DDD0] bg-[#FAF7F2]/90 p-3.5 text-left"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-[#1C1917]">
                          <span className="inline-flex items-center gap-1 rounded-full bg-[#FFF1E6] px-2.5 py-0.5 text-[#E85D04]">
                            <Clock className="h-3 w-3" />
                            {contextData.mealLabel} · {contextData.localTimeLabel}
                          </span>
                          <span className="inline-flex items-center gap-1 rounded-full border border-[#E5DDD0] bg-white px-2.5 py-0.5 text-[#57534E]">
                            {contextData.weather.condition === "rainy" ? (
                              <CloudRain className="h-3 w-3 text-[#2563EB]" />
                            ) : (
                              <Sun className="h-3 w-3 text-[#D97706]" />
                            )}
                            {contextData.city}: {contextData.weather.label}
                          </span>
                        </div>
                        <span className="text-[10px] font-medium text-[#78716C]">
                          Time + Open-Meteo cue
                        </span>
                      </div>
                      <p className="mt-2 text-xs text-[#57534E]">{contextData.heuristicNote}</p>
                      <p className="mt-1 text-[11px] text-[#78716C]">{contextData.safetyNote}</p>

                      {contextData.dishes.length > 0 && (
                        <div className="mt-3 grid gap-2 sm:grid-cols-3">
                          {contextData.dishes.slice(0, 3).map((d) => (
                            <button
                              key={d.dishId}
                              type="button"
                              onClick={() =>
                                void sendMessage(
                                  `Tell me about ${d.dishName} from ${d.restaurant.name} and add 1 to my cart if safe.`,
                                )
                              }
                              className="rounded-xl border border-[#E5DDD0] bg-white p-2.5 text-left transition hover:border-[#E85D04]/50 hover:bg-[#FFF1E6]/40"
                            >
                              <div className="flex items-start justify-between gap-1">
                                <span className="line-clamp-1 text-xs font-semibold text-[#1C1917]">
                                  {d.dishName}
                                </span>
                                <span className="shrink-0 text-xs font-bold text-[#E85D04]">
                                  ₹{d.priceRupees}
                                </span>
                              </div>
                              <p className="mt-0.5 line-clamp-1 text-[11px] text-[#57534E]">
                                {d.restaurant.name} · {d.estimatedEtaMinutes}m
                              </p>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  <div className="mt-5 grid gap-2 text-left sm:grid-cols-2">
                    {(contextData?.suggestedPrompts ?? WELCOME_SUGGESTIONS).map((s) => (
                      <button
                        key={s}
                        type="button"
                        onClick={() => void sendMessage(s)}
                        className="flex items-center justify-between rounded-xl border border-[#E5DDD0] bg-[#FAF7F2] px-3.5 py-2.5 text-xs font-medium text-[#1C1917] transition hover:border-[#E85D04]/50 hover:bg-[#FFF1E6]"
                      >
                        <span>{s}</span>
                        <Sparkles className="h-3.5 w-3.5 shrink-0 text-[#E85D04]" />
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            ) : (
              messages.map((msg, msgIdx) => {
                const isLastStreaming =
                  streaming && msgIdx === messages.length - 1 && msg.role === "assistant";
                if (msg.role === "user") {
                  return (
                    <div key={msg.id} className="flex justify-end">
                      <div className="max-w-[85%] rounded-2xl rounded-br-sm bg-[#1C1917] px-4 py-2.5 text-sm text-[#FAF7F2] shadow-xs">
                        {msg.content}
                      </div>
                    </div>
                  );
                }

                return (
                  <div key={msg.id} className="flex items-start gap-3">
                    <GenieIcon size={30} />
                    <div className="min-w-0 flex-1 space-y-2.5">
                      {msg.toolTraces && msg.toolTraces.length > 0 && (
                        <ToolTracePanel traces={msg.toolTraces} />
                      )}

                      <div className="editorial-card rounded-2xl rounded-tl-sm px-4 py-3">
                        {msg.content ? (
                          <SafeMarkdown content={msg.content} />
                        ) : isLastStreaming ? (
                          <span className="inline-flex items-center gap-2 text-xs text-[#57534E]">
                            <span className="h-2 w-2 animate-pulse rounded-full bg-[#E85D04]" />
                            Genie is thinking & executing MCP tools...
                          </span>
                        ) : null}

                        {isLastStreaming && msg.content && (
                          <span
                            aria-hidden="true"
                            className="ml-1 inline-block h-4 w-1.5 animate-pulse rounded-xs bg-[#E85D04] align-middle"
                          />
                        )}

                        {(msg.model || (!isLastStreaming && msg.content)) && (
                          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-[#E5DDD0]/60 pt-1.5">
                            {msg.model ? (
                              <p className="font-mono-code text-[10px] text-[#57534E]">
                                {msg.model}
                                {msg.latencyMs ? ` · ${msg.latencyMs}ms` : ""}
                                {msg.promptTokens || msg.completionTokens
                                  ? ` · ${(msg.promptTokens ?? 0) + (msg.completionTokens ?? 0)} tokens`
                                  : ""}
                              </p>
                            ) : (
                              <span />
                            )}
                            {!isLastStreaming && msg.content && (
                              <SpeakMessageControls
                                content={msg.content}
                                muted={voiceMuted}
                                onToggleMute={() => setVoiceMuted((v) => !v)}
                              />
                            )}
                          </div>
                        )}
                      </div>

                      {/* Structured Food Recommendations */}
                      {msg.recommendations && (
                        <div className="grid gap-3 sm:grid-cols-2">
                          {msg.recommendations.sourceTool === "search_restaurants" &&
                            msg.recommendations.restaurants?.flatMap((r) =>
                              (r.sample_safe_dishes ?? r.matching_dishes ?? [])
                                .slice(0, 2)
                                .map((d) => (
                                  <DishCard
                                    key={`${r.id}-${d.id}`}
                                    dish={d}
                                    restaurantId={r.id}
                                    restaurantName={`${r.name} · ${r.cuisine}`}
                                    restaurantIsOpen={r.is_open ?? r.isOpen ?? true}
                                    onAskGenie={(p) => void sendMessage(p)}
                                    onAddedToCart={() => setActivePreview(null)}
                                  />
                                )),
                            )}
                          {msg.recommendations.sourceTool === "get_menu" &&
                            msg.recommendations.dishes
                              ?.slice(0, 4)
                              .map((d) => (
                                <DishCard
                                  key={d.id}
                                  dish={d}
                                  restaurantId={msg.recommendations?.restaurant?.id}
                                  restaurantName={msg.recommendations?.restaurant?.name}
                                  restaurantIsOpen={
                                    msg.recommendations?.restaurant?.is_open ??
                                    msg.recommendations?.restaurant?.isOpen ??
                                    true
                                  }
                                  onAskGenie={(p) => void sendMessage(p)}
                                  onAddedToCart={() => setActivePreview(null)}
                                />
                              ))}
                        </div>
                      )}

                      {/* Inline Order Success Card */}
                      {msg.placedOrder && (
                        <motion.div
                          initial={{ opacity: 0, scale: 0.96 }}
                          animate={{ opacity: 1, scale: 1 }}
                          transition={{ duration: 0.25 }}
                          className="rounded-2xl border border-[#BBF7D0] bg-[#DCFCE7]/75 p-4 text-sm"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2 font-bold text-[#15803D]">
                              <CheckCircle2 className="h-5 w-5" />
                              Order Confirmed (Simulated Delivery)
                            </div>
                            <span className="font-mono-code rounded-lg bg-white px-2.5 py-1 text-xs font-bold text-[#1C1917]">
                              {msg.placedOrder.order_id ?? msg.placedOrder.id}
                            </span>
                          </div>
                          <p className="mt-1.5 text-xs text-[#1C1917]">
                            {msg.placedOrder.restaurant_name} · Total ₹
                            {msg.placedOrder.total_rupees} · ETA ~
                            {msg.placedOrder.estimated_eta_minutes} min
                          </p>
                          <div className="mt-3 flex gap-2">
                            <Link
                              href={`/orders/${msg.placedOrder.order_id ?? msg.placedOrder.id}`}
                              className="rounded-xl bg-[#15803D] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#166534]"
                            >
                              Track Live Order
                            </Link>
                            <Link
                              href="/orders"
                              className="rounded-xl border border-[#15803D]/30 bg-white px-3.5 py-2 text-xs font-semibold text-[#15803D]"
                            >
                              Order History
                            </Link>
                          </div>
                        </motion.div>
                      )}
                    </div>
                  </div>
                );
              })
            )}

            {/* Active Inline Order Preview Card Requiring Explicit User Action */}
            {activePreview && (
              <div className="pl-0 sm:pl-10">
                <OrderPreviewCard
                  preview={activePreview}
                  highValueStagePending={highValueStagePending}
                  submitting={approvalBusy}
                  errorMsg={approvalError}
                  onApprove={(hv) => void handleApproveOrder(hv)}
                  onReject={() => void handleRejectOrder()}
                  onEditCart={() => setMobileCartOpen(true)}
                />
              </div>
            )}

            {chatError && (
              <div className="rounded-2xl border border-[#FECACA] bg-[#FEE2E2] px-4 py-3 text-xs font-medium text-[#991B1B]">
                {chatError}
              </div>
            )}

            <div ref={bottomRef} />
          </div>
        </div>

        {/* Sticky Liquid-Glass Chat Composer */}
        <div className="shrink-0 px-3 pb-3 pt-1 sm:px-6 sm:pb-4">
          {voiceNotice && (
            <div className="mx-auto mb-1.5 flex max-w-3xl items-center justify-between rounded-xl border border-[#FCD34D] bg-[#FEF3C7] px-3 py-1.5 text-[11px] font-medium text-[#92400E]">
              <span>{voiceNotice}</span>
              <button
                type="button"
                onClick={() => setVoiceNotice(null)}
                className="ml-2 text-[#92400E]"
                aria-label="Dismiss voice notice"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void sendMessage(input);
            }}
            className="glass-composer mx-auto flex max-w-3xl items-end gap-2 rounded-2xl p-2"
          >
            <VoiceDictationButton
              disabled={streaming}
              onTranscribed={(transcript) => {
                setInput((prev) => (prev.trim() ? `${prev.trim()} ${transcript}` : transcript));
              }}
              onError={setVoiceNotice}
            />
            <textarea
              rows={1}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  void sendMessage(input);
                }
              }}
              placeholder="Ask Genie in English or Hinglish ('300 ke andar spicy veg'), or use Mic..."
              aria-label="Message Genie"
              className="max-h-32 min-h-[40px] flex-1 resize-none bg-transparent px-2.5 py-2 text-sm text-[#1C1917] placeholder:text-[#57534E]/80 focus:outline-none"
            />
            {streaming ? (
              <button
                type="button"
                onClick={handleStop}
                className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-xl bg-[#1C1917] px-3.5 text-xs font-semibold text-white hover:bg-[#DC2626]"
                aria-label="Stop generating"
              >
                <Square className="h-3.5 w-3.5 fill-current" />
                Stop
              </button>
            ) : (
              <button
                type="submit"
                disabled={!input.trim()}
                className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-xl bg-[#E85D04] px-4 text-xs font-semibold text-white shadow-xs shadow-[#E85D04]/25 transition hover:bg-[#C94A02] disabled:cursor-not-allowed disabled:opacity-45"
                aria-label="Send message"
              >
                <Send className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Send</span>
              </button>
            )}
          </form>
        </div>
      </main>

      {/* Desktop Right Cart Rail */}
      {rightOpen && (
        <aside className="hidden h-full w-84 shrink-0 border-l border-[#E5DDD0] bg-[#FFFDF9] xl:block overflow-y-auto">
          <LiveCartPanel
            onPreviewRequested={() => void handleManualPreviewFromCart()}
            onCartMutated={() => {
              setActivePreview(null);
              setHighValueStagePending(false);
            }}
          />
        </aside>
      )}

      {/* Mobile / Tablet Slide-Up Cart Drawer */}
      {mobileCartOpen && (
        <div className="fixed inset-0 z-50 flex flex-col justify-end xl:hidden">
          <div
            className="flex-1 bg-[#1C1917]/35 backdrop-blur-xs"
            onClick={() => setMobileCartOpen(false)}
          />
          <div className="max-h-[82vh] overflow-y-auto rounded-t-3xl border-t border-[#E5DDD0] bg-[#FFFDF9] shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#E5DDD0] px-4 py-2.5">
              <span className="text-xs font-semibold uppercase tracking-wider text-[#57534E]">
                Live Cart & Budget
              </span>
              <button
                type="button"
                onClick={() => setMobileCartOpen(false)}
                className="rounded-lg p-1.5 text-[#57534E]"
                aria-label="Close cart drawer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <LiveCartPanel
              onPreviewRequested={() => void handleManualPreviewFromCart()}
              onCartMutated={() => {
                setActivePreview(null);
                setHighValueStagePending(false);
              }}
            />
          </div>
        </div>
      )}
    </div>
  );
}
