"use client";

import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { ApiClientError, apiFetch, demoEvalLogin } from "@/lib/api";
import type { AuthSessionState, DietType } from "@/lib/types";

interface AuthContextValue {
  session: AuthSessionState | null;
  loading: boolean;
  refreshAuth: () => Promise<AuthSessionState | null>;
  login: (email: string, password: string) => Promise<AuthSessionState>;
  signup: (payload: {
    email: string;
    password: string;
    name: string;
    city: string;
    addressLine?: string;
    diet: DietType;
    allergens: string[];
    defaultBudgetRupees?: number | null;
  }) => Promise<AuthSessionState>;
  startDemoSession: (payload: {
    diet: DietType;
    allergens: string[];
    city: string;
    budget?: number;
  }) => Promise<AuthSessionState>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<AuthSessionState | null>(null);
  const [loading, setLoading] = useState(true);

  const refreshAuth = useCallback(async (): Promise<AuthSessionState | null> => {
    try {
      const data = await apiFetch<AuthSessionState>("/auth/me");
      setSession(data);
      return data;
    } catch (err) {
      if (err instanceof ApiClientError && err.status === 401) {
        setSession(null);
        return null;
      }
      setSession(null);
      return null;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshAuth();
  }, [refreshAuth]);

  const login = useCallback(async (email: string, password: string) => {
    const data = await apiFetch<AuthSessionState>("/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    });
    const next: AuthSessionState = {
      user: data.user,
      profile: data.profile,
      addresses: data.addresses,
    };
    setSession(next);
    return next;
  }, []);

  const signup = useCallback(
    async (payload: {
      email: string;
      password: string;
      name: string;
      city: string;
      addressLine?: string;
      diet: DietType;
      allergens: string[];
      defaultBudgetRupees?: number | null;
    }) => {
      const data = await apiFetch<AuthSessionState>("/auth/signup", {
        method: "POST",
        body: JSON.stringify(payload),
      });
      const next: AuthSessionState = {
        user: data.user,
        profile: data.profile,
        addresses: data.addresses,
      };
      setSession(next);
      return next;
    },
    [],
  );

  const startDemoSession = useCallback(
    async (payload: { diet: DietType; allergens: string[]; city: string; budget?: number }) => {
      const data = await demoEvalLogin<AuthSessionState>(payload);
      const next: AuthSessionState = {
        user: data.user,
        profile: data.profile,
        addresses: data.addresses,
      };
      setSession(next);
      return next;
    },
    [],
  );

  const logout = useCallback(async () => {
    try {
      await apiFetch("/auth/logout", { method: "POST" });
    } catch {
      // Ignore network error during logout cleanup
    }
    setSession(null);
  }, []);

  return (
    <AuthContext.Provider
      value={{ session, loading, refreshAuth, login, signup, startDemoSession, logout }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
