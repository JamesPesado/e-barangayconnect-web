import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { apiRequest } from '../api';

const TOKEN_KEY = 'ebc-resident-token';
const ResidentAuthContext = createContext(null);

function readToken() {
  return window.localStorage.getItem(TOKEN_KEY) || '';
}

export function ResidentAuthProvider({ children }) {
  const [resident, setResident] = useState(null);
  const [loading, setLoading] = useState(Boolean(readToken()));
  const [authError, setAuthError] = useState('');
  const [refreshKey, setRefreshKey] = useState(0);

  const refresh = useCallback(async () => {
    if (!readToken()) {
      setResident(null);
      setLoading(false);
      setAuthError('');
      return null;
    }
    setLoading(true);
    try {
      const { user } = await apiRequest('/api/auth/me');
      if (user?.role !== 'resident') throw new Error('Resident account required.');
      setResident(user);
      setAuthError('');
      return user;
    } catch (error) {
      if (error.status === 401) {
        window.localStorage.removeItem(TOKEN_KEY);
        setResident(null);
        setAuthError('');
      } else {
        setAuthError(error.message);
      }
      return null;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    const refreshSession = async () => {
      if (!readToken()) {
        if (active) {
          setResident(null);
          setLoading(false);
          setAuthError('');
        }
        return;
      }
      if (active) setLoading(true);
      try {
        const { user } = await apiRequest('/api/auth/me');
        if (!active) return;
        if (user?.role !== 'resident') throw new Error('Resident account required.');
        setResident(user);
        setAuthError('');
      } catch (error) {
        if (!active) return;
        if (error.status === 401) {
          window.localStorage.removeItem(TOKEN_KEY);
          setResident(null);
          setAuthError('');
        } else {
          setAuthError(error.message);
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    const onUnauthorized = () => {
      window.localStorage.removeItem(TOKEN_KEY);
      setResident(null);
      setLoading(false);
    };
    const onFocus = () => refreshSession();
    const onVisibility = () => {
      if (document.visibilityState === 'visible') refreshSession();
    };
    window.addEventListener('ebc:resident-unauthorized', onUnauthorized);
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onVisibility);
    refreshSession();
    return () => {
      active = false;
      window.removeEventListener('ebc:resident-unauthorized', onUnauthorized);
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [refreshKey]);

  const login = useCallback(async (email, password) => {
    const result = await apiRequest('/api/auth/login', {
      method: 'POST',
      skipAuth: true,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
    });
    if (result.user?.role !== 'resident' || !result.token) {
      throw new Error('This account does not have resident access.');
    }
    window.localStorage.setItem(TOKEN_KEY, result.token);
    setResident(result.user);
    setAuthError('');
    setRefreshKey((value) => value + 1);
    return result.user;
  }, []);

  const register = useCallback(async (details) => {
    return apiRequest('/api/auth/register', {
      method: 'POST',
      skipAuth: true,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(details),
    });
  }, []);

  const logout = useCallback(() => {
    window.localStorage.removeItem(TOKEN_KEY);
    setResident(null);
    setAuthError('');
    setLoading(false);
  }, []);

  const value = useMemo(() => ({
    resident, loading, authError, login, register, logout, refresh,
  }), [resident, loading, authError, login, register, logout, refresh]);
  return <ResidentAuthContext.Provider value={value}>{children}</ResidentAuthContext.Provider>;
}

export function useResidentAuth() {
  const context = useContext(ResidentAuthContext);
  if (!context) throw new Error('useResidentAuth must be used within ResidentAuthProvider.');
  return context;
}
