'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import { Info, X } from 'lucide-react';

interface ToastContextValue {
  showComingSoon: (feature: string) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toastInfo, setToastInfo] = useState<{ title: string; message: string } | null>(null);

  const showComingSoon = useCallback((feature: string) => {
    setToastInfo({ title: 'Feature Notice', message: `Coming soon — ${feature}` });
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('logged_out') === '1') {
      setToastInfo({ title: 'Signed Out', message: 'You have been logged out safely.' });
      params.delete('logged_out');
      const nextSearch = params.toString();
      const nextUrl = `${window.location.pathname}${nextSearch ? `?${nextSearch}` : ''}${window.location.hash}`;
      window.history.replaceState({}, '', nextUrl);
    }
  }, []);

  useEffect(() => {
    if (!toastInfo) return;
    const timer = window.setTimeout(() => setToastInfo(null), 4000);
    return () => window.clearTimeout(timer);
  }, [toastInfo]);

  return (
    <ToastContext.Provider value={{ showComingSoon }}>
      {children}
      {toastInfo && (
        <div className="toast" role="status" aria-live="polite">
          <div className="toast__content">
            <Info size={18} className="toast__icon" />
            <div>
              <p className="toast__title">{toastInfo.title}</p>
              <p className="toast__msg">{toastInfo.message}</p>
            </div>
          </div>
          <button
            type="button"
            className="toast__close"
            aria-label="Dismiss message"
            onClick={() => setToastInfo(null)}
          >
            <X size={16} />
          </button>
        </div>
      )}
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    throw new Error('useToast must be used within a ToastProvider');
  }
  return ctx;
}
