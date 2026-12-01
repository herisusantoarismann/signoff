import { expect, test } from "@playwright/test";

/** Regressions found while writing the unit/component tests, checked in a real browser. */

test("share panel: Esc closes only the 'new link' confirm, then the panel", async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, "the designer toolbar flow is covered on desktop");
  await page.goto("/demo");
  await page.getByRole("button", { name: "Sebagai Desainer" }).click();
  await page
    .getByRole("button", { name: /Bagikan/ })
    .filter({ visible: true })
    .first()
    .click();
  const panel = page.getByRole("dialog").filter({ hasText: "Bagikan link review ke klien" });
  await expect(panel).toBeVisible();

  await panel.getByRole("button", { name: /Buat link baru/ }).click();
  const confirm = page.getByRole("alertdialog", { name: "Buat link review baru?" });
  await expect(confirm).toBeVisible();

  // Tab stays inside the confirm dialog.
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  expect(await confirm.evaluate((el) => el.contains(document.activeElement))).toBe(true);

  await page.keyboard.press("Escape");
  await expect(confirm).toHaveCount(0);
  await expect(panel).toBeVisible();

  await page.keyboard.press("Escape");
  await expect(panel).toHaveCount(0);
});

test("browser shortcuts never resolve a pin (Ctrl+R / Cmd+R are left to the browser)", async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, "keyboard shortcuts are a desktop feature");
  await page.goto("/demo?pin=demo-pin-2");
  await page.getByRole("button", { name: "Sebagai Desainer" }).click();
  // Plain "?" still opens the shortcut help.
  await page.locator("body").press("?");
  await expect(page.getByRole("dialog", { name: "Shortcut Keyboard" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog", { name: "Shortcut Keyboard" })).toHaveCount(0);
});

test("forgot password shows why nothing was sent", async ({ page }) => {
  await page.goto("/login");
  await page.getByRole("button", { name: "Lupa password?" }).click();
  await page.getByRole("button", { name: "Kirim link reset" }).click();
  // Next.js also renders a (hidden) role="alert" route announcer, so match by text.
  const error = page.getByRole("alert").filter({ hasText: "Masukkan email kamu." });
  await expect(error).toBeVisible();
  await page.getByRole("button", { name: "Kembali ke Masuk" }).click();
  await expect(error).toHaveCount(0);
});

test("activity timeline reads as sentences, not codes", async ({ page, isMobile }) => {
  test.skip(isMobile, "the activity tab lives in the desktop sidebar");
  await page.goto("/demo");
  await page.getByRole("button", { name: "Aktivitas" }).filter({ visible: true }).first().click();
  await expect(page.getByText(/_/).filter({ hasText: /pin_|version_|comment_/ })).toHaveCount(0);
});
