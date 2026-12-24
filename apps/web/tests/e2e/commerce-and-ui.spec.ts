import path from "node:path";
import { expect, test } from "@playwright/test";

const SCREENSHOT_DIR = path.resolve(process.cwd(), "../../docs/screenshots");

test.describe("Twiggy Genie Full-Stack Commerce, Security & Responsive UI (Non-LLM)", () => {
  test("Landing page visual integrity, image load, and desktop/mobile responsiveness", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/");

    await expect(page.getByRole("heading", { name: /Your cravings/i })).toBeVisible();
    await expect(page.getByText(/6 Cities · 120 Restaurants · 3,000 Dishes/i)).toBeVisible();

    // Verify editorial food photography actually rendered cleanly
    const imgCount = await page.locator("img").count();
    expect(imgCount).toBeGreaterThanOrEqual(4);
    for (let i = 0; i < imgCount; i++) {
      const loaded = await page
        .locator("img")
        .nth(i)
        .evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth > 0);
      expect(loaded).toBe(true);
    }

    // Zero horizontal overflow at 1440px
    const desktopOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 1,
    );
    expect(desktopOverflow).toBe(false);
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, "01_landing_desktop.png") });

    // Mobile 375x812 check
    await page.setViewportSize({ width: 375, height: 812 });
    const mobileOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 1,
    );
    expect(mobileOverflow).toBe(false);
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, "02_landing_mobile.png") });
  });

  test("Protected routes redirect cleanly when logged out", async ({ page }) => {
    await page.goto("/chat");
    await page.waitForURL(/\/login/);
    await expect(page.getByRole("heading", { name: /Welcome back/i })).toBeVisible();
  });

  test("Signup, onboarding, profile allergen disclaimer, addresses CRUD, catalog, high-value 2-stage gate & live order tracking", async ({
    page,
  }) => {
    const uniqueEmail = `e2e_${Date.now()}@twiggy.test`;
    await page.setViewportSize({ width: 1440, height: 900 });

    // 1. Signup
    await page.goto("/signup");
    await page.fill("#su-name", "Meera E2E");
    await page.fill("#su-email", uniqueEmail);
    await page.fill("#su-password", "StrongPassword123!");
    await page.selectOption("#su-city", "Bengaluru");
    await page.selectOption("#su-diet", "nonveg");
    await page.fill("#su-budget", "5000");
    await page.click('button[type="submit"]');

    await page.waitForURL(/\/onboarding/);
    await expect(page.getByRole("heading", { name: /Confirm your preferences/i })).toBeVisible();
    await page.click('button[type="submit"]');
    await page.waitForURL(/\/chat/);

    // 2. Profile page & safety disclaimer check
    await page.goto("/profile");
    await expect(page.getByText(/declared dataset ingredients only/i)).toBeVisible();
    await page.click('button:has-text("Save Preferences")');
    await expect(page.getByText(/Profile preferences saved to PostgreSQL/i)).toBeVisible();

    // 3. Addresses CRUD + reload persistence
    await page.goto("/addresses");
    await page.fill("#addr-label", "Office Lab");
    await page.fill("#addr-line", "27th Main HSR Layout");
    await page.click('button:has-text("Save Address")');
    await expect(page.getByText("Office Lab")).toBeVisible();
    await page.reload();
    await expect(page.getByText("Office Lab")).toBeVisible();

    // 4. Restaurants catalog + closed badge + Menu browsing + manual cart build > ₹2,000
    await page.goto("/restaurants");
    await expect(page.getByRole("heading", { name: /Explore Restaurants/i })).toBeVisible();
    await page.locator('a[href^="/restaurants/R"]').first().click();
    await page.waitForURL(/\/restaurants\/R\d{3}/);

    // Add up to 2 compatible dishes and raise quantity in /cart past ₹2,000 to verify two-stage gate
    const addButtons = page.locator('button:has-text("Add to Cart")');
    await expect(addButtons.first()).toBeVisible();
    await addButtons.first().click();
    await page.waitForTimeout(300);
    if ((await addButtons.count()) > 1) {
      await addButtons.nth(1).click();
      await page.waitForTimeout(300);
    }

    await page.goto("/cart");
    await expect(page.getByRole("heading", { name: /Your Cart & Checkout/i })).toBeVisible();

    // Increase quantity cleanly (waiting for each backend PATCH) until total > ₹2,000
    const plusBtn = page.locator('button[aria-label^="Increase quantity"]').first();
    for (let i = 0; i < 16; i++) {
      const text = await page.locator("text=Final Payable").locator("..").textContent();
      const match = /₹(\d+)/.exec(text ?? "");
      if (match && Number(match[1]) > 2000) break;
      await plusBtn.click();
      await expect(plusBtn).toBeEnabled();
    }

    await page.click('button:has-text("Preview Order & Confirm")');
    await expect(page.getByText(/High-Value Order Notice/i).first()).toBeVisible();

    // First click MUST NOT place order; must advance to Second Confirmation stage
    await page.click('button:has-text("Confirm Order")');
    await expect(page.getByText(/Second Confirmation Required/i).first()).toBeVisible();
    await expect(page).toHaveURL(/\/cart/);

    // Second explicit high-value confirmation places order and navigates to /orders/[id]
    await page.click('button:has-text("Confirm High-Value Order")');
    await page.waitForURL(/\/orders\/ORD-/);
    await expect(page.getByText(/Simulated Delivery Lifecycle/i).first()).toBeVisible();
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, "07_order_tracking.png") });

    // Cancel eligible order cleanly
    const cancelBtn = page.locator('button:has-text("Cancel Eligible Order")');
    if (await cancelBtn.isVisible()) {
      await cancelBtn.click();
      await expect(page.getByText(/Order was cancelled/i)).toBeVisible();
    }

    // 5. Developer MCP Integration Page live discovery
    await page.goto("/mcp-docs");
    await page.click('button:has-text("Run Live tools/list Probe")');
    await expect(page.getByText(/13 tools returned directly from/i)).toBeVisible();
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, "06_mcp_docs.png") });

    // 6. Logout clears session & redirects protected route
    await page.click('button:has-text("Logout")');
    await page.waitForURL(/\/login/);
    await page.goto("/orders");
    await page.waitForURL(/\/login/);
  });
});
