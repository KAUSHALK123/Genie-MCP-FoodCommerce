import path from "node:path";
import { expect, test } from "@playwright/test";

const SCREENSHOT_DIR = path.resolve(process.cwd(), "../../docs/screenshots");

test.describe("Live Groq End-to-End Browser Ordering Flow", () => {
  test("Isolated evaluator demo login -> live Groq MCP search & add -> refresh persistence -> preview -> confirm -> live order tracking", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/login");

    // 1. Fresh isolated evaluator demo user (veg, peanut allergen, Bengaluru, ₹500)
    await page.click('button:has-text("Launch Fresh Demo Session")');
    await page.waitForURL(/\/chat/);
    await expect(page.getByRole("heading", { name: /Genie Workspace/i })).toBeVisible();

    // 2. Live Groq natural-language search & cart addition over /mcp
    const composer = page.locator('textarea[aria-label="Message Genie"]');
    await composer.fill(
      "Find vegetarian food under ₹300 without peanuts and add one compatible dish to my cart.",
    );
    await page.click('button[aria-label="Send message"]');

    // Wait for streaming + real MCP tool calls to complete (Send button reappears once done)
    await expect(page.locator('button[aria-label="Send message"]')).toBeVisible({
      timeout: 55_000,
    });
    await expect(page.getByText(/MCP Tool Execution/i).first()).toBeVisible();
    await expect(page.locator("text=Live Cart").first()).toBeVisible();

    // Expand MCP tool trace briefly for screenshot visibility
    await page.click('button:has-text("Inspect MCP trace")');
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, "03_genie_chat_desktop.png") });

    // 3. Persistence across full browser refresh
    await page.reload();
    await expect(
      page.getByText(/Find vegetarian food under ₹300 without peanuts/i).first(),
    ).toBeVisible();

    // Rate-limit breathing room for Groq free-tier 8k TPM
    await page.waitForTimeout(8000);

    // 4. Generate Order Preview via Genie and verify explicit approval card
    await page.locator('textarea[aria-label="Message Genie"]').fill("Preview my order now.");
    await page.click('button[aria-label="Send message"]');
    await expect(page.locator('button[aria-label="Send message"]')).toBeVisible({
      timeout: 55_000,
    });
    await expect(page.getByText(/Explicit Approval Required/i)).toBeVisible();
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, "04_order_preview_desktop.png") });

    // 5. Responsive 375px mobile chat + bottom-sheet cart check
    await page.setViewportSize({ width: 375, height: 812 });
    const mobileOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 1,
    );
    expect(mobileOverflow).toBe(false);
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, "05_genie_mobile.png") });

    // Restore desktop and explicitly confirm the previewed order
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.click('button:has-text("Confirm Order")');
    await expect(page.getByText(/Order Confirmed/i)).toBeVisible();
    await expect(page.getByRole("link", { name: /Track Live Order/i })).toBeVisible();

    await page.click('a:has-text("Track Live Order")');
    await page.waitForURL(/\/orders\/ORD-/);
    await expect(page.getByText(/Simulated Delivery Lifecycle/i)).toBeVisible();
  });
});
