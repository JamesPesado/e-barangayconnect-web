import { useCallback, useEffect, useRef, useState } from 'react';
import { apiRequest } from './client';

function useAdminQuery(url, { polling = true, interval = 20000, enabled = true } = {}) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(Boolean(enabled && url));
  const [error, setError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  const dataRef = useRef(null);

  useEffect(() => {
    let active = true;
    let inFlight = false;
    let controller;

    if (!enabled || !url) {
      dataRef.current = null;
      setData(null);
      setLoading(false);
      setError('');
      return undefined;
    }

    dataRef.current = null;
    setData(null);
    setLoading(true);
    setError('');

    const load = async (initial = false) => {
      if (inFlight) return;
      inFlight = true;
      controller = new AbortController();
      if (initial && dataRef.current === null) setLoading(true);
      try {
        const result = await apiRequest(url, { signal: controller.signal });
        if (!active) return;
        dataRef.current = result;
        setData(result);
        setError('');
      } catch (requestError) {
        if (!active || requestError.name === 'AbortError') return;
        setError(requestError.message || 'Unable to load data.');
      } finally {
        inFlight = false;
        if (active) setLoading(false);
      }
    };

    load(true);
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') load();
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    const timer = polling ? window.setInterval(() => {
      if (document.visibilityState === 'visible') load();
    }, interval) : null;

    return () => {
      active = false;
      if (controller) controller.abort();
      if (timer) window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [url, enabled, polling, interval, reloadKey]);

  const refresh = useCallback(() => setReloadKey((value) => value + 1), []);
  return { data, loading, error, refresh };
}

export default useAdminQuery;
