// The per-request context (which company the request works for). Kept apart from tenant.mts so http.mts
// can start it for every request without an import cycle.
import { AsyncLocalStorage } from "node:async_hooks";

// `shops`: a person who may see only some shops of the company (Външна фирма) – null for everyone else.
export const als = new AsyncLocalStorage<{ company: number; shops?: string[] | null }>();

/** Every API request runs inside its own context; the company is filled in once the user is known. */
export const runRequest = <T,>(fn: () => Promise<T>) => als.run({ company: 0, shops: null }, fn);
