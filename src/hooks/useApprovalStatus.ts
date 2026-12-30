import { useState, useEffect } from "react";
import {
  clearUserProfileMetaCache,
  fetchUserProfileMeta,
  getCachedUserProfileMeta,
} from "@/lib/userProfileCache";

export function clearApprovalCache(userId?: string) {
  clearUserProfileMetaCache(userId);
}

export function useApprovalStatus(userId: string | undefined) {
  const cached = getCachedUserProfileMeta(userId);
  const hasValidCache = Boolean(cached);

  const [isApproved, setIsApproved] = useState<boolean | null>(() => (hasValidCache ? cached!.isApproved : null));
  const [loading, setLoading] = useState<boolean>(() => (userId ? !hasValidCache : false));
  const [loadedUserId, setLoadedUserId] = useState<string | undefined>(() => (hasValidCache ? userId : undefined));

  useEffect(() => {
    if (!userId) {
      setIsApproved(null);
      setLoadedUserId(undefined);
      setLoading(false);
      return;
    }

    const hit = getCachedUserProfileMeta(userId);
    if (hit) {
      setIsApproved(hit.isApproved);
      setLoadedUserId(userId);
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);

    const checkApproval = async () => {
      try {
        const meta = await fetchUserProfileMeta(userId);
        if (cancelled) return;
        setIsApproved(meta.isApproved);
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
