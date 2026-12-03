"use client";

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { Toast } from "@/components/ui/Toast";

type FeedContextValue = {
  isComposerOpen: boolean;
  openComposer: () => void;
  closeComposer: () => void;
  toast: string | null;
  notify: (message: string) => void;
};

const FeedContext = createContext<FeedContextValue | null>(null);

export function FeedProvider({ children }: { children: ReactNode }) {
  const [isComposerOpen, setComposerOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const openComposer = useCallback(() => setComposerOpen(true), []);
  const closeComposer = useCallback(() => setComposerOpen(false), []);
  const notify = useCallback((message: string) => setToast(message), []);
  const dismissToast = useCallback(() => setToast(null), []);

  const value = useMemo(
    () => ({
      isComposerOpen,
      openComposer,
      closeComposer,
      toast,
      notify,
    }),
    [isComposerOpen, openComposer, closeComposer, toast, notify],
  );

  return (
    <FeedContext.Provider value={value}>
      {children}
      {toast ? <Toast message={toast} onDismiss={dismissToast} /> : null}
    </FeedContext.Provider>
  );
}

export function useFeed(): FeedContextValue {
  const context = useContext(FeedContext);
  if (!context) {
    throw new Error("useFeed debe usarse dentro de FeedProvider");
  }
  return context;
}
