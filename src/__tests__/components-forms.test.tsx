import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { CreateProjectModal } from "@/components/molecules/CreateProjectModal";
import { VersionUploadModal } from "@/components/molecules/VersionUploadModal";

const esc = () => fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });

describe("CreateProjectModal", () => {
  let fetchMock: ReturnType<typeof vi.fn>;
  const ok = (body: unknown, status = 201) => new Response(JSON.stringify(body), { status });
  beforeEach(() => {
    fetchMock = vi.fn(async () => ok({ project: { id: "new-1" } }));
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => vi.unstubAllGlobals());

  const setup = (open = true) => {
    const onCreated = vi.fn();
    const onClose = vi.fn();
    const utils = render(
      <CreateProjectModal open={open} onCreated={onCreated} onClose={onClose} />
    );
    return { onCreated, onClose, ...utils };
  };
  const title = () => screen.getByPlaceholderText(/Redesign Landing Page/);
  const submit = async () =>
    act(async () => fireEvent.click(screen.getByRole("button", { name: "Buat proyek" })));
  const sent = () => JSON.parse(fetchMock.mock.calls[0][1].body);

  it("renders nothing when closed and focuses the title when open", () => {
    const { container, unmount } = setup(false);
    expect(container).toBeEmptyDOMElement();
    unmount();
    setup();
    expect(title()).toHaveFocus();
  });

  it("blocks an empty title without calling the API", async () => {
    setup();
    fireEvent.change(title(), { target: { value: "   " } });
    await submit();
    expect(screen.getByRole("alert")).toHaveTextContent("Judul proyek wajib diisi.");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("creates with trimmed values, no passcode and no deadline by default", async () => {
    const { onCreated } = setup();
    fireEvent.change(title(), { target: { value: "  KopiKita  " } });
    fireEvent.change(screen.getByPlaceholderText(/Budi/), { target: { value: "  " } });
    await submit();
    expect(sent()).toEqual({
      title: "KopiKita",
      client_name: null,
      passcode: "",
      review_due_at: null,
    });
    expect(onCreated).toHaveBeenCalledWith("new-1");
    expect(title()).toHaveValue("");
  });

  it("passcode: digits only, randomize gives 4 digits, incomplete code is rejected", async () => {
    setup();
    fireEvent.change(title(), { target: { value: "A" } });
    fireEvent.click(screen.getByRole("checkbox"));
    const pass = screen.getByDisplayValue("4821");
    fireEvent.change(pass, { target: { value: "9a8" } });
    expect(pass).toHaveValue("98");
    await submit();
    expect(screen.getByRole("alert")).toHaveTextContent("4 digit");
    expect(fetchMock).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: /Acak/ }));
    expect((pass as HTMLInputElement).value).toMatch(/^\d{4}$/);
    await submit();
    expect(sent().passcode).toMatch(/^\d{4}$/);
  });

  it("sends the deadline as end of that local day", async () => {
    setup();
    fireEvent.change(title(), { target: { value: "A" } });
    const date = document.querySelector('input[type="date"]') as HTMLInputElement;
    fireEvent.change(date, { target: { value: "2026-12-24" } });
    await submit();
    expect(sent().review_due_at).toBe(new Date("2026-12-24T23:59:00").toISOString());
  });

  it("shows the server error and keeps the form", async () => {
    fetchMock.mockResolvedValueOnce(ok({ error: "Tenggat review tidak boleh di masa lalu." }, 400));
    const { onCreated } = setup();
    fireEvent.change(title(), { target: { value: "A" } });
    await submit();
    expect(screen.getByRole("alert")).toHaveTextContent("masa lalu");
    expect(title()).toHaveValue("A");
    expect(onCreated).not.toHaveBeenCalled();

    fetchMock.mockResolvedValueOnce(ok({}, 500));
    await submit();
    expect(screen.getByRole("alert")).toHaveTextContent("Gagal membuat proyek.");
  });

  it("offline: friendly message, data kept, button usable again", async () => {
    fetchMock.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    setup();
    fireEvent.change(title(), { target: { value: "A" } });
    await submit();
    expect(screen.getByRole("alert")).toHaveTextContent("Koneksi gagal");
    expect(screen.getByRole("button", { name: "Buat proyek" })).toBeEnabled();
  });

  it("shows progress while creating and closes via Batal, backdrop, Esc", async () => {
    let resolve!: (r: Response) => void;
    fetchMock.mockReturnValueOnce(new Promise<Response>((r) => (resolve = r)));
    const { onClose } = setup();
    fireEvent.change(title(), { target: { value: "A" } });
    fireEvent.click(screen.getByRole("button", { name: "Buat proyek" }));
    expect(await screen.findByRole("button", { name: "Membuat..." })).toBeDisabled();
    await act(async () => resolve(ok({ project: { id: "x" } })));

    fireEvent.click(screen.getByRole("dialog"));
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Batal" }));
    fireEvent.click(screen.getByRole("dialog").parentElement!);
    esc();
    expect(onClose).toHaveBeenCalledTimes(3);
  });

  it("allows configuring optional contract amount, revision quota and extra round fee", async () => {
    setup();
    fireEvent.change(title(), { target: { value: "Proyek Kontrak" } });
    fireEvent.click(screen.getByRole("button", { name: /Kontrak & kuota revisi/i }));
    fireEvent.change(screen.getByLabelText("Nilai kontrak (Rp)"), {
      target: { value: "15.000.000" },
    });
    fireEvent.change(screen.getByLabelText("Kuota putaran revisi"), { target: { value: "3" } });
    fireEvent.change(screen.getByLabelText("Biaya tambahan / ronde (Rp)"), {
      target: { value: "1500000" },
    });

    await submit();
    expect(sent().contract_config).toEqual({
      contractAmountIdr: 15_000_000,
      includedRevisionRounds: 3,
      extraRoundPriceIdr: 1_500_000,
    });
  });
});

