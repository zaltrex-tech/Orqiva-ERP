import { expect, Page } from "@playwright/test";

/**
 * The API and every dashboard page require a session, so each spec signs in
 * first. Passwords come from the environment because prisma/seed.ts generates
 * them per install (SEED_ADMIN_PASSWORD overrides):
 *
 *   E2E_ADMIN_PASSWORD=... E2E_CASHIER_PASSWORD=... npm run test:e2e
 */
export const ADMIN_EMAIL = process.env.E2E_ADMIN_EMAIL ?? "admin@orqiva.io";
export const CASHIER_EMAIL = process.env.E2E_CASHIER_EMAIL ?? "cashier@orqiva.io";

export function passwordFor(email: string): string {
  const password =
    email === CASHIER_EMAIL
      ? process.env.E2E_CASHIER_PASSWORD ?? process.env.E2E_ADMIN_PASSWORD
      : process.env.E2E_ADMIN_PASSWORD;

  if (!password) {
    throw new Error(
      "E2E password missing. Set E2E_ADMIN_PASSWORD (and optionally E2E_CASHIER_PASSWORD) to the password printed by `npm run prisma:seed`."
    );
  }
  return password;
}

/** Signs in through the real login API and keeps the session cookie in the page context. */
export async function loginAs(page: Page, email: string = ADMIN_EMAIL): Promise<void> {
  const password = passwordFor(email);
  const response = await page.request.post("/api/v1/auth/login", { data: { email, password } });
  expect(response.ok(), `login failed for ${email} (HTTP ${response.status()})`).toBeTruthy();
}
