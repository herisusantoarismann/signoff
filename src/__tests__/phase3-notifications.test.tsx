import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { ToastProvider } from "@/components/providers/ToastProvider";
import {
  NotificationOptInBar,
  detectPushPlatformHint,
} from "@/components/molecules/NotificationOptInBar";

describe("Phase 3.4 NotificationOptInBar UI", () => {
  const origUa = navigator.userAgent;

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    Object.defineProperty(navigator, "userAgent", { value: origUa, configurable: true });
  });

  it("shows iOS Safari Add to Home Screen hint and lets zero-login client opt into email alerts", async () => {
    Object.defineProperty(navigator, "userAgent", {
      value:
        "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Safari/604.1",
      configurable: true,
    });
    expect(detectPushPlatformHint()).toBe("ios_safari_tab");

    const fetchMock = vi.fn(
      async () =>
        new Response(JSON.stringify({ subscribed: true, email: "budi@kopi.id" }), { status: 201 })
    );
    vi.stubGlobal("fetch", fetchMock);

    render(
      <ToastProvider>
        <NotificationOptInBar shareToken="tok-1" />
      </ToastProvider>
    );

    expect(fetchMock).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: /Notif HP\/Laptop/ }));
    expect(screen.getByText(/Tambah ke Layar Utama/)).toBeInTheDocument();

    fireEvent.change(screen.getByPlaceholderText("client@company.com"), {
      target: { value: "budi@kopi.id" },
    });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Simpan" }));
    });

    expect(screen.getByText("Aktif: budi@kopi.id")).toBeInTheDocument();
  });
});
