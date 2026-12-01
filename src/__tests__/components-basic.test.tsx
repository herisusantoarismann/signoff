import React, { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, within } from "@testing-library/react";

const nav = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn(), signOut: vi.fn(), client: true }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: nav.push, refresh: nav.refresh, replace: vi.fn() }),
}));
vi.mock("@/lib/supabase/client", () => ({
  createBrowserSupabaseClient: () => (nav.client ? { auth: { signOut: nav.signOut } } : null),
}));

import { ConnectionBanner } from "@/components/atoms/ConnectionBanner";
import { LandingAuthLink } from "@/components/atoms/LandingAuthLink";
import { PresenceAvatars } from "@/components/atoms/PresenceAvatars";
import { StatusBadge } from "@/components/atoms/StatusBadge";
import { InlineError } from "@/components/atoms/InlineError";
import { WorkspaceSkeleton } from "@/components/atoms/WorkspaceSkeleton";
import { ConfirmDialog } from "@/components/molecules/ConfirmDialog";
import { SessionExpiredModal } from "@/components/molecules/SessionExpiredModal";
import { ShortcutHelpModal } from "@/components/molecules/ShortcutHelpModal";
import { DeleteProjectDialog } from "@/components/molecules/DeleteProjectDialog";
import { RecordApprovalDialog } from "@/components/molecules/RecordApprovalDialog";
import { CopyWaSummaryModal } from "@/components/molecules/CopyWaSummaryModal";
import { SignOffSeal, buildSignOffProofText } from "@/components/molecules/SignOffSeal";
import { SharePanel } from "@/components/molecules/SharePanel";
import { OwnerHeader } from "@/components/organisms/OwnerHeader";
import { ToastProvider, useToast } from "@/components/providers/ToastProvider";
import { useFocusTrap } from "@/lib/a11y/use-focus-trap";
import { createInitialDemoBundle } from "@/lib/demo/demo-store";
import type { DesignVersionRecord } from "@/lib/domain/types";

let clipboard: { writeText: ReturnType<typeof vi.fn> };
beforeEach(() => {
  clipboard = { writeText: vi.fn(async () => undefined) };
  Object.defineProperty(navigator, "clipboard", { value: clipboard, configurable: true });
  nav.push.mockReset();
  nav.refresh.mockReset();
  nav.signOut.mockReset();
  nav.client = true;
});
afterEach(() => {
  vi.useRealTimers();
  document.cookie.split(";").forEach((c) => {
    document.cookie = `${c.split("=")[0].trim()}=; expires=Thu, 01 Jan 1970 00:00:00 GMT`;
  });
});

const esc = () => fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
const tab = (shiftKey = false) =>
  fireEvent.keyDown(document.activeElement ?? document.body, { key: "Tab", shiftKey });

