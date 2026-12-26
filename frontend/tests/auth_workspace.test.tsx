import { describe, it, expect, vi, beforeEach } from "vitest";
import React from "react";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { sanitizeNextPath } from "../src/components/auth/AuthProvider";
import { LoginView } from "../src/components/auth/LoginView";
import { SaveRecordButton } from "../src/components/workspace/SaveRecordButton";
import { WatchEntityButton } from "../src/components/workspace/WatchEntityButton";

const mockPush = vi.fn();
const mockReplace = vi.fn();
const mockSearchParams = new URLSearchParams("next=/explorer?penalty_slab=crores&intent=bookmark");

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: mockPush,
    replace: mockReplace,
  }),
  useSearchParams: () => mockSearchParams,
}));

const mockLogin = vi.fn();
const mockRegister = vi.fn();
const mockToggleSave = vi.fn();
const mockToggleWatch = vi.fn();

vi.mock("../src/components/auth/AuthProvider", async () => {
  const actual = await vi.importActual<any>("../src/components/auth/AuthProvider");
  return {
    ...actual,
    useAuth: () => ({
      user: null,
      isLoading: false,
      savedRecordIds: new Set<string>(),
      watchedEntityIds: new Set<string>(),
      savedViews: [],
      login: mockLogin,
      register: mockRegister,
      toggleSaveRecord: mockToggleSave,
      toggleWatchEntity: mockToggleWatch,
    }),
  };
});

describe("Auth & Workspace Helpers", () => {
  beforeEach(() => {
    mockPush.mockClear();
    mockReplace.mockClear();
    mockLogin.mockClear();
    mockRegister.mockClear();
    mockToggleSave.mockClear();
    mockToggleWatch.mockClear();
  });

  it("sanitizes next redirect paths to prevent open redirects", () => {
    expect(sanitizeNextPath("/explorer?penalty_slab=crores")).toBe("/explorer?penalty_slab=crores");
    expect(sanitizeNextPath("//evil.com")).toBe("/workspace");
    expect(sanitizeNextPath("https://evil.com")).toBe("/workspace");
    expect(sanitizeNextPath("/login?next=/x")).toBe("/workspace");
    expect(sanitizeNextPath(null)).toBe("/workspace");
  });

  it("renders LoginView with intent banner, accessible labels, password toggle, and mode switch", async () => {
    mockLogin.mockResolvedValueOnce({
      id: "u1",
      email: "counsel@firm.in",
      full_name: "Aarav Mehta",
      role: "analyst",
      is_active: true,
      created_at: "2026-12-25T00:00:00Z",
    });

    render(<LoginView />);

    // Contextual intent banner shown
    expect(screen.getByText(/Sign in to bookmark this order/i)).toBeDefined();

    // Label bindings & password visibility toggle
    const emailInput = screen.getByLabelText(/Email Address/i) as HTMLInputElement;
    const passwordInput = screen.getByLabelText(/^Password$/i) as HTMLInputElement;
    expect(emailInput.type).toBe("email");
    expect(passwordInput.type).toBe("password");

    const toggleBtn = screen.getByRole("button", { name: /Show password/i });
    fireEvent.click(toggleBtn);
    expect(passwordInput.type).toBe("text");

    // Inline validation on empty submit
    fireEvent.submit(emailInput.closest("form")!);
    expect(await screen.findByRole("alert")).toBeDefined();

    // Successful sign in redirects to safe next path
    fireEvent.change(emailInput, { target: { value: "counsel@firm.in" } });
    fireEvent.change(passwordInput, { target: { value: "StrongPassword1!" } });
    fireEvent.submit(emailInput.closest("form")!);

    await waitFor(() => {
      expect(mockLogin).toHaveBeenCalledWith({
        email: "counsel@firm.in",
        password: "StrongPassword1!",
        remember_me: true,
      });
      expect(mockPush).toHaveBeenCalledWith("/explorer?penalty_slab=crores");
    });

    // Switch to Create account reveals Full name field
    fireEvent.click(screen.getByRole("button", { name: /Create account/i }));
    expect(await screen.findByLabelText(/Full name/i)).toBeDefined();
  });

  it("wires SaveRecordButton and WatchEntityButton to auth context actions", async () => {
    mockToggleSave.mockResolvedValueOnce(true);
    mockToggleWatch.mockResolvedValueOnce(true);

    render(
      <div>
        <SaveRecordButton recordId="rec-1" title="Test Order" />
        <WatchEntityButton entityId="ent-1" entityName="Acme Ltd" />
      </div>
    );

    fireEvent.click(screen.getByRole("button", { name: /^Save$/i }));
    await waitFor(() => {
      expect(mockToggleSave).toHaveBeenCalledWith("rec-1", { title: "Test Order" });
    });

    fireEvent.click(screen.getByRole("button", { name: /Watch Entity/i }));
    await waitFor(() => {
      expect(mockToggleWatch).toHaveBeenCalledWith("ent-1", "Acme Ltd");
    });
  });
});
