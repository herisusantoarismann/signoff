import { expect, test, type Page } from "@playwright/test";

/** Clicks a spot on the visible design image (fractions of its size). */
async function tapDesign(page: Page, fx: number, fy: number) {
  const img = page.getByTestId("canvas-surface").locator("img").first();
  await expect(img).toBeVisible();
  const box = await img.boundingBox();
  if (!box) throw new Error("design image has no box");
  await page.mouse.click(box.x + box.width * fx, box.y + box.height * fy);
}

test("client: pin → draft → send → approve → ACC seal", async ({ page, isMobile }) => {
  await page.goto("/demo");
  // The canvas never sticks on the loading placeholder (regression).
  await expect(page.getByText("Memuat gambar desain...")).toHaveCount(0);

  await tapDesign(page, 0.7, 0.35);
  const comment = page.getByPlaceholder("Tulis revisi spesifik di titik ini...");
  await expect(comment).toBeVisible();
  await comment.fill("Gambar kopi terlalu kecil");

  // On phones the Save button must not be covered by the canvas toolbar (regression).
  const save = page.getByRole("button", { name: "Simpan", exact: true });
  await expect(save).toBeInViewport();
  await save.click();

  const send = isMobile
    ? page.getByRole("button", { name: /^Kirim \(\d+\)$/ })
    : page.getByRole("button", { name: /Kirim Semua Feedback/ });
  await send.click();
  await expect(page.getByText(/feedback berhasil dikirim/)).toBeVisible();

  // Approve lives in the header on desktop and in the bottom bar on phones.
  await page.getByRole("button", { name: "Approve v2" }).filter({ visible: true }).first().click();
  const dialog = page.getByRole("dialog", { name: /Approve versi/ });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText(/pin Open/)).toBeVisible();

  // Hyphen instead of the em dash in "Budi — KopiKita" is accepted (regression).
  await dialog.getByLabel(/Ketik nama kamu/).fill("budi - kopikita");
  await dialog.getByRole("checkbox").check();
  await dialog.getByRole("button", { name: "Approve v2" }).click();

  const seal = page.getByRole("region", { name: "Bukti ACC v2" });
  await expect(seal).toBeVisible();
  await expect(seal).toContainText("Budi — KopiKita");
  await expect(seal.getByRole("button", { name: /Salin bukti ACC ke WA/ })).toBeVisible();
});

test("dialogs keep keyboard focus inside and close with Escape", async ({ page, isMobile }) => {
  test.skip(isMobile, "keyboard focus check is desktop-only");
  await page.goto("/demo");
  await page.getByRole("button", { name: "Copy WA" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  for (let i = 0; i < 12; i++) {
    await page.keyboard.press("Tab");
    const inside = await dialog.evaluate((el) => el.contains(document.activeElement));
    expect(inside).toBe(true);
  }
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  // Focus returns to the button that opened the dialog.
  await expect(page.getByRole("button", { name: "Copy WA" })).toBeFocused();
});

test("designer view in the demo can share, rename frames and record an approval", async ({
  page,
  isMobile,
}) => {
  await page.goto("/demo");
  await page.getByRole("button", { name: "Sebagai Desainer" }).click();

  if (isMobile) {
    await page.getByRole("button", { name: "Aksi lainnya" }).click();
    await page.getByRole("menuitem", { name: "Bagikan" }).click();
  } else {
    await page.getByRole("button", { name: "Bagikan" }).click();
  }
  const share = page.getByRole("dialog");
  await expect(share).toBeVisible();
  // The demo shares /demo, not a /r/<token> review link.
  await expect(share.getByRole("link", { name: /Bagikan via WhatsApp/ })).toHaveAttribute(
    "href",
    /%2Fdemo/
  );
  await page.keyboard.press("Escape");
  await expect(share).toHaveCount(0);

  // Inline rename (no browser prompt) on the active frame.
  await page.getByRole("button", { name: "Ubah nama" }).first().click();
  const nameInput = page.getByRole("textbox", { name: "Nama frame" });
  await nameInput.fill("01. Hero baru");
  await page.getByRole("button", { name: "Simpan", exact: true }).click();
  await expect(page.getByText("01. Hero baru").first()).toBeVisible();

  if (isMobile) {
    await page.getByRole("button", { name: "Aksi lainnya" }).click();
    await page.getByRole("menuitem", { name: "Catat ACC" }).click();
  } else {
    await page.getByRole("button", { name: "Catat ACC" }).click();
  }
  const record = page.getByRole("dialog");
  await expect(record).toBeVisible();
  await record
    .getByRole("button", { name: /Catat ACC|Simpan/ })
    .last()
    .click();
  await expect(page.getByRole("region", { name: "Bukti ACC v2" })).toContainText(
    "Dicatat oleh desainer"
  );
});
