import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";

export type ProductionLocation = Database["public"]["Enums"]["production_location"] | null;

export interface UserProfileMeta {
  id: string | null;
  isApproved: boolean;
  productionLocation: ProductionLocation;
}

const TTL_MS = 5 * 60 * 1000;
const cache = new Map<string, { value: UserProfileMeta; ts: number }>();
const inFlight = new Map<string, Promise<UserProfileMeta>>();

export function clearUserProfileMetaCache(userId?: string) {
  if (userId) {
    cache.delete(userId);
    inFlight.delete(userId);
  } else {
    cache.clear();
    inFlight.clear();
  }
}

export function getCachedUserProfileMeta(userId: string | undefined): UserProfileMeta | null {
  if (!userId || import.meta.env.MODE === "test") return null;
  const hit = cache.get(userId);
  if (!hit) return null;
  if (Date.now() - hit.ts > TTL_MS) {
    cache.delete(userId);
    return null;
  }
  return hit.value;
}

/**
 * Shared single query for `profiles(id, is_approved, production_location)` with in-flight deduplication.
 * Prevents ProtectedRoute (useApprovalStatus + useUserPermissions) and DailyOverview from fetching
 * the same user's profile row 2–3 times on startup.
 */
export async function fetchUserProfileMeta(userId: string): Promise<UserProfileMeta> {
  const cached = getCachedUserProfileMeta(userId);
  if (cached) return cached;

  const existing = inFlight.get(userId);
  if (existing) return existing;

  const promise = (async (): Promise<UserProfileMeta> => {
    const { data, error } = await supabase
      .from("profiles")
      .select("id, is_approved, production_location")
      .eq("user_id", userId)
      .maybeSingle();

    if (error) throw error;

    const meta: UserProfileMeta = {
      id: (data as { id?: string } | null)?.id ?? null,
      isApproved: Boolean((data as { is_approved?: boolean } | null)?.is_approved ?? false),
      productionLocation:
        ((data as { production_location?: ProductionLocation } | null)?.production_location ?? null),
    };

    if (import.meta.env.MODE !== "test") {
      cache.set(userId, { value: meta, ts: Date.now() });
    }
    return meta;
  })().finally(() => {
    inFlight.delete(userId);
  });

  inFlight.set(userId, promise);
  return promise;
}
