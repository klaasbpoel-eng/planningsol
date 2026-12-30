import { supabase } from "@/integrations/supabase/client";

const TTL_MS = 5 * 60 * 1000;
const valueCache = new Map<string, { value: string | null; ts: number }>();

type PendingResolver = {
  resolve: (val: string | null) => void;
  reject: (err: unknown) => void;
};

const pendingByKey = new Map<string, PendingResolver[]>();
let flushScheduled = false;

export function clearAppSettingsBatchCache(key?: string) {
  if (key) valueCache.delete(key);
  else valueCache.clear();
}

export function setCachedAppSettingValue(key: string, value: string | null) {
  if (import.meta.env.MODE === "test") return;
  valueCache.set(key, { value, ts: Date.now() });
}

async function flushPendingKeys() {
  flushScheduled = false;
  const entries = Array.from(pendingByKey.entries());
  pendingByKey.clear();
  if (entries.length === 0) return;

  const keys = entries.map(([k]) => k);
  const now = Date.now();

  try {
    const query = (supabase.from("app_settings") as any).select("key, value");
    let rows: Array<{ key: string; value: string | null }> | null = null;
    let batchErr: unknown = null;

    if (typeof query?.in === "function") {
      const res = await query.in("key", keys);
      if (res?.error) batchErr = res.error;
      else rows = Array.isArray(res?.data) ? res.data : [];
    } else {
      // Fallback for unit-test mocks that only implement .eq().maybeSingle()
      const singleResults = await Promise.all(
        keys.map(async (k) => {
          const res = await supabase.from("app_settings").select("value").eq("key", k).maybeSingle();
          return { key: k, value: res?.data?.value ?? null };
        }),
      );
      rows = singleResults;
    }

    if (batchErr) throw batchErr;

    const map = new Map<string, string | null>();
    for (const r of rows ?? []) {
      map.set(r.key, r.value ?? null);
    }

    for (const [k, resolvers] of entries) {
      const val = map.has(k) ? map.get(k)! : null;
      if (import.meta.env.MODE !== "test") {
        valueCache.set(k, { value: val, ts: now });
      }
      for (const r of resolvers) r.resolve(val);
    }
  } catch (err) {
    for (const [, resolvers] of entries) {
      for (const r of resolvers) r.reject(err);
    }
  }
}

/**
 * Coalesces simultaneous `app_settings` lookups fired in the same tick
 * (custom_roles, custom_role_assignments, italy, min_stock, lead_time, interchangeable)
 * into a single `.in("key", keys)` HTTP request.
 */
export function getBatchedAppSetting(key: string, force = false): Promise<string | null> {
  if (!force && import.meta.env.MODE !== "test") {
    const hit = valueCache.get(key);
    if (hit && Date.now() - hit.ts < TTL_MS) {
      return Promise.resolve(hit.value);
    }
  }

  return new Promise<string | null>((resolve, reject) => {
    const list = pendingByKey.get(key);
    if (list) list.push({ resolve, reject });
    else pendingByKey.set(key, [{ resolve, reject }]);

    if (!flushScheduled) {
      flushScheduled = true;
      queueMicrotask(() => {
        void flushPendingKeys();
      });
    }
  });
}
