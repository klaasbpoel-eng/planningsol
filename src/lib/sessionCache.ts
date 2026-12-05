import type { User } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";

let cachedUser: User | null | undefined = undefined;

// Keep cachedUser warm across client-side route transitions
if (typeof window !== "undefined" && import.meta.env.MODE !== "test") {
  supabase.auth?.getSession?.().then(({ data }) => {
    cachedUser = data?.session?.user ?? null;
  }).catch(() => {});

  supabase.auth?.onAuthStateChange?.((_event, session) => {
    cachedUser = session?.user ?? null;
  });
}

export function getCachedSessionUser(): User | null | undefined {
  if (import.meta.env.MODE === "test") return undefined;
  return cachedUser;
}

export function setCachedSessionUser(user: User | null) {
  if (import.meta.env.MODE === "test") return;
  cachedUser = user;
}
