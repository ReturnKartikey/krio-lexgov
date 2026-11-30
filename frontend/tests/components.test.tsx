import { describe, it, expect, vi } from "vitest";
import React from "react";
import { render, screen, fireEvent, act, waitFor } from "@testing-library/react";
import { formatINR, formatDate, truncateText } from "../src/lib/utils";
import { MicroLabel } from "../src/components/common/MicroLabel";
import { HighlightedText } from "../src/components/common/HighlightedText";
import { ErrorState } from "../src/components/common/ErrorState";
import { getAdminApiKey, setAdminApiKey, resetAdminApiKey } from "../src/lib/api";
import { CommandPalette } from "../src/components/common/CommandPalette";
import { CustomSelect } from "../src/components/common/CustomSelect";

const mockPush = vi.fn();

// Mock next/navigation
vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: (...args: any[]) => mockPush(...args),
  }),
}));

describe("Frontend Utilities", () => {
  it("formats Indian Rupee currency correctly", () => {
    expect(formatINR(2500000)).toContain("25 L");
    expect(formatINR(15000000)).toContain("1.50 Cr");
    expect(formatINR(0)).toBe("₹0");
    expect(formatINR(null)).toBe("—");
  });

  it("formats dates properly", () => {
    const formatted = formatDate("2024-03-15");
    expect(formatted).toContain("Mar 15, 2024");
    expect(formatDate(null)).toBe("—");
  });

  it("truncates long strings with ellipsis", () => {
    const text = "This is a very long regulatory description that should be truncated.";
    expect(truncateText(text, 20)).toBe("This is a very long...");
  });

  it("manages administrative API keys with localStorage fallback", () => {
    resetAdminApiKey();
    expect(getAdminApiKey()).toBe("krio_admin_secret_key_change_me");

    setAdminApiKey("custom_secret_key_999");
    expect(getAdminApiKey()).toBe("custom_secret_key_999");

    resetAdminApiKey();
    expect(getAdminApiKey()).toBe("krio_admin_secret_key_change_me");
  });
});

describe("UI Components", () => {
  it("renders MicroLabel safely without errors", () => {
    const { container } = render(<MicroLabel number="N°01" label="TEST LABEL" />);
    expect(container).toBeDefined();
  });

  it("renders HighlightedText with mark tags", () => {
    const { container } = render(
      <HighlightedText text="Adjudication order regarding Reliance" highlight="Reliance" />
    );
    const marks = container.querySelectorAll("mark");
    expect(marks.length).toBe(1);
    expect(marks[0].textContent).toBe("Reliance");
  });

  it("renders ErrorState and handles retry callback", () => {
    const handleReset = vi.fn();
    const testError = Object.assign(new Error("Test network drop"), { digest: "DIGEST-123" });

    render(
      <ErrorState
        title="Custom Failure Title"
        description="Detailed failure explanation"
        error={testError}
        reset={handleReset}
        backHref="/explorer"
      />
    );

    expect(screen.getByText("Custom Failure Title")).toBeDefined();
    expect(screen.getByText("Detailed failure explanation")).toBeDefined();

    const retryBtn = screen.getByRole("button", { name: /try again/i });
    expect(retryBtn).toBeDefined();
    fireEvent.click(retryBtn);
    expect(handleReset).toHaveBeenCalledTimes(1);
  });

  it("renders Global Command Palette and toggles via Cmd+K", async () => {
    render(<CommandPalette />);

    // Initially closed
    expect(screen.queryByPlaceholderText(/Type a command/i)).toBeNull();

    // Trigger Cmd+K
    act(() => {
      fireEvent.keyDown(window, { key: "k", metaKey: true });
    });

    expect(screen.getByPlaceholderText(/Type a command/i)).toBeDefined();
    expect(screen.getByText(/Records Explorer/i)).toBeDefined();
    expect(screen.getByText(/Entities & Noticees Directory/i)).toBeDefined();

    // Trigger Escape to close
    act(() => {
      fireEvent.keyDown(window, { key: "Escape" });
    });

    await waitFor(() => {
      expect(screen.queryByPlaceholderText(/Type a command/i)).toBeNull();
    });
  });

  it("navigates to correctly filtered explorer URLs when clicking Filter Presets in Command Palette", async () => {
    mockPush.mockClear();
    render(<CommandPalette />);

    // Trigger Cmd+K to open
    act(() => {
      fireEvent.keyDown(window, { key: "k", metaKey: true });
    });

    const highPenaltyBtn = screen.getByText("High Penalty Orders (≥ ₹1 Crore)");
    expect(highPenaltyBtn).toBeDefined();

    // Instant mousedown trigger
    fireEvent.mouseDown(highPenaltyBtn, { button: 0 });
    expect(mockPush).toHaveBeenCalledWith("/explorer?penalty_slab=crores");

    // Open again to test Adjudication Enforcement Orders
    act(() => {
      fireEvent.keyDown(window, { key: "k", metaKey: true });
    });

    const adjudicationBtn = screen.getByText("Adjudication Enforcement Orders");
    fireEvent.mouseDown(adjudicationBtn, { button: 0 });
    expect(mockPush).toHaveBeenCalledWith("/explorer?record_type=adjudication_order");

    // Open again to test Settlement & Consent Orders
    act(() => {
      fireEvent.keyDown(window, { key: "k", metaKey: true });
    });

    const settlementBtn = screen.getByText("Settlement & Consent Orders");
    fireEvent.mouseDown(settlementBtn, { button: 0 });
    expect(mockPush).toHaveBeenCalledWith("/explorer?record_type=settlement_order");
  });

  it("dynamically imports jsPDF and exports executive PDF memo without error", async () => {
    const mockRecord: any = {
      id: "test-uuid",
      external_id: "SEBI-TEST-001",
      record_type: "adjudication_order",
      title: "Adjudication Order in the matter of Test Co",
      summary: "Regulatory order imposing penalties",
      published_date: "2024-03-15",
      amount: 500000,
      state: "Maharashtra",
      jurisdiction: "Head Office",
      source_url: "https://sebi.gov.in/test.html",
      entities: [{ id: "e1", name: "Test Co", role: "Noticee", total_penalty_amount: 500000 }],
    };

    const { generateExecutivePdfMemo } = await import("../src/lib/pdfExport");
    await expect(generateExecutivePdfMemo(mockRecord)).resolves.not.toThrow();
  });

  it("triggers CustomSelect dropdown instantly on mousedown and supports selection", () => {
    const handleChange = vi.fn();
    const options = [
      { value: "all", label: "All Benches" },
      { value: "ho", label: "Head Office (Mumbai)" },
    ];

    render(
      <CustomSelect
        value="all"
        onChange={handleChange}
        options={options}
      />
    );

    const trigger = screen.getByRole("button");
    expect(trigger).toBeDefined();

    // Fire mousedown to open instantly
    fireEvent.mouseDown(trigger, { button: 0 });
    expect(screen.getByRole("listbox")).toBeDefined();

    // Click option via mousedown
    const option = screen.getByText("Head Office (Mumbai)");
    fireEvent.mouseDown(option, { button: 0 });
    expect(handleChange).toHaveBeenCalledWith("ho");
  });
});
