import path from "node:path";
import { expect, test } from "@playwright/test";

const SCREENSHOT_DIR = path.resolve(process.cwd(), "../../docs/screenshots");

test.describe("Phase 6 Bonus Features E2E (Voice UI, Context, Hinglish, 2-Session Group SSE, MCP Playground & Eval Dashboard)", () => {
  test("Voice UI controls, Hinglish editable transcript, and context-aware welcome banner on /chat", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });

    // Inject deterministic browser Web Speech Recognition mock (honestly noted as simulated speech in E2E)
    await page.addInitScript(() => {
      class MockSpeechRecognition {
        lang = "hi-IN";
        interimResults = false;
        continuous = false;
        maxAlternatives = 1;
        onresult: ((ev: { results: unknown }) => void) | null = null;
        onerror: ((ev: { error?: string }) => void) | null = null;
        onend: (() => void) | null = null;
        start() {
          setTimeout(() => {
            if (this.onresult) {
              this.onresult({
                results: [[{ transcript: "Bhai 300 ke andar veg dosa batao" }]],
              });
            }
            if (this.onend) this.onend();
          }, 150);
        }
        stop() {
          if (this.onend) this.onend();
        }
        abort() {
          if (this.onend) this.onend();
        }
      }
      (window as unknown as Record<string, unknown>).SpeechRecognition = MockSpeechRecognition;
    });

    await page.goto("/login");
    await page.click('button:has-text("Launch Fresh Demo Session")');
    await page.waitForURL(/\/chat/);

    // Verify Context-Aware Recommendations banner (IST meal slot + weather + safety precedence note)
    const contextBanner = page.getByTestId("context-banner");
    await expect(contextBanner).toBeVisible({ timeout: 15_000 });
    await expect(contextBanner).toContainText(/IST/i);
    await expect(contextBanner).toContainText(/Time \+ Open-Meteo cue/i);
    await expect(contextBanner).toContainText(/strict precedence/i);

    // Toggle voice language EN -> HI and trigger mocked browser SpeechRecognition
    const langBtn = page.getByRole("button", { name: "Toggle voice language" });
    await expect(langBtn).toHaveText("EN");
    await langBtn.click();
    await expect(langBtn).toHaveText("HI");

    await page.getByRole("button", { name: "Start voice input" }).click();

    // Transcribed Hinglish text populates editable composer WITHOUT auto-submitting
    const composer = page.locator('textarea[aria-label="Message Genie"]');
    await expect(composer).toHaveValue("Bhai 300 ke andar veg dosa batao", { timeout: 5_000 });

    await page.screenshot({ path: path.join(SCREENSHOT_DIR, "10_voice_context_chat.png") });
  });

  test("Collaborative 2-session Group Ordering: Host & Isolated Guest sync cart live over SSE and Host completes checkout", async ({
    browser,
  }) => {
    const hostContext = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const guestContext = await browser.newContext({ viewport: { width: 1280, height: 850 } });

    const hostPage = await hostContext.newPage();
    const guestPage = await guestContext.newPage();

    try {
      // 1. Host creates isolated demo account & starts a Group Order
      await hostPage.goto("/login");
      await hostPage.click('button:has-text("Launch Fresh Demo Session")');
      await hostPage.waitForURL(/\/chat/);

      await hostPage.goto("/groups");
      await expect(hostPage.getByRole("heading", { name: /Order Together, Safely/i })).toBeVisible();
      await hostPage.click('button:has-text("New Group Order")');
      await hostPage.fill("#grp-name", "Hackathon Dinner Squad");
      await hostPage.click('button:has-text("Launch Group Room")');

      await hostPage.waitForURL(/\/groups\/[a-z0-9-]+/i);
      await expect(hostPage.getByText("Hackathon Dinner Squad")).toBeVisible();

      // Extract the real invite URL rendered on Host's page (zero host JWT inside URL)
      const invitePathText = await hostPage
        .locator("p.font-mono-code.truncate")
        .first()
        .textContent();
      expect(invitePathText).toBeTruthy();
      const inviteUrl = invitePathText!.trim();
      expect(inviteUrl).toContain("/groups/join/");

      // 2. Host adds the first compatible dish to lock the kitchen cleanly
      const firstHostAddBtn = hostPage.locator('button:has-text("Add")').first();
      await expect(firstHostAddBtn).toBeVisible({ timeout: 10_000 });
      await firstHostAddBtn.click();
      await expect(hostPage.getByRole("heading", { name: "Group Cart" })).toBeVisible();
      await expect(hostPage.getByText("1 items")).toBeVisible({ timeout: 10_000 });

      // 3. Independent Guest browser joins via the invitation URL with an isolated session
      await guestPage.goto(inviteUrl);
      await expect(guestPage.getByText("Hackathon Dinner Squad")).toBeVisible({ timeout: 10_000 });
      await guestPage.fill("#jg-name", "Rohan Guest");
      await guestPage.click('button:has-text("Join Group as Guest")');
      await guestPage.waitForURL(/\/groups\/[a-z0-9-]+/i);

      // Host receives SSE live update showing Rohan Guest automatically without reloading!
      await expect(hostPage.getByText("Rohan Guest")).toBeVisible({ timeout: 10_000 });
      await expect(hostPage.getByText("Group Members (2)")).toBeVisible({ timeout: 10_000 });

      // Guest cannot checkout (host-only enforcement in UI & API)
      await expect(
        guestPage.getByText(/Only the group host can trigger final checkout/i),
      ).toBeVisible();

      // Guest adds one dish from the locked restaurant
      await guestPage.locator('button:has-text("Add")').first().click();

      // Host sees item count synchronize to 2 items live via SSE!
      await expect(hostPage.getByText("2 items")).toBeVisible({ timeout: 10_000 });

      await hostPage.screenshot({ path: path.join(SCREENSHOT_DIR, "08_group_ordering.png") });

      // 4. Host previews and places the real Group Order -> persisted /orders/[id]
      await hostPage.click('button:has-text("Validate All Members")');
      await expect(
        hostPage.getByText(/All members' diets, declared allergens & budgets validated/i),
      ).toBeVisible({ timeout: 10_000 });

      await hostPage.click('button:has-text("Place Group Order")');
      await hostPage.waitForURL(/\/orders\/ORD-/i, { timeout: 15_000 });
      await expect(hostPage.getByText(/ORD-/i).first()).toBeVisible();
    } finally {
      await hostContext.close();
      await guestContext.close();
    }
  });

  test("Interactive /mcp-docs Playground executes real Streamable HTTP tool calls & Evaluation filter pills work", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/mcp-docs");

    await expect(page.getByRole("heading", { name: /Twiggy Remote MCP Server/i })).toBeVisible();
    await expect(
      page.getByRole("heading", { name: /Interactive Streamable HTTP Playground/i }),
    ).toBeVisible();

    // 1. Run default read-only tool (`search_restaurants`) over real /mcp
    await page.click('button:has-text("Execute search_restaurants")');
    const playgroundOutput = page.getByTestId("mcp-playground-output");
    await expect(playgroundOutput).toBeVisible({ timeout: 15_000 });
    await expect(playgroundOutput).toContainText("restaurants");

    // 2. Selecting mutation tool blocks execution until Allow mutations checkbox is ticked
    await page.selectOption('select[aria-label="Select MCP tool"]', "add_to_cart");
    await expect(page.getByText(/Mutation Tool \(Opt-In\)/i)).toBeVisible();
    await page.click('button:has-text("Execute add_to_cart")');
    await expect(page.getByText(/Blocked \/ Error/i)).toBeVisible({ timeout: 5_000 });

    // 3. Test Saved Evaluation filter pills (All / Passed / Failed) if eval artifacts exist
    const failedFilterBtn = page.getByRole("button", { name: "failed", exact: true }).first();
    if (await failedFilterBtn.isVisible()) {
      await failedFilterBtn.click();
      await expect(page.getByText(/shown of/i).first()).toBeVisible();
      await page.getByRole("button", { name: "all", exact: true }).first().click();
    }

    await page.screenshot({ path: path.join(SCREENSHOT_DIR, "09_mcp_playground_evals.png") });
  });
});
