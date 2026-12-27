import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { api, setStoredToken, getStoredToken } from './api';

export interface UserInfo {
  id: string;
  phone: string;
  email: string | null;
  fullName: string;
  roleCode: string;
  preferredLang: 'bn' | 'en';
  isPhoneVerified: boolean;
}

interface AuthCtx {
  user: UserInfo | null;
  entity: any;
  loading: boolean;
  cartCount: number;
  unreadNotifications: number;
  refreshMe: () => Promise<void>;
  refreshCart: () => Promise<void>;
  login: (token: string, user: UserInfo) => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthCtx | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserInfo | null>(null);
  const [entity, setEntity] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [cartCount, setCartCount] = useState(0);
  const [unreadNotifications, setUnreadNotifications] = useState(0);

  const refreshCart = useCallback(async () => {
    if (!getStoredToken()) { setCartCount(0); return; }
    try {
      const items = await api<any[]>('/api/v1/cart');
      setCartCount(items.reduce((s, it) => s + Number(it.quantity), 0));
    } catch { setCartCount(0); }
  }, []);

  const refreshMe = useCallback(async () => {
    if (!getStoredToken()) {
      setUser(null);
      setEntity(null);
      setLoading(false);
      return;
    }
    try {
      const data = await api<any>('/api/v1/auth/me');
      setUser(data.user);
      setEntity(data.entity);
      setUnreadNotifications(data.unreadNotifications || 0);
      await refreshCart();
    } catch {
      setStoredToken(null);
      setUser(null);
      setEntity(null);
    } finally {
      setLoading(false);
    }
  }, [refreshCart]);

  useEffect(() => { refreshMe(); }, [refreshMe]);

  const login = async (token: string, nextUser: UserInfo) => {
    setStoredToken(token);
    setUser(nextUser);
    await refreshMe();
  };

  const logout = async () => {
    try { await api('/api/v1/auth/logout', { method: 'POST' }); } catch {}
    setStoredToken(null);
    setUser(null);
    setEntity(null);
    setCartCount(0);
  };

  return (
    <AuthContext.Provider value={{ user, entity, loading, cartCount, unreadNotifications, refreshMe, refreshCart, login, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be inside AuthProvider');
  return ctx;
}
