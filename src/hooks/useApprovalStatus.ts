import { useState, useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";

const approvalCache = new Map<string, { approved: boolean; ts: number }>();
const APPROVAL_TTL_MS = 5 * 60 * 1000;

export function clearApprovalCache(userId?: string) {
  if (userId) {
    approvalCache.delete(userId);
  } else {
    approvalCache.clear();
  }
}

export function useApprovalStatus(userId: string | undefined) {
  const cached = userId && import.meta.env.MODE !== "test" ? approvalCache.get(userId) : undefined;
  const hasValidCache = Boolean(cached && Date.now() - cached.ts < APPROVAL_TTL_MS);

  const [isApproved, setIsApproved] = useState<boolean | null>(() => (hasValidCache ? cached!.approved : null));
  const [loading, setLoading] = useState<boolean>(() => (userId ? !hasValidCache : false));
  const [loadedUserId, setLoadedUserId] = useState<string | undefined>(() => (hasValidCache ? userId : undefined));

  useEffect(() => {
    if (!userId) {
      setIsApproved(null);
      setLoadedUserId(undefined);
      setLoading(false);
      return;
    }

    if (import.meta.env.MODE !== "test") {
      const hit = approvalCache.get(userId);
      if (hit && Date.now() - hit.ts < APPROVAL_TTL_MS) {
        setIsApproved(hit.approved);
        setLoadedUserId(userId);
        setLoading(false);
        return;
      }
    }

    let cancelled = false;
    setLoading(true);

    const checkApproval = async () => {
      try {
        const { data, error } = await supabase
          .from("profiles")
          .select("is_approved")
          .eq("user_id", userId)
          .maybeSingle();

        if (error) throw error;
        if (cancelled) return;
        const approved = data?.is_approved ?? false;
        setIsApproved(approved);
        if (import.meta.env.MODE !== "test") {
          approvalCache.set(userId, { approved, ts: Date.now() });
        }
      } catch (error) {
        if (cancelled) return;
        console.error("Error checking approval status:", error);
        setIsApproved(false);
      } finally {
        if (!cancelled) {
          setLoadedUserId(userId);
          setLoading(false);
        }
      }
    };

    checkApproval();
    return () => {
      cancelled = true;
    };
  }, [userId]);

  return { isApproved, loading: loading || (!!userId && loadedUserId !== userId) };
}
