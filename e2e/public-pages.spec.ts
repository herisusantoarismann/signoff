import { expect, test } from "@playwright/test";

test("landing tells the story and has no sideways scroll", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Revisi terarah");
  await expect(page.getByRole("heading", { name: /Satu alur dari titik pertama/ })).toBeVisible();
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth
  );
  expect(overflow).toBeLessThanOrEqual(0);
});

test("privacy page is reachable from the landing footer", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: "Kebijakan privasi" }).click();
  await page.waitForURL(/\/privasi$/, { timeout: 60_000 }); // first visit compiles the route in dev
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Kebijakan privasi");
});

test("404 offers only the home page when signed out", async ({ page }) => {
  const res = await page.goto("/halaman-yang-tidak-ada");
  expect(res?.status()).toBe(404);
  await expect(page.getByRole("heading", { name: "Halaman tidak ditemukan" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Beranda" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Buka Dashboard" })).toHaveCount(0);
});

test("an unknown review link shows the inactive-link screen", async ({ page }) => {
  await page.goto("/r/token-yang-tidak-ada");
  await expect(page.getByRole("heading", { name: /Link ini sudah tidak aktif/ })).toBeVisible();
});
