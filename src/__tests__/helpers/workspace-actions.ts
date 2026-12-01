import { act, fireEvent, screen } from "@testing-library/react";
import { vi } from "vitest";

const RECT = {
  left: 0,
  top: 0,
  width: 1000,
  height: 500,
  right: 1000,
  bottom: 500,
  x: 0,
  y: 0,
  toJSON: () => ({}),
};

/** Marks the frame image loaded and clicks the canvas so the pin composer opens, then saves. */
export async function placePin(frameTitle: string, body: string) {
  fireEvent.load(screen.getByAltText(frameTitle));
  const surface = screen.getByTestId("canvas-surface");
  vi.spyOn(surface, "getBoundingClientRect").mockReturnValue(RECT as DOMRect);
  fireEvent(surface, new MouseEvent("pointerup", { bubbles: true, clientX: 500, clientY: 250 }));
  fireEvent.change(screen.getByPlaceholderText(/Tulis revisi spesifik/), {
    target: { value: body },
  });
  const save = screen
    .getAllByRole("button", { name: "Simpan" })
    .find((b) => b.closest("form")?.querySelector("textarea"))!;
  await act(async () => fireEvent.click(save));
}

/** Sends a reply on the selected pin. */
export async function reply(text: string) {
  const box = screen.getByPlaceholderText("Balas komentar...");
  fireEvent.change(box, { target: { value: text } });
  await act(async () => fireEvent.submit(box.closest("form")!));
  return box as HTMLInputElement;
}

/** Edits the first own comment shown. */
export async function editFirstComment(text: string) {
  fireEvent.click(screen.getAllByRole("button", { name: "Edit" })[0]);
  const input =
    document.activeElement?.tagName === "INPUT"
      ? (document.activeElement as HTMLInputElement)
      : null;
  const field =
    input ??
    (screen
      .getAllByRole("textbox")
      .find(
        (el) => el.tagName === "INPUT" && !(el as HTMLInputElement).placeholder
      ) as HTMLInputElement);
  fireEvent.change(field, { target: { value: text } });
  const save = screen
    .getAllByRole("button", { name: "Simpan" })
    .find((b) => b.parentElement?.contains(field))!;
  await act(async () => fireEvent.click(save));
}

/** Deletes the first own comment shown (soft delete). */
export async function deleteFirstComment() {
  await act(async () => fireEvent.click(screen.getAllByRole("button", { name: "Hapus" })[0]));
}

/** jsdom never loads images: make `new Image().src = …` fire onerror so dimension reads resolve. */
export function stubImageLoading() {
  Object.defineProperty(HTMLImageElement.prototype, "src", {
    configurable: true,
    set(this: HTMLImageElement, v: string) {
      this.setAttribute("src", v);
      setTimeout(() => this.onerror?.(new Event("error")), 0);
    },
    get(this: HTMLImageElement) {
      return this.getAttribute("src") ?? "";
    },
  });
}