describe("atoms", () => {
  it("ConnectionBanner: hidden when connected, wording per state", () => {
    const { container, rerender } = render(<ConnectionBanner state="connected" />);
    expect(container).toBeEmptyDOMElement();
    rerender(<ConnectionBanner state="offline" />);
    expect(screen.getByRole("status")).toHaveTextContent("offline");
    rerender(<ConnectionBanner state="reconnecting" />);
    expect(screen.getByRole("status")).toHaveTextContent("Menyambung ulang");
    rerender(<ConnectionBanner state="restored" />);
    expect(screen.getByRole("status")).toHaveTextContent("Tersambung lagi");
  });

  it("LandingAuthLink: login for guests, dashboard when a Supabase auth cookie exists", () => {
    const { unmount } = render(
      <LandingAuthLink guestLabel="Masuk" authedLabel="Dashboard" className="x" />
    );
    expect(screen.getByRole("link", { name: "Masuk" })).toHaveAttribute("href", "/login");
    unmount();

    document.cookie = "sb-abcd1234-auth-token.0=xyz";
    render(
      <LandingAuthLink guestLabel="Masuk" authedLabel="Dashboard" className="x" authedHref="/d" />
    );
    expect(screen.getByRole("link", { name: "Dashboard" })).toHaveAttribute("href", "/d");
  });

  it("LandingAuthLink ignores look-alike cookies", () => {
    document.cookie = "not-sb-x-auth-token=1";
    document.cookie = "sb-auth=1";
    render(<LandingAuthLink guestLabel="Masuk" authedLabel="Dashboard" className="x" />);
    expect(screen.getByRole("link")).toHaveTextContent("Masuk");
  });

  it("PresenceAvatars: nothing for nobody, max three faces plus a counter", () => {
    const { container, rerender } = render(<PresenceAvatars members={[]} />);
    expect(container).toBeEmptyDOMElement();

    const m = (n: string, role: "owner" | "client" = "client") => ({ key: n, actorName: n, role });
    rerender(<PresenceAvatars members={[m("budi")]} />);
    expect(screen.getByText("budi online")).toBeInTheDocument();
    expect(screen.getByTitle("budi (Klien)")).toHaveTextContent("B");

    rerender(<PresenceAvatars members={[m("raka", "owner"), m("b"), m("c"), m("d"), m("e")]} />);
    expect(screen.getByTitle("raka (Desainer)")).toBeInTheDocument();
    expect(screen.getByText("+2")).toBeInTheDocument();
    expect(screen.getByText("raka +4 online")).toBeInTheDocument();
  });

  it.each([
    ["open", "Open"],
    ["in_progress", "Dikerjakan"],
    ["resolved", "Selesai"],
    ["in_review", "Menunggu review"],
    ["changes_requested", "Revisi diminta"],
    ["approved", "Sudah ACC"],
  ] as const)("StatusBadge %s → %s", (status, label) => {
    render(<StatusBadge status={status} className="extra" />);
    expect(screen.getByText(label)).toHaveClass("extra");
  });

  it("InlineError is an alert; WorkspaceSkeleton announces its label", () => {
    render(<InlineError className="mt-2">Gagal</InlineError>);
    expect(screen.getByRole("alert")).toHaveTextContent("Gagal");
    render(<WorkspaceSkeleton label="Memuat review" />);
    expect(screen.getByRole("status")).toHaveTextContent("Memuat review");
  });
});

describe("useFocusTrap", () => {
  function Dialog({ onEscape, children }: { onEscape?: () => void; children?: React.ReactNode }) {
    const ref = useFocusTrap<HTMLDivElement>(true, onEscape);
    return (
      <div ref={ref} tabIndex={-1} data-testid="dialog">
        {children}
      </div>
    );
  }

  it("focuses the first control, wraps Tab both ways and restores focus on close", () => {
    function Host() {
      const [open, setOpen] = useState(false);
      return (
        <>
          <button onClick={() => setOpen(true)}>buka</button>
          {open && (
            <Dialog onEscape={() => setOpen(false)}>
              <button>satu</button>
              <button disabled>mati</button>
              <button>dua</button>
            </Dialog>
          )}
        </>
      );
    }
    render(<Host />);
    const opener = screen.getByText("buka");
    opener.focus();
    fireEvent.click(opener);
    expect(screen.getByText("satu")).toHaveFocus();
    tab(true);
    expect(screen.getByText("dua")).toHaveFocus();
    tab();
    expect(screen.getByText("satu")).toHaveFocus();
    fireEvent.keyDown(document, { key: "a" });
    expect(screen.getByText("satu")).toHaveFocus();
    esc();
    expect(screen.queryByTestId("dialog")).toBeNull();
    expect(opener).toHaveFocus();
  });

  it("keeps focus on the dialog itself when it has no controls, and pulls stray focus back in", () => {
    render(
      <>
        <button>luar</button>
        <Dialog />
      </>
    );
    expect(screen.getByTestId("dialog")).toHaveFocus();
    tab();
    expect(screen.getByTestId("dialog")).toHaveFocus();
  });

  it("brings focus back inside when it escaped the dialog", () => {
    render(
      <>
        <button>luar</button>
        <Dialog>
          <button>dalam</button>
        </Dialog>
      </>
    );
    screen.getByText("luar").focus();
    tab();
    expect(screen.getByText("dalam")).toHaveFocus();
  });

  it("does not steal focus from an autoFocus field and ignores Esc without a handler", () => {
    render(
      <Dialog>
        <button>satu</button>
        <input autoFocus aria-label="isi" />
      </Dialog>
    );
    expect(screen.getByLabelText("isi")).toHaveFocus();
    esc();
    expect(screen.getByTestId("dialog")).toBeInTheDocument();
  });

  it("nested dialogs: only the top one reacts to Esc and Tab (bug fix)", () => {
    const outerEsc = vi.fn();
    function Host() {
      const [inner, setInner] = useState(true);
      return (
        <Dialog onEscape={outerEsc}>
          <button>luar-1</button>
          {inner && (
            <Dialog onEscape={() => setInner(false)}>
              <button>dalam-1</button>
              <button>dalam-2</button>
            </Dialog>
          )}
        </Dialog>
      );
    }
    render(<Host />);
    screen.getByText("dalam-2").focus();
    tab();
    expect(screen.getByText("dalam-1")).toHaveFocus();
    esc();
    expect(screen.queryByText("dalam-1")).toBeNull();
    expect(outerEsc).not.toHaveBeenCalled();
    esc();
    expect(outerEsc).toHaveBeenCalledTimes(1);
  });
});

