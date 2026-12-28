import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { apiFetch } from '../lib/api';
import { clearAllGuidedDrafts } from '../lib/draftStorage';
import type { PublicUser } from '../types/family';

interface AuthContextValue {
  user: PublicUser | null;
  loading: boolean;
  sampleDataActive: boolean;
  hasAdmin: boolean;
  refreshAuth: () => Promise<void>;
  login: (email: string, password: string) => Promise<PublicUser>;
  register: (params: {
    email: string;
    displayName: string;
    password: string;
    inviteOrAccessCode: string;
  }) => Promise<PublicUser>;
  accessWithCode: (displayName: string, accessCode: string) => Promise<PublicUser>;
  setupAdmin: (params: {
    email: string;
    displayName: string;
    password: string;
    familyTitle?: string;
    clearSampleData?: boolean;
  }) => Promise<PublicUser>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<PublicUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [sampleDataActive, setSampleDataActive] = useState(false);
  const [hasAdmin, setHasAdmin] = useState(true);

  const refreshAuth = useCallback(async () => {
    try {
      const data = await apiFetch<{
        user: PublicUser | null;
        sampleDataActive: boolean;
        hasAdmin: boolean;
      }>('/api/auth/me');
      setUser(data.user);
      setSampleDataActive(data.sampleDataActive);
      setHasAdmin(data.hasAdmin);
    } catch {
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshAuth();
  }, [refreshAuth]);

  const login = async (email: string, password: string) => {
    const res = await apiFetch<{ user: PublicUser }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
    clearAllGuidedDrafts();
    setUser(res.user);
    await refreshAuth();
    return res.user;
  };

  const register = async (params: {
    email: string;
    displayName: string;
    password: string;
    inviteOrAccessCode: string;
  }) => {
    const res = await apiFetch<{ user: PublicUser }>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(params),
    });
    clearAllGuidedDrafts();
    setUser(res.user);
    await refreshAuth();
    return res.user;
  };

  const accessWithCode = async (displayName: string, accessCode: string) => {
    const res = await apiFetch<{ user: PublicUser }>('/api/auth/access-code', {
      method: 'POST',
      body: JSON.stringify({ displayName, accessCode }),
    });
    clearAllGuidedDrafts();
    setUser(res.user);
    await refreshAuth();
    return res.user;
  };

  const setupAdmin = async (params: {
    email: string;
    displayName: string;
    password: string;
    familyTitle?: string;
    clearSampleData?: boolean;
  }) => {
    const res = await apiFetch<{ user: PublicUser }>('/api/auth/setup-admin', {
      method: 'POST',
      body: JSON.stringify(params),
    });
    clearAllGuidedDrafts();
    setUser(res.user);
    await refreshAuth();
    return res.user;
  };

  const logout = async () => {
    await apiFetch('/api/auth/logout', { method: 'POST' });
    clearAllGuidedDrafts();
    setUser(null);
    await refreshAuth();
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        sampleDataActive,
        hasAdmin,
        refreshAuth,
        login,
        register,
        accessWithCode,
        setupAdmin,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
