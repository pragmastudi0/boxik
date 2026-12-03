export interface InvitationTokens {
  access_token: string;
  refresh_token: string;
}

/**
 * Los enlaces de invitación los emite el servidor, sin code_verifier: Supabase
 * devuelve la sesión en el hash y el cliente PKCE la rechaza. Solo se acepta en
 * /invitacion/, para no abrir el flujo implícito en el resto de la aplicación.
 */
export function readInvitationTokens(
  pathname: string,
  hash: string,
): InvitationTokens | null {
  if (!pathname.startsWith("/invitacion/")) return null;
  const params = new URLSearchParams(hash.replace(/^#/, ""));
  const accessToken = params.get("access_token");
  const refreshToken = params.get("refresh_token");
  if (!accessToken || !refreshToken) return null;
  return { access_token: accessToken, refresh_token: refreshToken };
}

/** Lee los tokens y los quita de la barra de direcciones y del historial. */
export function takeInvitationTokens(): InvitationTokens | null {
  if (typeof window === "undefined") return null;
  const { pathname, search, hash } = window.location;
  const tokens = readInvitationTokens(pathname, hash);
  if (tokens) {
    window.history.replaceState(window.history.state, "", pathname + search);
  }
  return tokens;
}