describe("VersionUploadModal", () => {
  let created = 0;
  beforeEach(() => {
    created = 0;
    URL.createObjectURL = vi.fn((f: Blob) => `blob:${(f as File).name}#${++created}`);
    URL.revokeObjectURL = vi.fn();
    // jsdom never loads images: resolve dimensions through onload / onerror.
    Object.defineProperty(HTMLImageElement.prototype, "src", {
      configurable: true,
      set(this: HTMLImageElement, v: string) {
        this.setAttribute("src", v);
        const broken = v.includes("broken");
        Object.defineProperty(this, "naturalWidth", {
          value: broken ? 0 : 1440,
          configurable: true,
        });
        Object.defineProperty(this, "naturalHeight", {
          value: broken ? 0 : 900,
          configurable: true,
        });
        setTimeout(
          () => (broken ? this.onerror?.(new Event("error")) : this.onload?.(new Event("load"))),
          0
        );
      },
      get(this: HTMLImageElement) {
        return this.getAttribute("src") ?? "";
      },
    });
  });

  const png = (name: string, size = 10, type = "image/png") => {
    const f = new File(["x"], name, { type });
    Object.defineProperty(f, "size", { value: size });
    return f;
  };
  const setup = (over: Partial<React.ComponentProps<typeof VersionUploadModal>> = {}) => {
    const props = {
      open: true,
      nextVersionNumber: 3,
      initialNotes: "Catatan awal",
      onSubmitUpload: vi.fn(async () => undefined),
      onClose: vi.fn(),
      ...over,
    };
    return { props, ...render(<VersionUploadModal {...props} />) };
  };
  const fileInput = () => document.querySelector('input[type="file"]') as HTMLInputElement;
  const pick = async (...files: File[]) => {
    await act(async () => {
      fireEvent.change(fileInput(), { target: { files } });
      await new Promise((r) => setTimeout(r, 150));
    });
  };

  it("renders nothing when closed", () => {
    const { container } = setup({ open: false });
    expect(container).toBeEmptyDOMElement();
  });

  it("rejects wrong types and >10 MB files with a warning; accepts PNG/JPG/WebP", async () => {
    setup();
    await pick(
      png("notes.txt", 10, "text/plain"),
      png("huge.png", 10 * 1024 * 1024 + 1),
      png("home.png"),
      png("about.jpg", 10, "image/jpeg")
    );
    expect(screen.getByRole("status")).toHaveTextContent(
      '"notes.txt" ditolak. Gunakan PNG, JPG, WebP, atau PDF.'
    );
    expect(screen.getByRole("status")).toHaveTextContent('"huge.png" melebihi batas 10 MB.');
    expect(screen.getByDisplayValue("home")).toBeInTheDocument();
    expect(screen.getByDisplayValue("about")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Simpan v3" })).toBeEnabled();
  });

  it("caps a version at 30 frames", async () => {
    setup();
    act(() => {
      fireEvent.change(fileInput(), {
        target: { files: Array.from({ length: 31 }, (_, i) => png(`f${i}.png`)) },
      });
    });
    await waitFor(
      () => expect(screen.getAllByRole("button", { name: "Hapus frame" })).toHaveLength(30),
      { timeout: 5000 }
    );
    expect(screen.getByRole("status")).toHaveTextContent(
      'Maksimal 30 frame per versi. "f30.png" tidak ditambahkan.'
    );
  });

  it("reorders, renames, removes frames and flags duplicate titles", async () => {
    setup();
    await pick(png("a.png"), png("b.png"));
    const ups = screen.getAllByRole("button", { name: "Geser ke atas" });
    const downs = screen.getAllByRole("button", { name: "Geser ke bawah" });
    expect(ups[0]).toBeDisabled();
    expect(downs[1]).toBeDisabled();
    fireEvent.click(downs[0]);
    expect(
      screen
        .getAllByRole("textbox")
        .slice(0, 2)
        .map((i) => (i as HTMLInputElement).value)
    ).toEqual(["b", "a"]);
    fireEvent.click(screen.getAllByRole("button", { name: "Geser ke atas" })[1]);
    expect((screen.getAllByRole("textbox")[0] as HTMLInputElement).value).toBe("a");

    fireEvent.change(screen.getByDisplayValue("b"), { target: { value: "A " } });
    expect(screen.getByText(/judul frame yang sama/)).toBeInTheDocument();

    fireEvent.click(screen.getAllByRole("button", { name: "Hapus frame" })[0]);
    expect(URL.revokeObjectURL).toHaveBeenCalledWith(expect.stringMatching(/^blob:a.png#/));
    expect(screen.getAllByRole("button", { name: "Hapus frame" })).toHaveLength(1);
  });

  it("uploads in order with trimmed notes, default titles and real or fallback sizes", async () => {
    const { props } = setup();
    await pick(png("home.png"), png(".png"), png("broken.png"));
    fireEvent.change(screen.getByDisplayValue("home"), { target: { value: "   " } });
    fireEvent.change(screen.getByDisplayValue("Catatan awal"), {
      target: { value: "  v3: warna  " },
    });
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Simpan v3" })));
    const input = (props.onSubmitUpload as unknown as ReturnType<typeof vi.fn>).mock
      .calls[0][0] as unknown as {
      notes: string;
      frames: { title: string; width: number; height: number }[];
    };
    expect(input.notes).toBe("v3: warna");
    expect(input.frames.map((f) => f.title)).toEqual(["Frame", "Frame 2", "broken"]);
    expect(input.frames[0]).toMatchObject({ width: 1440, height: 900 });
    expect(input.frames[2]).toMatchObject({ width: 1280, height: 800 });
    expect(props.onClose).toHaveBeenCalled();
    expect(URL.revokeObjectURL).toHaveBeenCalledTimes(3);
  });

  it("keeps the files and shows the error when the upload fails", async () => {
    const { props } = setup({
      onSubmitUpload: vi.fn(async () => Promise.reject(new Error('Gagal mengunggah "a.png".'))),
    });
    await pick(png("a.png"));
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Simpan v3" })));
    expect(screen.getByRole("alert")).toHaveTextContent('Gagal mengunggah "a.png".');
    expect(screen.getByDisplayValue("a")).toBeInTheDocument();
    expect(props.onClose).not.toHaveBeenCalled();
  });

  it("non-Error failures get a generic message", async () => {
    setup({ onSubmitUpload: vi.fn(async () => Promise.reject("boom")) });
    await pick(png("a.png"));
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Simpan v3" })));
    expect(screen.getByRole("alert")).toHaveTextContent("File tetap tersimpan");
  });

  it("cannot be closed with Esc or the backdrop while uploading (bug fix)", async () => {
    let finish!: () => void;
    const { props } = setup({
      onSubmitUpload: vi.fn(() => new Promise<void>((r) => (finish = r))),
    });
    await pick(png("a.png"));
    fireEvent.click(screen.getByRole("button", { name: "Simpan v3" }));
    expect(await screen.findByRole("button", { name: "Mengunggah..." })).toBeDisabled();
    esc();
    fireEvent.click(screen.getByRole("dialog").parentElement!);
    expect(props.onClose).not.toHaveBeenCalled();
    await act(async () => finish());
    expect(props.onClose).toHaveBeenCalledTimes(1);
  });

  it("Esc closes exactly once when idle (bug fix: was handled twice)", () => {
    const { props } = setup();
    esc();
    expect(props.onClose).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("dialog"));
    fireEvent.click(screen.getByRole("dialog").parentElement!);
    expect(props.onClose).toHaveBeenCalledTimes(2);
  });

  it("supports drag & drop and paste of screenshots; warns on non-image paste", async () => {
    setup();
    const zone = screen.getByText(/Klik pilih gambar/).closest("label")!;
    fireEvent.dragOver(zone);
    await act(async () => {
      fireEvent.drop(zone, { dataTransfer: { files: [png("drop.png")] } });
      await new Promise((r) => setTimeout(r, 150));
    });
    expect(screen.getByDisplayValue("drop")).toBeInTheDocument();
    fireEvent.drop(zone, { dataTransfer: { files: [] } });

    const pasteEvent = (items: unknown[] | null) => {
      const e = new Event("paste") as Event & { clipboardData: unknown };
      e.clipboardData = items ? { items } : null;
      return e;
    };
    await act(async () => {
      window.dispatchEvent(
        pasteEvent([
          { type: "image/png", getAsFile: () => png("Screenshot.png") },
          { type: "image/png", getAsFile: () => null },
        ])
      );
      await new Promise((r) => setTimeout(r, 150));
    });
    expect(screen.getByDisplayValue("Screenshot")).toBeInTheDocument();

    act(() => {
      window.dispatchEvent(pasteEvent([{ type: "text/plain", getAsFile: () => null }]));
    });
    expect(screen.getByRole("status")).toHaveTextContent("Clipboard tidak berisi gambar");
    act(() => {
      window.dispatchEvent(pasteEvent(null));
    });
  });

  it("revokes previews on unmount and resets notes when reopened", async () => {
    const { props, rerender, unmount } = setup();
    await pick(png("a.png"));
    fireEvent.change(screen.getByDisplayValue("Catatan awal"), { target: { value: "draft" } });
    rerender(<VersionUploadModal {...props} open={false} />);
    rerender(<VersionUploadModal {...props} open initialNotes="Baru" />);
    expect(screen.getByDisplayValue("Baru")).toBeInTheDocument();
    unmount();
    await waitFor(() =>
      expect(URL.revokeObjectURL).toHaveBeenCalledWith(expect.stringMatching(/^blob:a.png#/))
    );
  });
});
