"use client";

import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { apiFetch } from "@/lib/api";
import type { CartView } from "@/lib/types";
import { useAuth } from "./AuthContext";

interface CartContextValue {
  cart: CartView | null;
  loading: boolean;
  refreshCart: () => Promise<CartView | null>;
  syncCartFromStream: (cartPayload: Record<string, unknown>) => void;
  addItem: (
    dishId: string,
    quantity?: number,
    replaceIfDifferentRestaurant?: boolean,
  ) => Promise<CartView>;
  updateItemQty: (dishIdOrItemId: string, quantity: number) => Promise<CartView>;
  removeItem: (dishIdOrItemId: string) => Promise<CartView>;
  clearCart: () => Promise<CartView>;
}

const CartContext = createContext<CartContextValue | null>(null);

export function CartProvider({ children }: { children: React.ReactNode }) {
  const { session } = useAuth();
  const [cart, setCart] = useState<CartView | null>(null);
  const [loading, setLoading] = useState(false);

  const refreshCart = useCallback(async (): Promise<CartView | null> => {
    if (!session) {
      setCart(null);
      return null;
    }
    setLoading(true);
    try {
      const data = await apiFetch<{ cart: CartView }>("/cart");
      setCart(data.cart);
      return data.cart;
    } catch {
      return null;
    } finally {
      setLoading(false);
    }
  }, [session]);

  useEffect(() => {
    if (session) {
      void refreshCart();
    } else {
      setCart(null);
    }
  }, [session, refreshCart]);

  const syncCartFromStream = useCallback((cartPayload: Record<string, unknown>) => {
    setCart(cartPayload as unknown as CartView);
  }, []);

  const addItem = useCallback(
    async (dishId: string, quantity = 1, replaceIfDifferentRestaurant = false) => {
      const data = await apiFetch<{ cart: CartView }>("/cart/items", {
        method: "POST",
        body: JSON.stringify({
          dish_id: dishId,
          quantity,
          replace_cart_if_different_restaurant: replaceIfDifferentRestaurant,
        }),
      });
      setCart(data.cart);
      return data.cart;
    },
    [],
  );

  const updateItemQty = useCallback(async (dishIdOrItemId: string, quantity: number) => {
    const data = await apiFetch<{ cart: CartView }>(
      `/cart/items/${encodeURIComponent(dishIdOrItemId)}`,
      {
        method: "PATCH",
        body: JSON.stringify({ quantity }),
      },
    );
    setCart(data.cart);
    return data.cart;
  }, []);

  const removeItem = useCallback(async (dishIdOrItemId: string) => {
    const data = await apiFetch<{ cart: CartView }>(
      `/cart/items/${encodeURIComponent(dishIdOrItemId)}`,
      {
        method: "DELETE",
      },
    );
    setCart(data.cart);
    return data.cart;
  }, []);

  const clearCart = useCallback(async () => {
    const data = await apiFetch<{ cart: CartView }>("/cart", {
      method: "DELETE",
    });
    setCart(data.cart);
    return data.cart;
  }, []);

  return (
    <CartContext.Provider
      value={{
        cart,
        loading,
        refreshCart,
        syncCartFromStream,
        addItem,
        updateItemQty,
        removeItem,
        clearCart,
      }}
    >
      {children}
    </CartContext.Provider>
  );
}

export function useCart(): CartContextValue {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error("useCart must be used inside CartProvider");
  return ctx;
}
