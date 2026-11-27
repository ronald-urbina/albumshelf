import { createAsyncStoragePersister } from "@tanstack/query-async-storage-persister";
import type { Query } from "@tanstack/react-query";
import { del, get, set } from "idb-keyval";

// How long a persisted cache is trusted on reload. Queries that should
// survive must also keep at least this gcTime, or they're dropped from
// memory (and so from the next persist) while unobserved.
export const PERSISTED_QUERY_MAX_AGE = 7 * 24 * 60 * 60 * 1000;

// Only the coverflow's list is worth restoring on reload: it's what the
// first screen needs, and everything else loads behind it.
const PERSISTED_QUERY_KEYS = new Set(["savedAlbums"]);

export function shouldPersistQuery(query: Query): boolean {
  return (
    query.state.status === "success" &&
    PERSISTED_QUERY_KEYS.has(String(query.queryKey[0]))
  );
}

// IndexedDB (via idb-keyval) rather than localStorage: hundreds of albums'
// worth of JSON can outgrow localStorage's quota, and it isn't read
// synchronously on the main thread. Only touched from the browser —
// PersistQueryClientProvider restores in an effect, never during SSG.
export const queryPersister = createAsyncStoragePersister({
  key: "albumwall:query-cache",
  storage: {
    getItem: async (key) => (await get<string>(key)) ?? null,
    setItem: (key, value) => set(key, value),
    removeItem: (key) => del(key),
  },
});
