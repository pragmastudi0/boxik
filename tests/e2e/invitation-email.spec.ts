import { expect, test } from "@playwright/test";
import {
  createTestFixtureAdminClient,
  getLocalSupabaseEnv,
  ROLE_OPER_ID,
  LOCAL_PASSWORD,
  signInAs,
  WS_A_ID,
} from "../integration/helpers/supabase";

const APP = "http://127.0.0.1:4173";

async function inviteAndGetLink(email: string): Promise<string> {
  const { client } = await signInAs("owner.a@test.local");
  const res = await client.functions.invoke<{ ok: boolean }>(
    "boxik-invite-user",
    {
      body: {
        action: "workspace_invite",
        workspace_id: WS_A_ID,
        email,
        role_id: ROLE_OPER_ID,
        app_origin: APP,
      },
    },
  );
  expect(res.error).toBeNull();

  const { mailpitUrl } = getLocalSupabaseEnv();
  let html = "";
  await expect
    .poll(async () => {
      const list = (await (
        await fetch(
          `${mailpitUrl}/api/v1/search?query=${encodeURIComponent(`to:${email}`)}`,
        )
      ).json()) as { messages: { ID: string }[] };
      const id = list.messages[0]?.ID;
      if (!id) return "";
      const msg = (await (
        await fetch(`${mailpitUrl}/api/v1/message/${id}`)
      ).json()) as { HTML: string };
      html = msg.HTML;
      return html;
    })
    .toContain("Boxik");

  const href = /href="([^"]*\/verify[^"]*)"/.exec(html)?.[1];
  expect(href).toBeTruthy();
  return (href ?? "").replaceAll("&amp;", "&");
}

test("una persona nueva activa su cuenta desde el correo de invitación", async ({
  page,
}) => {
  const link = await inviteAndGetLink(
    `correo.${String(Date.now())}@test.local`,
  );
  await page.goto(link);

  await page.fill("#activate-pw", "BoxikNuevo#2026");
  await page.fill("#activate-pw-confirm", "BoxikNuevo#2026");
  expect(page.url()).not.toContain("access_token");
  await page
    .getByRole("button", { name: "Activar cuenta y entrar al espacio" })
    .click();
  await expect(page).toHaveURL(/\/w\/del-parque/);
});

test("una persona con cuenta acepta desde el correo de invitación", async ({
  page,
}) => {
  // Usuario propio: sumar a uno del seed rompería las pruebas de aislamiento
  const email = `existente.${String(Date.now())}@test.local`;
  const { error } = await createTestFixtureAdminClient().auth.admin.createUser({
    email,
    password: LOCAL_PASSWORD,
    email_confirm: true,
  });
  expect(error).toBeNull();

  const link = await inviteAndGetLink(email);
  await page.goto(link);
  await page.getByRole("button", { name: /Aceptar invitación como/ }).click();
  await expect(page).toHaveURL(/\/w\/del-parque/);
});