describe("ConfirmDialog / SessionExpiredModal / ShortcutHelpModal", () => {
  it("ConfirmDialog: closed renders nothing; confirm, cancel, backdrop and Esc", () => {
    const onConfirm = vi.fn();
    const onCancel = vi.fn();
    const props = {
      title: "Hapus?",
      description: "Yakin",
      confirmLabel: "Hapus",
      onConfirm,
      onCancel,
    };
    const { rerender, container } = render(<ConfirmDialog open={false} {...props} />);
    expect(container).toBeEmptyDOMElement();

    rerender(<ConfirmDialog open destructive {...props} />);
    const dialog = screen.getByRole("alertdialog", { name: "Hapus?" });
    fireEvent.click(dialog);
    expect(onCancel).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Hapus" }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "Batal" }));
    fireEvent.click(dialog.parentElement!);
    esc();
    expect(onCancel).toHaveBeenCalledTimes(3);
  });

  it("ConfirmDialog busy: both buttons disabled with progress text", () => {
    render(
      <ConfirmDialog
        open
        busy
        title="t"
        description="d"
        confirmLabel="Ok"
        onConfirm={vi.fn()}
        onCancel={vi.fn()}
      />
    );
    expect(screen.getByRole("button", { name: "Memproses..." })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Batal" })).toBeDisabled();
  });

  it("SessionExpiredModal links back to the current page", () => {
    const { rerender, container } = render(<SessionExpiredModal open={false} />);
    expect(container).toBeEmptyDOMElement();
    rerender(<SessionExpiredModal open nextPath="/projects/1?v=2" />);
    expect(screen.getByRole("link", { name: "Login Ulang" })).toHaveAttribute(
      "href",
      "/login?next=%2Fprojects%2F1%3Fv%3D2"
    );
    rerender(<SessionExpiredModal open />);
    expect(screen.getByRole("link", { name: "Login Ulang" })).toHaveAttribute("href", "/login");
  });

  it("ShortcutHelpModal shows the owner-only shortcut only to owners", () => {
    const onClose = vi.fn();
    const { rerender, container } = render(<ShortcutHelpModal open={false} onClose={onClose} />);
    expect(container).toBeEmptyDOMElement();
    rerender(<ShortcutHelpModal open onClose={onClose} />);
    expect(screen.queryByText("R")).toBeNull();
    rerender(<ShortcutHelpModal open isOwner onClose={onClose} />);
    expect(screen.getByText("Tandai pin aktif sebagai selesai")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("dialog"));
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Tutup" }));
    fireEvent.click(screen.getByRole("dialog").parentElement!);
    expect(onClose).toHaveBeenCalledTimes(2);
  });
});

describe("DeleteProjectDialog", () => {
  const setup = (over: Partial<React.ComponentProps<typeof DeleteProjectDialog>> = {}) => {
    const props = {
      open: true,
      projectTitle: "KopiKita Redesign",
      onArchiveInstead: vi.fn(),
      onConfirmDelete: vi.fn(),
      onClose: vi.fn(),
      ...over,
    };
    return { props, ...render(<DeleteProjectDialog {...props} />) };
  };
  const input = () => screen.getByPlaceholderText("KopiKita Redesign");
  const deleteBtn = () => screen.getByRole("button", { name: "Hapus permanen" });

  it("renders nothing when closed", () => {
    const { container } = setup({ open: false });
    expect(container).toBeEmptyDOMElement();
  });

  it("enables delete only for the exact title (case-sensitive, spaces trimmed)", () => {
    const { props } = setup();
    expect(deleteBtn()).toBeDisabled();
    fireEvent.change(input(), { target: { value: "kopikita redesign" } });
    expect(deleteBtn()).toBeDisabled();
    fireEvent.change(input(), { target: { value: "  KopiKita Redesign " } });
    expect(deleteBtn()).toBeEnabled();
    fireEvent.click(deleteBtn());
    expect(props.onConfirmDelete).toHaveBeenCalledWith("KopiKita Redesign");
  });

  it("offers archive instead, closes on backdrop/Batal/Esc", () => {
    const { props } = setup();
    fireEvent.click(screen.getByRole("button", { name: "Arsipkan saja" }));
    expect(props.onArchiveInstead).toHaveBeenCalled();
    fireEvent.click(screen.getByRole("alertdialog"));
    expect(props.onClose).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Batal" }));
    fireEvent.click(screen.getByRole("alertdialog").parentElement!);
    esc();
    expect(props.onClose).toHaveBeenCalledTimes(3);
  });

  it("busy: shows progress and blocks every action", () => {
    setup({ busy: true });
    fireEvent.change(input(), { target: { value: "KopiKita Redesign" } });
    expect(screen.getByRole("button", { name: "Menghapus..." })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Arsipkan saja" })).toBeDisabled();
  });

  it("forgets the typed title after closing, so reopening is safe (bug fix)", () => {
    const { props, rerender } = setup();
    fireEvent.change(input(), { target: { value: "KopiKita Redesign" } });
    rerender(<DeleteProjectDialog {...props} open={false} />);
    rerender(<DeleteProjectDialog {...props} open />);
    expect(input()).toHaveValue("");
    expect(deleteBtn()).toBeDisabled();
  });
});

describe("RecordApprovalDialog", () => {
  const base = { onConfirm: vi.fn(), onClose: vi.fn() };
  beforeEach(() => {
    base.onConfirm.mockReset();
    base.onClose.mockReset();
  });

  it("closed renders nothing", () => {
    const { container } = render(<RecordApprovalDialog open={false} {...base} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("previews the label and submits trimmed values", () => {
    render(<RecordApprovalDialog open defaultClientName="Budi" {...base} />);
    expect(screen.getByText(/ACC dari Budi via WhatsApp/)).toBeInTheDocument();
    fireEvent.change(screen.getByRole("combobox"), { target: { value: "meeting" } });
    fireEvent.change(screen.getByPlaceholderText(/ACC di grup WA/), {
      target: { value: "  di kantor  " },
    });
    expect(screen.getByText(/via Meeting/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Simpan Catatan ACC" }));
    expect(base.onConfirm).toHaveBeenCalledWith({
      clientName: "Budi",
      source: "meeting",
      note: "di kantor",
    });
  });

  it("requires a client name; preview falls back to 'Klien'", () => {
    render(<RecordApprovalDialog open {...base} />);
    expect(screen.getByText(/ACC dari Klien via/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Simpan Catatan ACC" })).toBeDisabled();
    fireEvent.change(screen.getByPlaceholderText("Misal: Budi"), { target: { value: "   " } });
    expect(screen.getByRole("button", { name: "Simpan Catatan ACC" })).toBeDisabled();
  });

  it("busy state, Batal, backdrop and Esc", () => {
    const { rerender } = render(<RecordApprovalDialog open defaultClientName="B" busy {...base} />);
    expect(screen.getByRole("button", { name: "Menyimpan..." })).toBeDisabled();
    rerender(<RecordApprovalDialog open defaultClientName="B" {...base} />);
    fireEvent.click(screen.getByRole("dialog"));
    expect(base.onClose).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Batal" }));
    fireEvent.click(screen.getByRole("dialog").parentElement!);
    esc();
    expect(base.onClose).toHaveBeenCalledTimes(3);
  });

  it("picks up a client name that loads after mount and resets on reopen (bug fix)", () => {
    const { rerender } = render(
      <RecordApprovalDialog open={false} defaultClientName={null} {...base} />
    );
    rerender(<RecordApprovalDialog open defaultClientName="Budi" {...base} />);
    expect(screen.getByPlaceholderText("Misal: Budi")).toHaveValue("Budi");
    fireEvent.change(screen.getByPlaceholderText(/ACC di grup WA/), { target: { value: "lama" } });
    rerender(<RecordApprovalDialog open={false} defaultClientName="Budi" {...base} />);
    rerender(<RecordApprovalDialog open defaultClientName="Budi" {...base} />);
    expect(screen.getByPlaceholderText(/ACC di grup WA/)).toHaveValue("");
  });
});

describe("CopyWaSummaryModal", () => {
  const bundle = createInitialDemoBundle("owner");
  const pins = bundle.pins.filter((p) => p.submitted_at);
  const props = {
    projectTitle: "KopiKita",
    versionLabel: "v2",
    pins,
    frames: bundle.frames,
    onClose: vi.fn(),
    onCopied: vi.fn(),
  };

  it("closed renders nothing", () => {
    const { container } = render(<CopyWaSummaryModal open={false} {...props} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("copies the summary and shows 'Tersalin' for two seconds", async () => {
    vi.useFakeTimers();
    render(<CopyWaSummaryModal open {...props} />);
    const text = (screen.getByRole("textbox") as HTMLTextAreaElement).value;
    expect(text).toContain("KopiKita");
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /Copy Ringkasan/ }));
    });
    expect(clipboard.writeText).toHaveBeenCalledWith(text);
    expect(props.onCopied).toHaveBeenCalled();
    expect(screen.getByRole("button", { name: /Tersalin/ })).toBeInTheDocument();
    act(() => vi.advanceTimersByTime(2100));
    expect(screen.getByRole("button", { name: /Copy Ringkasan/ })).toBeInTheDocument();
  });

  it("filters by status and shows an empty state with the copy button disabled", () => {
    render(<CopyWaSummaryModal open {...props} pins={[]} />);
    expect(screen.getByText(/Tidak ada pin/)).toHaveTextContent("belum selesai");
    fireEvent.click(screen.getByRole("radio", { name: "Selesai" }));
    expect(screen.getByRole("radio", { name: "Selesai" })).toHaveAttribute("aria-checked", "true");
    expect(screen.getByText(/Tidak ada pin/)).toHaveTextContent("selesai");
    expect(screen.getByRole("button", { name: /Copy Ringkasan/ })).toBeDisabled();
  });

  it("stays usable when the clipboard is blocked (manual copy from the textarea)", async () => {
    clipboard.writeText.mockRejectedValueOnce(new Error("denied"));
    render(<CopyWaSummaryModal open {...props} />);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /Copy Ringkasan/ }));
    });
    expect(props.onCopied).not.toHaveBeenCalledTimes(2);
    const ta = screen.getByRole("textbox") as HTMLTextAreaElement;
    fireEvent.focus(ta);
    expect(ta.selectionEnd).toBe(ta.value.length);
  });

  it("renders a 1-click Kirim ke WA link when summary exists and hides it when empty", () => {
    const { rerender } = render(
      <CopyWaSummaryModal open {...props} reviewUrl="https://signoff.id/r/tok" />
    );
    const waLink = screen.getByRole("link", { name: /Kirim ke WA/ });
    const href = waLink.getAttribute("href") ?? "";
    expect(href.startsWith("https://wa.me/?text=")).toBe(true);
    expect(decodeURIComponent(href)).toContain("Lihat di SignOff: https://signoff.id/r/tok");

    rerender(<CopyWaSummaryModal open {...props} pins={[]} reviewUrl="https://signoff.id/r/tok" />);
    expect(screen.queryByRole("link", { name: /Kirim ke WA/ })).not.toBeInTheDocument();
  });

  it("closes from Tutup, backdrop and Esc but not from inside", () => {
    props.onClose.mockReset();
    render(<CopyWaSummaryModal open {...props} />);
    fireEvent.click(screen.getByRole("dialog"));
    expect(props.onClose).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Tutup" }));
    fireEvent.click(screen.getByRole("dialog").parentElement!);
    esc();
    expect(props.onClose).toHaveBeenCalledTimes(3);
  });
});

describe("SignOffSeal", () => {
  const v = (over: Partial<DesignVersionRecord> = {}): DesignVersionRecord =>
    ({
      id: "v2",
      label: "v2",
      status: "approved",
      approved_by_name: "Budi",
      approved_at: "2026-11-20T07:10:00Z",
      approval_statement: "Saya setuju",
      approval_method: "client_link",
      approval_source: null,
      approval_note: null,
      ...over,
    }) as DesignVersionRecord;

  it("proof text for a client approval", () => {
    const text = buildSignOffProofText({
      projectTitle: "KopiKita",
      version: v(),
      reviewUrl: "https://s/r/t",
    });
    expect(text.split("\n")).toEqual([
      "*Bukti ACC: KopiKita*",
      "Versi: v2",
      "Disetujui oleh: Budi",
      expect.stringMatching(/^Waktu: .+/),
      '"Saya setuju"',
      "Lihat di SignOff: https://s/r/t",
    ]);
  });

  it("proof text for an owner-recorded approval with note and unknown source", () => {
    const text = buildSignOffProofText({
      projectTitle: "K",
      version: v({
        approval_method: "owner_recorded",
        approval_source: "fax" as never,
        approval_statement: null,
        approval_note: "di grup",
        approved_by_name: null,
        approved_at: null,
      }),
      reviewUrl: "u",
    });
    expect(text).toContain("ACC dari: - (dicatat oleh desainer via Lainnya)");
    expect(text).toContain("Waktu: \n");
    expect(text).toContain("Catatan: di grup");
    const noSource = buildSignOffProofText({
      projectTitle: "K",
      version: v({ approval_method: "owner_recorded", approval_source: null }),
      reviewUrl: "u",
    });
    expect(noSource).toContain("via Lainnya");
  });

  it("renders who/when, copies proof, and reports clipboard failure", async () => {
    const onCopied = vi.fn();
    const onCopyFailed = vi.fn();
    render(
      <SignOffSeal
        version={v()}
        projectTitle="K"
        reviewUrl="u"
        nextStepHint="Upload versi baru."
        onCopied={onCopied}
        onCopyFailed={onCopyFailed}
      />
    );
    expect(screen.getByRole("region", { name: "Bukti ACC v2" })).toHaveTextContent(
      "Disetujui lewat link review"
    );
    expect(screen.getByText("Budi")).toBeInTheDocument();
    const waLink = screen.getByRole("link", { name: /Kirim ke WA/ });
    const href = waLink.getAttribute("href") ?? "";
    expect(href.startsWith("https://wa.me/?text=")).toBe(true);
    expect(decodeURIComponent(href)).toContain("Lihat di SignOff: u");
    await act(async () => fireEvent.click(screen.getByRole("button", { name: /Salin bukti ACC/ })));
    expect(onCopied).toHaveBeenCalled();
    clipboard.writeText.mockRejectedValueOnce(new Error("x"));
    await act(async () => fireEvent.click(screen.getByRole("button", { name: /Salin bukti ACC/ })));
    expect(onCopyFailed).toHaveBeenCalled();
  });

  it("owner-recorded seal shows the source and a note even without a statement (bug fix)", () => {
    render(
      <SignOffSeal
        version={v({
          approval_method: "owner_recorded",
          approval_source: "whatsapp",
          approval_statement: null,
          approval_note: "ACC jam 14.10",
          approved_at: null,
        })}
        projectTitle="K"
        reviewUrl="u"
        nextStepHint="h"
        onCopied={vi.fn()}
        onCopyFailed={vi.fn()}
      />
    );
    expect(screen.getByText(/Dicatat oleh desainer/)).toBeInTheDocument();
    expect(screen.getByText(/via WhatsApp/)).toBeInTheDocument();
    expect(screen.getByText("Catatan: ACC jam 14.10")).toBeInTheDocument();
  });

  it("statement and note together; unknown source falls back", () => {
    render(
      <SignOffSeal
        version={v({
          approval_method: "owner_recorded",
          approval_source: "pigeon" as never,
          approval_note: "n",
        })}
        projectTitle="K"
        reviewUrl="u"
        nextStepHint="h"
        onCopied={vi.fn()}
        onCopyFailed={vi.fn()}
      />
    );
    expect(screen.getByText(/via Lainnya/)).toBeInTheDocument();
    expect(screen.getByText(/“Saya setuju” Catatan: n/)).toBeInTheDocument();
  });
});

describe("SharePanel", () => {
  const make = (over: Partial<React.ComponentProps<typeof SharePanel>> = {}) => {
    const props = {
      open: true,
      projectTitle: "KopiKita",
      versionLabel: "v2",
      shareToken: "tok123",
      hasPasscode: false,
      onUpdatePasscode: vi.fn(async () => undefined),
      onRotateToken: vi.fn(async () => undefined),
      onClose: vi.fn(),
      ...over,
    };
    return { props, ...render(<SharePanel {...props} />) };
  };

  it("closed renders nothing", () => {
    const { container } = make({ open: false });
    expect(container).toBeEmptyDOMElement();
  });

  it("shows /r/{token} on this origin and copies it", async () => {
    vi.useFakeTimers();
    make();
    const url = `${window.location.origin}/r/tok123`;
    expect(screen.getByDisplayValue(url)).toBeInTheDocument();
    await act(async () => fireEvent.click(screen.getByRole("button", { name: /Copy link/ })));
    expect(clipboard.writeText).toHaveBeenCalledWith(url);
    expect(screen.getByRole("button", { name: /Disalin/ })).toBeInTheDocument();
    act(() => vi.advanceTimersByTime(2100));
    expect(screen.getByRole("button", { name: /Copy link/ })).toBeInTheDocument();
  });

  it("clipboard blocked: the URL field selects itself for manual copy", async () => {
    clipboard.writeText.mockRejectedValueOnce(new Error("x"));
    make({ reviewUrlOverride: "https://x/demo" });
    await act(async () => fireEvent.click(screen.getByRole("button", { name: /Copy link/ })));
    expect(screen.queryByText("Disalin")).toBeNull();
    const field = screen.getByDisplayValue("https://x/demo") as HTMLInputElement;
    fireEvent.focus(field);
    expect(field.selectionEnd).toBe(field.value.length);
  });

  it("passcode input keeps digits only and saves a 4-digit code", async () => {
    const { props } = make();
    const input = screen.getByPlaceholderText("Passcode baru (4 digit)");
    const save = screen.getByRole("button", { name: "Simpan" });
    fireEvent.change(input, { target: { value: "12a" } });
    expect(input).toHaveValue("12");
    expect(save).toBeDisabled();
    fireEvent.change(input, { target: { value: "123456" } });
    expect(input).toHaveValue("1234");
    await act(async () => fireEvent.click(save));
    expect(props.onUpdatePasscode).toHaveBeenCalledWith("1234");
    expect(input).toHaveValue("");
  });

  it("can turn an active passcode off and include a newly typed one in the WhatsApp text", async () => {
    const { props } = make({ hasPasscode: true });
    expect(screen.getByText(/Passcode 4 digit: Aktif/)).toBeInTheDocument();
    const wa = () =>
      decodeURIComponent(
        screen.getByRole("link", { name: "Bagikan via WhatsApp" }).getAttribute("href")!
      );
    fireEvent.change(screen.getByPlaceholderText("Passcode baru (4 digit)"), {
      target: { value: "9876" },
    });
    expect(wa()).not.toContain("9876");
    fireEvent.click(screen.getByRole("checkbox"));
    expect(wa()).toContain("9876");
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Matikan" })));
    expect(props.onUpdatePasscode).toHaveBeenCalledWith(null);
  });

  it("rotating asks first; Esc closes only the confirm, not the panel (bug fix)", async () => {
    const { props } = make();
    fireEvent.click(screen.getByRole("button", { name: /Buat link baru/ }));
    expect(screen.getByRole("alertdialog", { name: "Buat link review baru?" })).toBeInTheDocument();
    esc();
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(props.onClose).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: /Buat link baru/ }));
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Ya, ganti link" })));
    expect(props.onRotateToken).toHaveBeenCalled();
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("closes from the X button and backdrop", () => {
    const { props } = make();
    fireEvent.click(screen.getByRole("dialog"));
    expect(props.onClose).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Tutup panel bagikan" }));
    fireEvent.click(screen.getByRole("dialog").parentElement!);
    expect(props.onClose).toHaveBeenCalledTimes(2);
  });
});

describe("OwnerHeader", () => {
  it("shows the breadcrumb and truncates long account labels", () => {
    const { rerender } = render(
      <OwnerHeader breadcrumb="KopiKita" accountLabel="verylongname@example-studio.test" />
    );
    expect(screen.getByText("KopiKita")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /very…@example-studio.test/ })).toBeInTheDocument();
    rerender(<OwnerHeader accountLabel="abcdefghijklmnopqrstuvwxyz" />);
    expect(screen.getByRole("button", { name: "abcdefghij…stuvwxyz" })).toBeInTheDocument();
    rerender(<OwnerHeader />);
    expect(screen.getByRole("button", { name: "Akun" })).toBeInTheDocument();
  });

  it("menu toggles, closes on Esc and outside click, links to settings", () => {
    render(<OwnerHeader accountLabel="me@x.test" />);
    const toggle = screen.getByRole("button", { name: "me@x.test" });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByText("Pengaturan")).toBeNull();

    fireEvent.click(toggle);
    fireEvent.mouseDown(screen.getByText("Pengaturan"));
    expect(screen.getByText("Pengaturan")).toBeInTheDocument();
    fireEvent.keyDown(document, { key: "a" });
    fireEvent.mouseDown(document.body);
    expect(screen.queryByText("Pengaturan")).toBeNull();

    fireEvent.click(toggle);
    const settings = screen.getByRole("link", { name: /Pengaturan/ });
    expect(settings).toHaveAttribute("href", "/settings");
    fireEvent.click(settings);
    expect(screen.queryByText("Pengaturan")).toBeNull();
  });

  it("signs out and goes to login (also without Supabase configured)", async () => {
    render(<OwnerHeader />);
    fireEvent.click(screen.getByRole("button", { name: "Akun" }));
    await act(async () => fireEvent.click(screen.getByRole("button", { name: /Keluar/ })));
    expect(nav.signOut).toHaveBeenCalled();
    expect(nav.push).toHaveBeenCalledWith("/login");
    expect(nav.refresh).toHaveBeenCalled();

    nav.client = false;
    await act(async () => fireEvent.click(screen.getByRole("button", { name: /Keluar/ })));
    expect(nav.push).toHaveBeenCalledTimes(2);
  });
});

