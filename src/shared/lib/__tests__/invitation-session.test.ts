import { describe, expect, it } from "vitest";
import { readInvitationTokens } from "@/shared/lib/invitation-session";

const HASH = "#access_token=aaa&refresh_token=bbb&type=invite";

describe("readInvitationTokens", () => {
  it("lee la sesión del enlace de invitación", () => {
    expect(readInvitationTokens("/invitacion/token", HASH)).toEqual({
      access_token: "aaa",
      refresh_token: "bbb",
    });
  });

  it("ignora los tokens fuera de /invitacion/", () => {
    expect(readInvitationTokens("/login", HASH)).toBeNull();
    expect(readInvitationTokens("/restablecer-clave", HASH)).toBeNull();
  });

  it("ignora enlaces vencidos o incompletos", () => {
    expect(
      readInvitationTokens("/invitacion/t", "#error_code=otp_expired"),
    ).toBeNull();
    expect(readInvitationTokens("/invitacion/t", "#access_token=a")).toBeNull();
    expect(readInvitationTokens("/invitacion/t", "")).toBeNull();
  });
});
