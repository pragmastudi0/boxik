import { useQueryClient } from "@tanstack/react-query";
import type { Session } from "@supabase/supabase-js";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AuthContext, type UserProfileRow } from "@/features/auth/auth-context";
import { resetWorkspaceCache } from "@/shared/lib/query-client";
import { getSupabaseClient } from "@/shared/lib/supabase";

async function fetchProfile(userId: string): Promise<UserProfileRow | null> {
  const supabase = getSupabaseClient();
  if (!supabase) return null;

  const { data, error } = await supabase
    .from("user_profiles")
    .select(
      "id, email, full_name, phone_e164, avatar_path, locale, created_at, updated_at",
    )
    .eq("id", userId)
    .maybeSingle();

  if (error) {
    return null;
  }
  return data;
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const queryClient = useQueryClient();
  const supabase = getSupabaseClient();
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<UserProfileRow | null>(null);
  const [loading, setLoading] = useState<boolean>(Boolean(supabase));
  const [lastEvent, setLastEvent] = useState<string | null>(null);
  const prevUserIdRef = useRef<string | null>(null);

  const refreshProfile = useCallback(async () => {
    const uid = session?.user.id;
    if (!uid) {
      setProfile(null);
      return;
    }
    const nextProfile = await fetchProfile(uid);
    setProfile(nextProfile);
  }, [session?.user.id]);

  useEffect(() => {
    if (!supabase) {
      return;
    }

    const controller = new AbortController();
    const isActive = (): boolean => !controller.signal.aborted;

    void supabase.auth.getSession().then(async ({ data }) => {
      if (!isActive()) return;
      const initialSession = data.session;
      const uid = initialSession?.user.id ?? null;
      prevUserIdRef.current = uid;
      setSession(initialSession);
      if (uid) {
        const p = await fetchProfile(uid);
        if (isActive()) setProfile(p);
      } else {
        setProfile(null);
      }
      if (isActive()) setLoading(false);
    });

    const { data: sub } = supabase.auth.onAuthStateChange(
      (event, nextSession) => {
        setLastEvent(event);
        const nextUid = nextSession?.user.id ?? null;
        if (event === "SIGNED_OUT" || prevUserIdRef.current !== nextUid) {
          prevUserIdRef.current = nextUid;
          void resetWorkspaceCache(queryClient);
        }
        setSession(nextSession);
        if (nextUid) {
          void fetchProfile(nextUid).then((p) => {
            if (isActive()) setProfile(p);
          });
        } else {
          setProfile(null);
        }
        setLoading(false);
      },
    );

    return () => {
      controller.abort();
      sub.subscription.unsubscribe();
    };
  }, [queryClient, supabase]);

  const signIn = useCallback(
    async (email: string, password: string) => {
      if (!supabase) {
        throw new Error("Supabase local no está configurado.");
      }
      const { error } = await supabase.auth.signInWithPassword({
        email: email.trim().toLowerCase(),
        password,
      });
      if (error) {
        throw new Error(
          error.message.includes("Email not confirmed")
            ? "Confirmá tu correo electrónico antes de iniciar sesión."
            : "Credenciales inválidas. Verificá tu correo y contraseña.",
        );
      }
    },
    [supabase],
  );

  const signOut = useCallback(
    async (scope: "local" | "global" = "local") => {
      await resetWorkspaceCache(queryClient);
      setProfile(null);
      setSession(null);
      prevUserIdRef.current = null;
      if (supabase) {
        await supabase.auth.signOut({ scope });
      }
    },
    [queryClient, supabase],
  );

  const requestPasswordReset = useCallback(
    async (email: string) => {
      if (!supabase) {
        throw new Error("Supabase local no está configurado.");
      }
      const redirectTo = `${window.location.origin}/restablecer-clave`;
      const { error } = await supabase.auth.resetPasswordForEmail(
        email.trim().toLowerCase(),
        { redirectTo },
      );
      if (error) {
        throw new Error(
          "No pudimos enviar el correo de recuperación. Intentá en unos instantes.",
        );
      }
    },
    [supabase],
  );

  const updatePassword = useCallback(
    async (newPassword: string) => {
      if (!supabase) {
        throw new Error("Supabase local no está configurado.");
      }
      const { error } = await supabase.auth.updateUser({
        password: newPassword,
      });
      if (error) {
        throw new Error(
          error.message || "No pudimos actualizar tu contraseña.",
        );
      }
    },
    [supabase],
  );

  const value = useMemo(
    () => ({
      session,
      user: session?.user ?? null,
      profile,
      loading,
      configured: Boolean(supabase),
      lastEvent,
      refreshProfile,
      signIn,
      signOut,
      requestPasswordReset,
      updatePassword,
    }),
    [
      session,
      profile,
      loading,
      supabase,
      lastEvent,
      refreshProfile,
      signIn,
      signOut,
      requestPasswordReset,
      updatePassword,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
