import {
  enrichEntryDetailFromDb,
  enrichEntryDetailRelations,
  getCachedEntryDetail,
  hasDirectRelationSources,
  instantEntryDetailModel,
  loadEntryDetailCore,
} from '../entry-detail/load-entry-detail.ts';
import type { EntryPickReading } from '../entry-detail/load-entry-detail.ts';
import type { EntryDetailModel } from '../entry-detail/types.ts';

export type QueryWorkspaceDetailStage =
  | { kind: 'core'; model: EntryDetailModel }
  | { kind: 'relations-start' };

export type QueryWorkspaceDetailLoadOptions = {
  signal?: AbortSignal;
  onStage?: (stage: QueryWorkspaceDetailStage) => void;
};

/**
 * Detail lookup seam used by the query workspace.
 * The caller supplies an optional zero-latency seed; the adapter owns cache,
 * database and relation-pool orchestration behind one cancellable load.
 */
export interface QueryWorkspaceDetailAdapter {
  instantFromPick(literal: string, readings?: EntryPickReading[]): EntryDetailModel | null;
  load(
    literal: string,
    seed?: EntryDetailModel | null,
    options?: QueryWorkspaceDetailLoadOptions,
  ): Promise<EntryDetailModel | null>;
}

function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
}

export function createProductionQueryWorkspaceDetailAdapter(): QueryWorkspaceDetailAdapter {
  return {
    instantFromPick(literal, readings) {
      const cached = getCachedEntryDetail(literal);
      if (cached) return cached;
      return readings?.length ? instantEntryDetailModel(literal, readings) : null;
    },

    async load(literal, seed, options = {}) {
      const { signal, onStage } = options;
      throwIfAborted(signal);

      const fromDb = seed ? await enrichEntryDetailFromDb(seed) : await loadEntryDetailCore(literal);
      throwIfAborted(signal);
      if (!fromDb) return null;
      onStage?.({ kind: 'core', model: fromDb });

      const hasRelations = await hasDirectRelationSources(fromDb.literal);
      throwIfAborted(signal);
      if (!hasRelations) return fromDb;

      onStage?.({ kind: 'relations-start' });
      const full = await enrichEntryDetailRelations(fromDb);
      throwIfAborted(signal);
      return full;
    },
  };
}

/** Small deterministic adapter for seam self-checks. */
export function createMemoryQueryWorkspaceDetailAdapter(options: {
  instant?: (literal: string, readings?: EntryPickReading[]) => EntryDetailModel | null;
  core?: (literal: string) => Promise<EntryDetailModel | null>;
  hasRelations?: (literal: string) => Promise<boolean>;
  enrichDb?: (model: EntryDetailModel) => Promise<EntryDetailModel>;
  enrichRelations?: (model: EntryDetailModel) => Promise<EntryDetailModel>;
} = {}): QueryWorkspaceDetailAdapter {
  return {
    instantFromPick: options.instant ?? (() => null),
    async load(literal, seed, loadOptions = {}) {
      const { signal, onStage } = loadOptions;
      throwIfAborted(signal);
      const fromDb = seed ? await options.enrichDb?.(seed) ?? seed : await options.core?.(literal);
      throwIfAborted(signal);
      if (!fromDb) return null;
      onStage?.({ kind: 'core', model: fromDb });
      const hasRelations = await options.hasRelations?.(fromDb.literal) ?? false;
      throwIfAborted(signal);
      if (!hasRelations) return fromDb;
      onStage?.({ kind: 'relations-start' });
      const full = await options.enrichRelations?.(fromDb) ?? fromDb;
      throwIfAborted(signal);
      return full;
    },
  };
}
