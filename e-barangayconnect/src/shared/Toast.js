import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';

const ToastContext = createContext(null);

export function ToastProvider({ children }) {
  const [toast, setToast] = useState(null);
  const timer = useRef(null);
  const notify = useCallback((message, type = 'success') => {
    setToast({ message, type });
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setToast(null), 3600);
  }, []);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const value = useMemo(() => ({ notify, toast }), [notify, toast]);
  return <ToastContext.Provider value={value}>{children}</ToastContext.Provider>;
}

export function useToast() {
  const context = useContext(ToastContext);
  if (!context) throw new Error('useToast must be used within ToastProvider.');
  return context;
}

export function ToastHost() {
  const { notify, toast } = useToast();

  useEffect(() => {
    const onLegacyToast = (event) => {
      const detail = event.detail || {};
      notify(detail.message, detail.type);
    };
    window.addEventListener('ebc:toast', onLegacyToast);
    return () => window.removeEventListener('ebc:toast', onLegacyToast);
  }, [notify]);

  return toast ? (
    <div className={`shared-toast ${toast.type}`} role="status" aria-live="polite">
      {toast.message}
    </div>
  ) : null;
}
