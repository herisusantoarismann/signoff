import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";

const h = vi.hoisted(() => ({
  push: vi.fn(),
  replace: vi.fn(),
  refresh: vi.fn(),
  params: new URLSearchParams(),
  configured: true,
  client: true,
  auth: {
    getUser: vi.fn(),
    signUp: vi.fn(),
    signInWithPassword: vi.fn(),
    signInWithOtp: vi.fn(),
    resetPasswordForEmail: vi.fn(),
  },
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: h.push, replace: h.replace, refresh: h.refresh }),
  useSearchParams: () => h.params,
}));
vi.mock("@/lib/supabase/config", () => ({ isSupabaseConfigured: () => h.configured }));
vi.mock("@/lib/supabase/client", () => ({
  createBrowserSupabaseClient: () => (h.client ? { auth: h.auth } : null),
}));

import LoginPage from "@/app/login/page";

beforeEach(() => {
  h.params = new URLSearchParams();
  h.configured = true;
  h.client = true;
  for (const fn of [h.push, h.replace, h.refresh]) fn.mockReset();
  h.auth.getUser.mockReset().mockResolvedValue({ data: { user: null } });
  h.auth.signUp.mockReset().mockResolvedValue({ error: null });
  h.auth.signInWithPassword.mockReset().mockResolvedValue({ error: null });
  h.auth.signInWithOtp.mockReset().mockResolvedValue({ error: null });
  h.auth.resetPasswordForEmail.mockReset().mockResolvedValue({ error: null });
});

async function renderPage() {
  await act(async () => {
    render(<LoginPage />);
  });
}
const email = () => screen.getAllByPlaceholderText("nama@studio.id")[0];
const password = () => document.querySelector('input[type="password"]') as HTMLInputElement;
const fill = (e: string, p = "") => {
  fireEvent.change(email(), { target: { value: e } });
  if (password()) fireEvent.change(password(), { target: { value: p } });
};
const click = async (name: string | RegExp) =>
  act(async () => fireEvent.click(screen.getByRole("button", { name })));
const submitForm = async (name: string) =>
  act(async () =>
    fireEvent.submit(
      screen
        .getAllByRole("button", { name })
        .find((b) => b.getAttribute("type") === "submit")!
        .closest("form")!
    )
  );

