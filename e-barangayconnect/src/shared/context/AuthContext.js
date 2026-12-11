import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { apiRequest, clearAdminToken, getAdminToken, setAdminToken } from '../../admin/api/client';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [session, setSession] = useState(null);
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState('');
  const [retryKey, setRetryKey] = useState(0);

  useEffect(() => {
    let active = true;
    const onUnauthorized = () => {
      clearAdminToken();
      setSession(null);
    };
    window.addEventListener('ebc:admin-unauthorized', onUnauthorized);

    const token = getAdminToken();
    if (!token) {
      setSession(null);
      setAuthError('');
      setLoading(false);
      return () => window.removeEventListener('ebc:admin-unauthorized', onUnauthorized);
    }

    setLoading(true);
    apiRequest('/api/auth/me')
      .then(({ user }) => {
        if (user?.role !== 'admin') {
          clearAdminToken();
          setSession(null);
          setAuthError('');
          return;
        }
        if (active) {
          setSession(user);
          setAuthError('');
        }
      })
      .catch((error) => {
        clearAdminToken();
        if (!active) return;
        setSession(null);
        setAuthError(error.status ? '' : error.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
      window.removeEventListener('ebc:admin-unauthorized', onUnauthorized);
    };
  }, [retryKey]);

  const login = useCallback(async (email, password) => {
    const result = await apiRequest('/api/auth/login', {
      method: 'POST',
      skipAuth: true,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
    });
    if (result.user?.role !== 'admin' || !result.token) {
      clearAdminToken();
      throw new Error('This account does not have administrator access.');
    }
    setAdminToken(result.token);
    try {
      const { user } = await apiRequest('/api/auth/me');
      if (user?.role !== 'admin') throw new Error('This account does not have administrator access.');
      setSession(user);
      setAuthError('');
      return user;
    } catch (error) {
      clearAdminToken();
      setSession(null);
      throw error;
    }
  }, []);

  const logout = useCallback(() => {
    clearAdminToken();
    setSession(null);
    setAuthError('');
  }, []);

  const retryAuth = useCallback(() => {
    setRetryKey((value) => value + 1);
  }, []);

  const value = useMemo(() => ({
    session,
    loading,
    authError,
    login,
    logout,
    retryAuth,
  }), [session, loading, authError, login, logout, retryAuth]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used within AuthProvider.');
  return context;
}
