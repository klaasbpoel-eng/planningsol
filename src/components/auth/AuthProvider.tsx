import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import type { Session, User } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import { clearApprovalCache } from "@/hooks/useApprovalStatus";
import { clearUserPermissionsCache } from "@/hooks/useUserPermissions";
import { clearCustomRoleConfigCache } from "@/lib/customRoleStore";
import { clearAppSettingsBatchCache } from "@/lib/appSettingsBatch";
import { getCachedSessionUser, setCachedSessionUser } from "@/lib/sessionCache";
import { isRecoveryHash } from "@/lib/authRedirect";

export interface AuthContextValue {
  session: Session | null;
  user: User | null;
  loading: boolean;
  isPasswordRecovery: boolean;
  clearPasswordRecovery: () => void;
  signOut: () => Promise<{ error: Error | null }>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function clearClientAuthCaches() {
  setCachedSessionUser(null);
  clearApprovalCache();
  clearUserPermissionsCache();
  clearCustomRoleConfigCache();
  clearAppSettingsBatchCache();
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const navigate = useNavigate();
  const location = useLocation();
  const queryClient = useQueryClient();

  const initialUser = getCachedSessionUser();
  const [session, setSession] = useState<Session | null>(null);
  const [user, setUser] = useState<User | null>(() => initialUser ?? null);
  const [loading, setLoading] = useState<boolean>(() => initialUser === undefined);
  const [isPasswordRecovery, setIsPasswordRecovery] = useState<boolean>(() =>
    typeof window !== "undefined" ? isRecoveryHash(window.location.hash) : false,
  );
  const prevUserIdRef = useRef<string | null>(initialUser?.id ?? null);
  const locationPathRef = useRef(location.pathname);

  useEffect(() => {
    locationPathRef.current = location.pathname;
  }, [location.pathname]);

  useEffect(() => {
    let active = true;

    const applySession = (event: string, nextSession: Session | null) => {
      if (!active) return;
      const nextUser = nextSession?.user ?? null;
      const prevUserId = prevUserIdRef.current;
      const nextUserId = nextUser?.id ?? null;

      if (event === "SIGNED_OUT" || (prevUserId && prevUserId !== nextUserId)) {
        clearClientAuthCaches();
        queryClient.clear();
        if (event === "SIGNED_OUT") {
          setIsPasswordRecovery(false);
        }
      } else {
        setCachedSessionUser(nextUser);
      }

      prevUserIdRef.current = nextUserId;
      setSession(nextSession);
      setUser(nextUser);
      setLoading(false);

      if (event === "PASSWORD_RECOVERY") {
        setIsPasswordRecovery(true);
        if (locationPathRef.current !== "/reset-password") {
          navigate("/reset-password", { replace: true });
        }
      }
    };

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, nextSession) => {
      applySession(event, nextSession);
    });

    supabase.auth
      .getSession()
      .then(({ data: { session: existingSession } }) => {
        if (!active) return;
        applySession("INITIAL_SESSION", existingSession);
        if (
          existingSession &&
          typeof window !== "undefined" &&
          isRecoveryHash(window.location.hash)
        ) {
          setIsPasswordRecovery(true);
          if (locationPathRef.current !== "/reset-password") {
            navigate("/reset-password", { replace: true });
          }
        }
      })
      .catch(() => {
        if (!active) return;
        setLoading(false);
      });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, [navigate, queryClient]);

  const clearPasswordRecovery = useCallback(() => {
    setIsPasswordRecovery(false);
  }, []);

  const signOut = useCallback(async () => {
    const { error } = await supabase.auth.signOut();
    if (!error) {
      clearClientAuthCaches();
      queryClient.clear();
      setIsPasswordRecovery(false);
    }
    return { error: error ? new Error(error.message) : null };
  }, [queryClient]);

  const value = useMemo<AuthContextValue>(
    () => ({
      session,
      user,
      loading,
      isPasswordRecovery,
      clearPasswordRecovery,
      signOut,
    }),
    [session, user, loading, isPasswordRecovery, clearPasswordRecovery, signOut],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return ctx;
}