describe("login page", () => {
  describe("with a session cookie", () => {
    beforeEach(() => {
      document.cookie = "sb-proj-auth-token=1";
    });
    afterEach(() => {
      document.cookie = "sb-proj-auth-token=; expires=Thu, 01 Jan 1970 00:00:00 GMT";
    });

    it("redirects an already signed-in owner to the safe next path", async () => {
      h.params = new URLSearchParams("next=/projects/9");
      h.auth.getUser.mockResolvedValue({ data: { user: { id: "u" } } });
      await renderPage();
      await waitFor(() => expect(h.replace).toHaveBeenCalledWith("/projects/9"));
    });

    it("never redirects off-site through ?next=", async () => {
      h.params = new URLSearchParams("next=https://evil.test");
      h.auth.getUser.mockResolvedValue({ data: { user: { id: "u" } } });
      await renderPage();
      await waitFor(() => expect(h.replace).toHaveBeenCalledWith("/dashboard"));
    });

    it("stays on the form when the cookie belongs to an expired session", async () => {
      await renderPage();
      await waitFor(() => expect(h.auth.getUser).toHaveBeenCalled());
      expect(h.replace).not.toHaveBeenCalled();
    });
  });

  it("without a session cookie it never loads the Supabase SDK just to check (performance)", async () => {
    await renderPage();
    expect(h.auth.getUser).not.toHaveBeenCalled();
  });

  it("shows the expired-link message from the callback", async () => {
    h.params = new URLSearchParams("error=link_expired");
    await renderPage();
    expect(screen.getByRole("alert")).toHaveTextContent("kedaluwarsa");
  });

  it("validates email and password length before calling Supabase", async () => {
    await renderPage();
    fill("  ", "123456");
    await submitForm("Masuk");
    expect(screen.getByRole("alert")).toHaveTextContent("minimal 6");
    fill("a@b.id", "123");
    await submitForm("Masuk");
    expect(h.auth.signInWithPassword).not.toHaveBeenCalled();
  });

  it("signs in with a trimmed email and goes to next", async () => {
    h.params = new URLSearchParams("next=/settings");
    await renderPage();
    fill("  a@b.id ", "rahasia");
    await submitForm("Masuk");
    expect(h.auth.signInWithPassword).toHaveBeenCalledWith({
      email: "a@b.id",
      password: "rahasia",
    });
    expect(h.push).toHaveBeenCalledWith("/settings");
  });

  it("wrong credentials give one vague message (no account enumeration)", async () => {
    h.auth.signInWithPassword.mockResolvedValueOnce({
      error: { message: "Invalid login credentials" },
    });
    await renderPage();
    fill("a@b.id", "salahsalah");
    await submitForm("Masuk");
    expect(screen.getByRole("alert")).toHaveTextContent("Email atau password tidak sesuai.");
    expect(h.push).not.toHaveBeenCalled();
  });

  it("sign up: confirmation info, already-registered and other errors", async () => {
    await renderPage();
    fireEvent.click(screen.getAllByRole("button", { name: "Daftar" })[0]);
    expect(screen.getByRole("heading", { name: "Buat akun desainer" })).toBeInTheDocument();
    expect(screen.getByText(/Dengan mendaftar/)).toBeInTheDocument();
    fill("new@b.id", "rahasia");
    const submit = () => act(async () => fireEvent.submit(password().closest("form")!));
    await submit();
    expect(h.auth.signUp).toHaveBeenCalledWith(
      expect.objectContaining({
        email: "new@b.id",
        options: {
          emailRedirectTo: `${window.location.origin}/auth/callback`,
          data: { locale: "id" },
        },
      })
    );
    expect(screen.getByText(/Cek email kamu untuk konfirmasi/)).toBeInTheDocument();

    h.auth.signUp.mockResolvedValueOnce({ error: { message: "User already registered" } });
    await submit();
    expect(screen.getByRole("alert")).toHaveTextContent("sudah terdaftar");

    h.auth.signUp.mockResolvedValueOnce({ error: { message: "Password is too weak" } });
    await submit();
    expect(screen.getByRole("alert")).toHaveTextContent("Password is too weak");

    fireEvent.click(screen.getAllByRole("button", { name: "Masuk" })[0]);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("magic link: needs an email, sends with next, shows the sent screen with a 60 s cooldown", async () => {
    vi.useFakeTimers();
    try {
      h.params = new URLSearchParams("next=/projects/1");
      await renderPage();
      await click(/Kirim magic link/);
      expect(screen.getByRole("alert")).toHaveTextContent("Masukkan email terlebih dahulu.");

      fill("a@b.id");
      await click(/Kirim magic link/);
      expect(h.auth.signInWithOtp).toHaveBeenCalledWith({
        email: "a@b.id",
        options: {
          emailRedirectTo: `${window.location.origin}/auth/callback?next=%2Fprojects%2F1`,
          data: { locale: "id" },
        },
      });
      const resend = screen.getByRole("button", { name: "Kirim ulang (60s)" });
      expect(resend).toBeDisabled();
      for (let i = 0; i < 60; i++) {
        await act(async () => {
          await vi.advanceTimersByTimeAsync(1000);
        });
      }
      expect(screen.getByRole("button", { name: "Kirim ulang" })).toBeEnabled();
      await click("Kirim ulang");
      expect(h.auth.signInWithOtp).toHaveBeenCalledTimes(2);

      fireEvent.click(screen.getByRole("button", { name: "Salah email?" }));
      expect(email()).toHaveValue("a@b.id");
    } finally {
      vi.useRealTimers();
    }
  });

  it("magic link errors stay on the form", async () => {
    h.auth.signInWithOtp.mockResolvedValueOnce({ error: { message: "Email rate limit exceeded" } });
    await renderPage();
    fill("a@b.id");
    await click(/Kirim magic link/);
    expect(screen.getByRole("alert")).toHaveTextContent("rate limit");
  });

  it("forgot password: needs email, same message whether or not it exists, back to login", async () => {
    await renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Lupa password?" }));
    const field = screen.getByLabelText("Email untuk reset password");
    await submitForm("Kirim link reset");
    expect(screen.getByRole("alert")).toHaveTextContent("Masukkan email kamu.");
    fireEvent.change(field, { target: { value: " a@b.id " } });
    await submitForm("Kirim link reset");
    expect(h.auth.resetPasswordForEmail).toHaveBeenCalledWith("a@b.id", {
      redirectTo: `${window.location.origin}/reset-password`,
    });
    expect(screen.getByText(/Jika email terdaftar/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Kembali ke Masuk" }));
    expect(screen.getByRole("heading", { name: "Masuk ke SignOff" })).toBeInTheDocument();
  });

  it("without Supabase every action points to /demo instead of failing", async () => {
    h.configured = false;
    h.client = false;
    await renderPage();
    expect(h.auth.getUser).not.toHaveBeenCalled();
    fill("a@b.id", "rahasia");
    await submitForm("Masuk");
    expect(screen.getByRole("alert")).toHaveTextContent("/demo");
    await click(/Kirim magic link/);
    expect(screen.getByRole("alert")).toHaveTextContent("/demo");
    fireEvent.click(screen.getByRole("button", { name: "Lupa password?" }));
    fireEvent.change(screen.getByLabelText("Email untuk reset password"), {
      target: { value: "a@b.id" },
    });
    await submitForm("Kirim link reset");
    expect(screen.getByRole("alert")).toHaveTextContent("belum dikonfigurasi");
  });
});
