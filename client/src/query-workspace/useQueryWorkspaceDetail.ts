import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { QueryTab } from '@shared/query-tabs';
import type { EntryPickPayload } from '../result-list-logic.ts';
import type { EntryDetailModel } from '../entry-detail/types.ts';
import {
  createProductionQueryWorkspaceDetailAdapter,
  type QueryWorkspaceDetailAdapter,
} from './detail-adapter.ts';

type DetailSnapshot = {
  open: boolean;
  literal: string | null;
  jyutping: string | null;
};

export interface UseQueryWorkspaceDetailOptions {
  activeTab: QueryTab | null;
  isReady: boolean;
  adapter?: QueryWorkspaceDetailAdapter;
}

export function useQueryWorkspaceDetail({
  activeTab,
  isReady,
  adapter: providedAdapter,
}: UseQueryWorkspaceDetailOptions) {
  const adapter = useMemo(
    () => providedAdapter ?? createProductionQueryWorkspaceDetailAdapter(),
    [providedAdapter],
  );
  const [open, setOpen] = useState(false);
  const [model, setModel] = useState<EntryDetailModel | null>(null);
  const [relationsLoading, setRelationsLoading] = useState(false);
  const [literal, setLiteral] = useState<string | null>(null);
  const [preferredJyutping, setPreferredJyutping] = useState<string | null>(null);
  const [pending, setPending] = useState<{ literal: string; seed: EntryDetailModel | null } | null>(null);
  const detailByTabRef = useRef(new Map<number, DetailSnapshot>());

  const close = useCallback(() => {
    setPending(null);
    setOpen(false);
    setLiteral(null);
    setModel(null);
    setRelationsLoading(false);
    setPreferredJyutping(null);
  }, []);

  const saveActive = useCallback(() => {
    if (activeTab?.view !== 'search') return;
    detailByTabRef.current.set(activeTab.id, {
      open,
      literal,
      jyutping: preferredJyutping,
    });
  }, [activeTab, literal, open, preferredJyutping]);

  const forgetTab = useCallback((tabId: number) => {
    detailByTabRef.current.delete(tabId);
  }, []);

  const openLiteral = useCallback(
    (nextLiteral: string, jyutping?: string | null, readings?: EntryPickPayload['readings']) => {
      const text = nextLiteral.trim();
      if (!text) return;
      const cached = adapter.instantFromPick(text, []);
      const instant = cached ?? adapter.instantFromPick(text, readings);
      setPending(cached ? null : { literal: text, seed: instant });
      setOpen(true);
      setLiteral(text);
      setPreferredJyutping(jyutping ?? null);
      setModel(instant);
      setRelationsLoading(false);
    },
    [adapter],
  );

  const openFromPick = useCallback(
    (payload: EntryPickPayload) => openLiteral(payload.literal, payload.jyutping, payload.readings),
    [openLiteral],
  );

  useEffect(() => {
    if (activeTab?.view !== 'search') {
      close();
      return;
    }
    const saved = detailByTabRef.current.get(activeTab.id);
    if (!saved?.open || !saved.literal) {
      close();
      return;
    }
    openLiteral(saved.literal, saved.jyutping);
  }, [activeTab?.id, activeTab?.view, close, openLiteral]);

  useEffect(() => {
    if (!isReady || !pending) return;
    const controller = new AbortController();
    const { signal } = controller;
    const load = async () => {
      try {
        const full = await adapter.load(pending.literal, pending.seed, {
          signal,
          onStage: (stage) => {
            if (signal.aborted) return;
            if (stage.kind === 'core') setModel(stage.model);
            else setRelationsLoading(true);
          },
        });
        if (!signal.aborted && full) setModel(full);
      } catch {
        // Keep the preview if enrichment fails.
      } finally {
        if (!signal.aborted) setRelationsLoading(false);
      }
    };
    // Let the browser paint the picked row before starting local DB work.
    let timer: number | undefined;
    const frame = requestAnimationFrame(() => {
      timer = window.setTimeout(load, 0);
    });
    return () => {
      cancelAnimationFrame(frame);
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [adapter, isReady, pending]);

  return {
    open,
    model,
    relationsLoading,
    literal,
    preferredJyutping,
    close,
    saveActive,
    forgetTab,
    openLiteral,
    openFromPick,
  };
}