describe("ToastProvider", () => {
  function Trigger(props: {
    tone?: "info" | "success" | "error";
    action?: () => void;
    msg?: string;
  }) {
    const { showToast } = useToast();
    return (
      <button
        onClick={() =>
          showToast({
            message: props.msg ?? "Tersimpan",
            tone: props.tone,
            actionLabel: props.action ? "Urungkan" : undefined,
            onAction: props.action,
          })
        }
      >
        go-{props.msg ?? "x"}
      </button>
    );
  }

  it("default context is a harmless no-op outside the provider", () => {
    render(<Trigger />);
    expect(() => fireEvent.click(screen.getByText("go-x"))).not.toThrow();
  });

  it("shows, auto-dismisses after 3.5 s, and keeps at most two", () => {
    vi.useFakeTimers();
    render(
      <ToastProvider>
        <Trigger msg="a" />
        <Trigger msg="b" tone="success" />
        <Trigger msg="c" tone="error" />
      </ToastProvider>
    );
    fireEvent.click(screen.getByText("go-a"));
    fireEvent.click(screen.getByText("go-b"));
    fireEvent.click(screen.getByText("go-c"));
    expect(screen.queryByText("a")).toBeNull();
    expect(screen.getByText("b")).toBeInTheDocument();
    expect(screen.getByText("c")).toBeInTheDocument();
    act(() => vi.advanceTimersByTime(3600));
    expect(screen.queryByText("c")).toBeNull();
  });

  it("action runs once and dismisses; X dismisses", () => {
    const undo = vi.fn();
    render(
      <ToastProvider>
        <Trigger msg="hapus" action={undo} />
        <Trigger msg="info" />
      </ToastProvider>
    );
    fireEvent.click(screen.getByText("go-hapus"));
    fireEvent.click(screen.getByRole("button", { name: "Urungkan" }));
    expect(undo).toHaveBeenCalledTimes(1);
    expect(screen.queryByText("hapus")).toBeNull();

    fireEvent.click(screen.getByText("go-info"));
    const toast = screen.getByText("info").parentElement!;
    fireEvent.click(within(toast).getByRole("button", { name: "Tutup notifikasi" }));
    expect(screen.queryByText("info")).toBeNull();
  });
});
