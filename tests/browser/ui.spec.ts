import { test, expect, type Locator } from "@playwright/test";
import { messagesFor } from "../../src/i18n/messages";
import { createConfig, createGame, createRng, makePlaceholderPersonas, ROLE_ORDER } from "../../src/lib/game";

for (const locale of ["zh", "en"] as const) {
  for (const width of [390, 1280]) {
    test.describe(`${locale} own LLM settings at ${width}px`, () => {
      test.use({ locale: locale === "zh" ? "zh-CN" : "en-US", viewport: { width, height: 700 }, reducedMotion: "reduce" });

      test("lobby LLM dialog keeps session config independent of model calls", async ({ page }) => {
        const msg = messagesFor(locale);
        const llm = msg.auth.userLlm;
        const errors: string[] = [];
        const modelRequests: string[] = [];
        page.on("pageerror", error => errors.push(error.message));
        await page.route("**/api/ai", route => {
          modelRequests.push(route.request().url());
          return route.abort();
        });
        await page.goto("/");
        await page.addStyleTag({ content: "nextjs-portal { display: none !important; }" });

        const setup = page.getByRole("region", { name: msg.ui.configuration, exact: true });
        const trigger = setup.getByRole("button", { name: llm.title, exact: true });
        const modelSwitch = setup.getByRole("switch", { name: msg.setup.modelCallsAria, exact: true });
        await expect(trigger).toContainText(llm.off);
        await expect(modelSwitch).toHaveAttribute("aria-checked", "false");

        await trigger.click();
        const dialog = page.getByRole("dialog", { name: llm.title, exact: true });
        const key = dialog.getByLabel(llm.apiKey, { exact: true });
        const model = dialog.getByLabel(llm.model, { exact: true });
        const provider = dialog.getByRole("combobox", { name: llm.provider, exact: true });
        const baseUrl = dialog.getByLabel(llm.baseUrl, { exact: true });
        const temperature = dialog.getByLabel(llm.temperature, { exact: true });
        const save = dialog.getByRole("button", { name: llm.save, exact: true });
        await expect(dialog).toBeVisible();
        await expect(key).toHaveAttribute("type", "password");
        await expect(temperature).toHaveAccessibleDescription(llm.temperatureHint);
        await expect(dialog.getByText(llm.qwenBaseUrlHint, { exact: true })).toHaveCount(0);
        await provider.selectOption("qwen");
        await expect(dialog.getByText(llm.qwenBaseUrlHint, { exact: true })).toBeVisible();
        await expect(baseUrl).toHaveAccessibleDescription(llm.qwenBaseUrlHint);
        await save.click();
        await expect(dialog.getByRole("alert")).toHaveText(llm.error.API_KEY_REQUIRED);
        await key.fill("sk-browser-test-only");
        await save.click();
        await expect(dialog.getByRole("alert")).toHaveText(llm.error.MODEL_REQUIRED);
        await provider.selectOption("custom");
        await expect(dialog.getByText(llm.qwenBaseUrlHint, { exact: true })).toHaveCount(0);
        await model.fill("test-model");
        await save.click();
        await expect(dialog.getByRole("alert")).toHaveText(llm.error.BASE_URL_REQUIRED);
        await baseUrl.fill("https://example.test/v1");
        await temperature.fill("default");
        await dialog.getByLabel(llm.maxTokens, { exact: true }).fill("700");
        await dialog.getByRole("textbox", { name: llm.extraBody, exact: true }).fill('{ "model": "override" }');
        await save.click();
        await expect(dialog.getByRole("alert")).toHaveText(llm.error.EXTRA_BODY_RESERVED);
        await dialog.getByRole("textbox", { name: llm.extraBody, exact: true }).fill('{ "reasoning_effort": "minimal" }');
        await save.click();
        await expect(dialog).toBeVisible();
        await expect(dialog.getByRole("status")).toHaveText(llm.saved);
        await expect(dialog.getByRole("status")).toBeVisible();
        await expect(dialog.getByRole("button", { name: llm.disable, exact: true })).toBeInViewport();
        await expect(dialog.getByRole("button", { name: llm.clear, exact: true })).toBeInViewport();
        await expect(dialog.getByRole("alert")).toHaveCount(0);
        await page.screenshot({ path: `test-results/ui/llm-${locale}-${width}.png` });
        expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(false);

        await page.keyboard.press("Escape");
        await expect(dialog).toHaveCount(0);
        await expect(trigger).toBeFocused();
        await expect(trigger).toContainText(llm.enabled);
        await expect(modelSwitch).toHaveAttribute("aria-checked", "false");
        await modelSwitch.click();
        await expect(modelSwitch).toHaveAttribute("aria-checked", "true");
        await expect(trigger).toContainText(llm.enabled);
        await modelSwitch.click();
        await trigger.click();
        await expect(key).toHaveValue("sk-browser-test-only");
        await expect(model).toHaveValue("test-model");
        await model.fill("unsaved-model");
        await dialog.getByRole("button", { name: llm.closeAria, exact: true }).click();
        await expect(trigger).toBeFocused();
        await trigger.click();
        await expect(model).toHaveValue("unsaved-model");
        await dialog.getByRole("button", { name: llm.disable, exact: true }).click();
        await expect(dialog.getByRole("status")).toHaveText(llm.disabled);
        await expect(key).toHaveValue("sk-browser-test-only");
        await expect(model).toHaveValue("unsaved-model");
        await expect(dialog.getByRole("button", { name: llm.disable, exact: true })).toBeDisabled();
        await page.keyboard.press("Escape");
        await expect(trigger).toContainText(llm.off);
        await trigger.click();
        await save.click();
        await dialog.getByRole("button", { name: llm.clear, exact: true }).click();
        await expect(dialog.getByRole("status")).toHaveText(llm.cleared);
        await expect(key).toHaveValue("");
        await expect(model).toHaveValue("");
        await expect(provider).toHaveValue("openai");
        await key.fill("sk-browser-test-only");
        await model.fill("test-model");
        await save.click();
        await page.keyboard.press("Escape");

        await expect(trigger).toBeFocused();
        await expect(page.getByRole("dialog")).toHaveCount(0);
        await expect(trigger).toContainText(llm.enabled);
        await trigger.click();
        await expect(key).toHaveValue("sk-browser-test-only");
        await page.keyboard.press("Escape");

        expect(await page.evaluate(() => JSON.stringify({ ...localStorage, ...sessionStorage }).includes("sk-browser-test-only"))).toBe(false);
        await page.reload();
        await expect(trigger).toContainText(llm.off);
        await trigger.click();
        await expect(key).toHaveValue("");
        await expect(model).toHaveValue("");
        expect(modelRequests).toEqual([]);
        expect(errors).toEqual([]);
      });
    });
  }
}

for (const locale of ["zh", "en"] as const) {
  for (const width of [390, 768, 1280, 1440]) {
    test.describe(`${locale} lobby at ${width}px`, () => {
      test.use({ locale: locale === "zh" ? "zh-CN" : "en-US", viewport: { width, height: width === 390 ? 844 : 950 }, reducedMotion: "reduce" });
      test("responsive lobby, navigation, tutorial, identity and saved-game placement", async ({ page }) => {
        const errors: string[] = [];
        const missingArt: string[] = [];
        page.on("pageerror", (error) => errors.push(error.message));
        page.on("response", (response) => { if (response.url().includes("/art/") && response.status() !== 200) missingArt.push(response.url()); });
        const msg = messagesFor(locale);
        await page.goto("/");
        await page.addStyleTag({ content: "nextjs-portal { display: none !important; }" });
        await expect(page.getByRole("heading", { name: msg.ui.lobby })).toBeVisible();
        await page.evaluate(() => document.fonts.ready);
        const overflow = () => page.evaluate(() => document.documentElement.scrollWidth > innerWidth);
        expect(await overflow()).toBe(false);
        const seats = page.getByRole("region", { name: msg.ui.seats, exact: true });
        const setup = page.getByRole("region", { name: msg.ui.configuration, exact: true });
        const seatButtons = seats.locator("button[aria-pressed]:visible");
        const checkPanels = async () => {
          const seatsBox = (await seats.boundingBox())!;
          const setupBox = (await setup.boundingBox())!;
          if (width >= 1280) {
            expect(Math.abs(seatsBox.y - setupBox.y)).toBeLessThanOrEqual(1);
            expect(setupBox.x).toBeGreaterThanOrEqual(seatsBox.x + seatsBox.width);
          } else {
            expect(setupBox.y).toBeGreaterThanOrEqual(seatsBox.y + seatsBox.height);
          }
          expect(await overflow()).toBe(false);
        };
        const checkStartPosition = async (name: string) => {
          if (width === 390) await page.evaluate(() => window.scrollTo(0, 0));
          const start = seats.getByRole("button", { name, exact: true });
          const lastSeat = (await seatButtons.last().boundingBox())!;
          const button = (await start.boundingBox())!;
          expect(button.y).toBeGreaterThan(lastSeat.y + lastSeat.height);
          if (width === 390) await expect(start).toBeInViewport({ ratio: 1 });
        };
        await checkStartPosition(msg.setup.submit);
        const persona = setup.getByRole("button", { name: msg.setup.personaField, exact: true });
        const preference = setup.getByRole("button", {
          name: msg.setup.rolePreferenceChooseAria(msg.setup.rolePreferenceRandom), exact: true,
        });
        const top = (control: Locator) => control.evaluate(el => el.getBoundingClientRect().top);
        const [personaTop, preferenceTop, switchTop, llmTop] = await Promise.all([
          top(persona), top(preference),
          top(setup.getByRole("switch", { name: msg.setup.modelCallsAria })),
          top(setup.getByRole("button", { name: msg.auth.userLlm.title, exact: true })),
        ]);
        if (width < 640) {
          expect(personaTop).toBeLessThan(preferenceTop);
          expect(switchTop).toBeLessThan(llmTop);
        } else {
          expect(personaTop).toBe(preferenceTop);
          expect(switchTop).toBe(llmTop);
        }
        expect(preferenceTop).toBeLessThan(switchTop);
        await persona.click();
        const roster = page.getByRole("dialog", { name: msg.setup.personaField, exact: true });
        await roster.getByRole("button", { name: msg.setup.personaCloseAria }).click();
        await expect(persona).toBeFocused();
        await preference.click();
        const roles = page.getByRole("radiogroup", { name: msg.setup.rolePreferenceField, exact: true });
        await roles.getByRole("radio", { name: msg.roles.PERCIVAL.label, exact: true }).click();
        await page.keyboard.press("Escape");
        await expect(setup.getByRole("button", {
          name: msg.setup.rolePreferenceChooseAria(msg.roles.PERCIVAL.label), exact: true,
        })).toBeFocused();
        await expect(seats.getByRole("radiogroup", { name: msg.setup.playerCount }).getByRole("radio")).toHaveCount(5);
        for (const count of [5, 6, 7, 8, 9]) {
          await page.getByRole("radio", { name: String(count), exact: true }).click();
          await expect(page.getByRole("radio", { name: String(count), exact: true })).toHaveAttribute("aria-checked", "true");
          await checkPanels();
          if (count >= 7) {
            const choices = page.getByRole("radiogroup", { name: msg.setup.freeEvilAria }).getByRole("radio");
            const boxes = await choices.evaluateAll((elements) => elements.map((element) => {
              const box = element.getBoundingClientRect();
              return { top: box.top, width: box.width, height: box.height, clipped: element.scrollWidth > element.clientWidth };
            }));
            expect(boxes).toHaveLength(3);
            for (const box of boxes) {
              expect(box.top).toBe(boxes[0]!.top);
              expect(Math.abs(box.width - boxes[0]!.width)).toBeLessThan(1);
              expect(box.height).toBeGreaterThanOrEqual(44);
              expect(box.clipped).toBe(false);
            }
            for (let index = 0; index < boxes.length; index++) {
              await choices.nth(index).click();
              await expect(choices.nth(index)).toHaveAttribute("aria-checked", "true");
              await checkPanels();
            }
            await choices.first().click();
          }
        }
        await page.getByRole("button", { name: msg.setup.standUp, exact: true }).click();
        await checkStartPosition(msg.setup.spectate);
        await checkPanels();
        await page.getByRole("button", { name: msg.setup.sitDown, exact: true }).click();
        await checkPanels();
        await page.getByRole("radio", { name: "9", exact: true }).click();
        await expect(page.getByRole("radio", { name: "9", exact: true })).toHaveAttribute("aria-checked", "true");
        await expect(page.getByRole("radio", { name: "9", exact: true })).not.toHaveCSS("box-shadow", "none");
        await expect(page.getByRole("radio", { name: "9", exact: true })).toHaveCSS("opacity", "1");
        await expect(seats).toHaveCSS("background-color", "rgb(11, 29, 43)");
        const faces = await page.locator("[data-portrait-index]:visible").evaluateAll((elements) => elements.map((element) => element.getAttribute("data-portrait-index")));
        expect(new Set(faces).size).toBe(9);
        if (width === 390) {
          await page.evaluate(() => window.scrollTo(0, 0));
          const boxes = await seatButtons.evaluateAll((elements) => elements.map((element) => {
            const { top, bottom, width, height } = element.getBoundingClientRect();
            return { top, bottom, width, height };
          }));
          expect(new Set(boxes.map((box) => box.top)).size).toBe(2);
          expect(boxes.every((box) => box.width >= 44 && box.height >= 44 && box.top >= 0 && box.bottom <= 844)).toBe(true);
          const firstSeat = (await seatButtons.first().boundingBox())!;
          const count = seats.getByRole("radiogroup", { name: msg.setup.playerCount });
          const countBox = (await count.boundingBox())!;
          expect(firstSeat.y).toBeGreaterThan(countBox.y + countBox.height);
        }
        if (width >= 640) await expect(page.locator(".round-table-art").first()).toHaveCSS("background-image", /round-table\.webp/);
        await expect(page.getByRole("button", { name: msg.setup.submit, exact: true })).toHaveCSS("background-image", /linear-gradient/);
        await expect(page.getByRole("button", { name: msg.setup.submit, exact: true })).toHaveCSS("border-top-width", "1px");
        if (width >= 1280) {
          for (const height of [600, 950, 1200]) {
            await page.setViewportSize({ width, height });
            for (const count of [5, 9]) {
              await page.getByRole("radio", { name: String(count), exact: true }).click();
              await expect(page.getByRole("radio", { name: String(count), exact: true })).toHaveAttribute("aria-checked", "true");
              await checkPanels();
              await page.getByRole("button", { name: msg.setup.standUp, exact: true }).click();
              await expect(page.getByRole("button", { name: msg.setup.spectate, exact: true })).toBeVisible();
              await checkPanels();
              await page.getByRole("button", { name: msg.setup.sitDown, exact: true }).click();
              await expect(page.getByRole("button", { name: msg.setup.submit, exact: true })).toBeVisible();
              await checkPanels();
            }
            expect(await page.evaluate(() => document.documentElement.scrollHeight > innerHeight)).toBe(height === 600);
            await page.evaluate(() => window.scrollTo(0, 0));
            await page.screenshot({ path: `test-results/ui/lobby-${locale}-${width}-${height}.png`, fullPage: true });
          }
          await page.setViewportSize({ width, height: 950 });
        }
        await page.evaluate(() => window.scrollTo(0, 0));
        await page.screenshot({ path: `test-results/ui/lobby-${locale}-${width}.png`, fullPage: true });

        const navigation = page.getByRole("navigation", { name: msg.ui.navigation });
        const history = navigation.getByRole("link", { name: msg.history.title });
        await expect(page.locator("aside")).toHaveCount(0);
        await expect(history).toHaveAttribute("href", "/reviews");
        await expect(history).not.toHaveAttribute("target", "_blank");
        await expect(navigation.getByRole("button", { name: msg.auth.localMode })).toBeDisabled();
        expect(await navigation.locator("a,button").evaluateAll(elements => elements.map(el => el.getAttribute("aria-label"))))
          .toEqual([msg.history.title, msg.tutorial.triggerAria, messagesFor(locale === "zh" ? "en" : "zh").app.switchTo, msg.auth.localMode]);

        await page.getByRole("button", { name: msg.tutorial.triggerAria, exact: true }).click();
        await expect(page.getByRole("dialog")).toBeVisible();
        await expect(page.locator(".dialog-veil")).toHaveCSS("background-color", "rgb(6, 17, 27)");
        await expect(page.locator(".dialog-veil")).toHaveCSS("backdrop-filter", "none");
        await expect(page.getByRole("button", { name: msg.tutorial.closeAria, exact: true })).toHaveCSS("background-color", "rgb(11, 29, 43)");
        expect(await overflow()).toBe(false);
        await page.screenshot({ path: `test-results/ui/tutorial-${locale}-${width}.png` });
        await page.getByRole("button", { name: msg.tutorial.stepAria(4, 4, msg.tutorial.steps.roles.tab), exact: true }).click();
        for (const role of ROLE_ORDER) {
          await page.getByRole("radio", { name: msg.roles[role].label, exact: true }).click();
          await expect(page.locator("[data-role-art]")).toHaveAttribute("data-role-art", role);
        }
        await page.screenshot({ path: `test-results/ui/tutorial-roles-${locale}-${width}.png` });
        await page.keyboard.press("Escape");
        await page.getByRole("button", { name: msg.setup.submit, exact: true }).click();
        await expect(page.getByRole("button", { name: msg.role.flipToFront, exact: true })).toBeVisible();
        await expect(page.locator("[data-role-art]")).toHaveCount(0);
        await page.screenshot({ path: `test-results/ui/identity-${locale}-${width}.png`, fullPage: true });
        await page.getByRole("button", { name: msg.role.flipToFront, exact: true }).click();
        await expect(page.locator("[data-role-art]")).toHaveCount(1);
        await expect(page.locator(".role-portrait")).toHaveCSS("background-image", /role-portraits\.webp/);
        await page.screenshot({ path: `test-results/ui/identity-revealed-${locale}-${width}.png`, fullPage: true });
        await page.getByRole("button", { name: msg.role.flipToBack, exact: true }).click();
        await expect(page.locator("[data-role-art]")).toHaveCount(0);
        await expect(page.getByRole("heading", { name: msg.role.knowledgeTitle, exact: true })).toHaveCount(0);
        await page.getByRole("button", { name: msg.role.flipToFront, exact: true }).click();
        await page.getByRole("button", { name: msg.role.start, exact: true }).click();
        await expect(page.getByRole("heading", { name: msg.feed.title, exact: true })).toBeVisible();
        expect(await overflow()).toBe(false);
        await page.evaluate(() => window.scrollTo(0, 0));
        await expect(history).toHaveAttribute("target", "_blank");
        if (width === 390 && locale === "zh") {
          const popup = page.waitForEvent("popup");
          await history.click();
          const past = await popup;
          await expect(past.getByText(msg.history.localModeEmpty)).toBeVisible();
          await past.close();
          await expect(page.getByRole("heading", { name: msg.feed.title, exact: true })).toBeVisible();
        }
        await page.screenshot({ path: `test-results/ui/game-${locale}-${width}.png`, fullPage: true });
        await page.getByRole("button", { name: msg.recovery.saveExit, exact: true }).click();
        const recovery = page.getByRole("region", { name: msg.recovery.title, exact: true });
        await expect(recovery).toBeVisible();
        await expect(page.getByRole("main").getByRole("region", { name: msg.recovery.title })).toBeVisible();
        await checkPanels();
        if (width >= 1280) {
          await page.setViewportSize({ width, height: 1200 });
          await checkPanels();
          await page.setViewportSize({ width, height: 950 });
        }
        await expect(page.getByRole("button", { name: msg.setup.submit, exact: true })).toBeDisabled();
        await expect(page.getByRole("button", { name: msg.setup.submit, exact: true })).toHaveCSS("background-image", "none");
        await expect(page.getByRole("button", { name: msg.setup.submit, exact: true })).toHaveCSS("background-color", "rgb(19, 37, 50)");
        await expect(page.getByRole("button", { name: msg.setup.submit, exact: true })).toHaveCSS("opacity", "1");
        await page.screenshot({ path: `test-results/ui/recovery-${locale}-${width}.png`, fullPage: true });
        expect(await overflow()).toBe(false);
        expect(errors).toEqual([]);
        expect(missingArt).toEqual([]);
      });
    });
  }
}

for (const [locale, width, height] of [["zh", 390, 844], ["en", 1280, 800]] as const) {
  test(`the in-game role card shows the original deal and knowledge (${locale}, ${width}px)`, async ({ page }) => {
    const msg = messagesFor(locale);
    await page.setViewportSize({ width, height });
    await page.addInitScript((language) => {
      localStorage.setItem("avalon.locale", language);
      localStorage.setItem("avalon.aiVoice", "off");
    }, locale);
    await page.goto("/");
    await page.addStyleTag({ content: "nextjs-portal { display: none !important; }" });
    const trigger = page.getByRole("button", { name: msg.role.cardTitle, exact: true });
    const dialog = page.getByRole("dialog", { name: msg.role.cardTitle, exact: true });
    await page.getByRole("button", { name: msg.setup.rolePreferenceChooseAria(msg.setup.rolePreferenceRandom) }).click();
    await page.getByRole("radio", { name: msg.roles.PERCIVAL.label, exact: true }).click();
    await page.keyboard.press("Escape");
    await expect(trigger).toHaveCount(0);
    await page.getByRole("button", { name: msg.setup.submit, exact: true }).click();
    await page.getByRole("button", { name: msg.role.flipToFront, exact: true }).click();
    await expect(trigger).toHaveCount(0);
    const knowledge = page.locator("section").filter({ has: page.getByRole("heading", { name: msg.role.knowledgeTitle }) });
    const original = await knowledge.innerText();
    await page.getByRole("button", { name: msg.role.start, exact: true }).click();
    await expect(trigger).toBeVisible();
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await expect(trigger).toBeInViewport({ ratio: 1 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.locator("header.ui-header").screenshot({ path: `test-results/ui/role-header-${locale}-${width}.png` });
    await trigger.click();
    await expect(dialog.locator("[data-role-art]")).toHaveAttribute("data-role-art", "PERCIVAL");
    await expect(dialog.getByText(msg.roles.PERCIVAL.ability, { exact: true })).toBeVisible();
    await expect(dialog.locator(knowledge)).toHaveText(original, { useInnerText: true });
    const close = dialog.getByRole("button", { name: msg.role.closeCard });
    await page.screenshot({ path: `test-results/ui/role-card-${locale}-${width}.png` });
    const lastLine = dialog.locator(knowledge).locator("p").last();
    await lastLine.scrollIntoViewIfNeeded();
    await expect(lastLine).toBeInViewport({ ratio: 1 });
    await expect(close).toBeInViewport({ ratio: 1 });
    await page.screenshot({ path: `test-results/ui/role-knowledge-${locale}-${width}.png` });
    await close.click();
    await expect(trigger).toBeFocused();
    await trigger.click();
    await expect(dialog.getByText(msg.roles.PERCIVAL.label, { exact: true })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    await expect(page.locator("[data-role-art]")).toHaveCount(0);
  });
}

test("live player table and spectator controls remain usable", async ({ page }) => {
  page.on("dialog", (dialog) => dialog.accept());
  await page.addInitScript(() => localStorage.setItem("avalon.locale", "en"));
  const msg = messagesFor("en");
  await page.goto("/");
  await page.getByRole("button", { name: msg.setup.submit, exact: true }).click();
  await page.getByRole("button", { name: msg.role.flipToFront, exact: true }).click();
  const dealtRole = await page.locator("[data-role-art]").getAttribute("data-role-art");
  await page.getByRole("button", { name: msg.role.start, exact: true }).click();
  await expect(page.getByRole("heading", { name: msg.feed.title, exact: true })).toBeVisible();
  const portraits = () => page.locator("[data-portrait-index]:visible").evaluateAll((elements) => elements.map((element) => element.getAttribute("data-portrait-index")));
  const beforeSaving = await portraits();
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: "test-results/ui/player-table.png", fullPage: true });
  await page.getByRole("button", { name: msg.recovery.saveExit, exact: true }).click();
  await page.getByRole("button", { name: msg.recovery.resume, exact: true }).click();
  await expect(page.getByRole("heading", { name: msg.feed.title, exact: true })).toBeVisible();
  expect(await portraits()).toEqual(beforeSaving);
  const roleCard = page.getByRole("button", { name: msg.role.cardTitle, exact: true });
  await roleCard.click();
  await expect(page.getByRole("dialog").locator("[data-role-art]")).toHaveAttribute("data-role-art", dealtRole!);
  await page.mouse.click(4, 4);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.getByRole("button", { name: msg.recovery.saveExit, exact: true }).click();
  await page.getByRole("button", { name: msg.recovery.abandon, exact: true }).click();
  await expect(page.getByRole("heading", { name: msg.recovery.title, exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: msg.setup.standUp, exact: true }).click();
  await page.getByRole("button", { name: msg.setup.spectate, exact: true }).click();
  await expect(page.getByRole("heading", { name: msg.spectator.introTitle, exact: true })).toBeVisible();
  await page.getByRole("button", { name: msg.spectator.start, exact: true }).click();
  await page.getByRole("button", { name: msg.spectator.pause, exact: true }).click();
  await expect(roleCard).toHaveCount(0);
  await expect(page.getByRole("button", { name: msg.spectator.resume, exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("[data-role-art]")).toHaveCount(0);
  await page.getByRole("button", { name: msg.spectator.flipAria(0), exact: true }).click();
  await expect(page.locator("[data-role-art]")).toHaveCount(1);
  await page.getByRole("button", { name: msg.spectator.revealAll, exact: true }).click();
  await expect(page.locator("[data-role-art]")).toHaveCount(beforeSaving.length);
  await page.getByRole("button", { name: msg.spectator.hideAll, exact: true }).click();
  await expect(page.locator("[data-role-art]")).toHaveCount(0);
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: "test-results/ui/spectator-table.png" });
  await page.getByRole("button", { name: msg.recovery.saveExit, exact: true }).click();
  await expect(page.getByRole("heading", { name: msg.recovery.title, exact: true })).toBeVisible();
});

test("mobile team proposal and vote use the current turn above the feed", async ({ page }) => {
  const msg = messagesFor("en");
  const config = createConfig(5, { seed: 7 });
  const rng = createRng(config.seed);
  const { currentLeaderId } = createGame({ config, rng, humanSeat: null, personas: makePlaceholderPersonas(5) });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.addInitScript((seed) => {
    localStorage.setItem("avalon.locale", "en");
    localStorage.setItem("avalon.aiVoice", "off");
    const sample = crypto.getRandomValues.bind(crypto);
    crypto.getRandomValues = <T extends ArrayBufferView>(values: T): T => {
      const result = sample(values);
      if (result instanceof Uint32Array && result.length === 1) result[0] = seed;
      return result;
    };
  }, config.seed);
  await page.goto("/");
  await page.addStyleTag({ content: "nextjs-portal { display: none !important; }" });
  await page.getByRole("radio", { name: "5", exact: true }).click();
  if (currentLeaderId !== 0) {
    await page.getByRole("button", { name: msg.setup.seatAria(currentLeaderId), exact: true }).click();
  }
  await page.getByRole("button", { name: msg.setup.submit, exact: true }).click();
  await page.getByRole("button", { name: msg.role.flipToFront, exact: true }).click();
  await page.getByRole("button", { name: msg.role.start, exact: true }).click();

  const turn = page.locator("section[aria-live='polite']").filter({ has: page.getByRole("heading", { name: msg.turn.team.title }) });
  await expect(turn).toBeVisible();
  const candidates = turn.locator("button[aria-pressed='false']");
  await candidates.first().click();
  await candidates.first().click();
  await expect(turn.locator("button[aria-pressed='true']")).toHaveCount(2);
  await turn.getByRole("textbox").fill("I propose these two seats for the first mission.");
  await page.getByRole("button", { name: msg.role.cardTitle, exact: true }).click();
  await page.getByRole("button", { name: msg.role.closeCard, exact: true }).click();
  await expect(turn.getByRole("textbox")).toHaveValue("I propose these two seats for the first mission.");
  await expect(turn.locator("button[aria-pressed='true']")).toHaveCount(2);
  const feed = page.getByRole("region", { name: msg.feed.title, exact: true });
  expect((await turn.boundingBox())!.y).toBeLessThan((await feed.boundingBox())!.y);
  await page.evaluate(() => window.scrollTo(0, 0));
  const submit = turn.getByRole("button", { name: msg.turn.submitTeam, exact: true });
  await expect(submit).toBeInViewport({ ratio: 1 });
  await page.screenshot({ path: "test-results/ui/player-table-mobile.png" });
  await submit.click();
  await expect(feed.getByText("I propose these two seats for the first mission.", { exact: true })).toBeVisible();
  const nextSpeech = page.getByRole("button", { name: msg.feed.nextSpeech, exact: true });
  for (let i = 0; i < 3; i++) await nextSpeech.click();
  await page.getByRole("button", { name: new RegExp(`^${msg.turn.vote.approve}`) }).click({ timeout: 15_000 });
  await expect(feed.getByRole("group", { name: /^Team vote/ }).first()).toBeVisible({ timeout: 15_000 });
});

test("mobile spectator controls and speech reading position", async ({ page }) => {
  const msg = messagesFor("en");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.addInitScript(() => {
    localStorage.setItem("avalon.locale", "en");
    localStorage.setItem("avalon.aiVoice", "off");
  });
  await page.goto("/");
  await page.addStyleTag({ content: "nextjs-portal { display: none !important; }" });
  await page.getByRole("radio", { name: "9", exact: true }).click();
  await page.getByRole("button", { name: msg.setup.standUp, exact: true }).click();
  await page.getByRole("button", { name: msg.setup.spectate, exact: true }).click();
  const start = page.getByRole("button", { name: msg.spectator.start, exact: true });
  const flip = page.getByRole("button", { name: msg.spectator.flipAria(0), exact: true });
  expect((await start.boundingBox())!.y).toBeLessThan((await flip.boundingBox())!.y);
  await start.click();

  const pause = page.getByRole("button", { name: msg.spectator.pause, exact: true });
  const resume = page.getByRole("button", { name: msg.spectator.resume, exact: true });
  const fast = page.getByRole("radio", { name: msg.spectator.pace.fast, exact: true });
  await expect(pause).toBeInViewport({ ratio: 1 });
  await expect(fast).toBeInViewport({ ratio: 1 });
  await fast.click();
  await expect(fast).toHaveAttribute("aria-checked", "true");
  const feed = page.getByRole("region", { name: msg.feed.title, exact: true });
  const items = feed.locator("ol > li");
  const nextSpeech = page.getByRole("button", { name: msg.feed.nextSpeech, exact: true });
  for (let i = 0; i < 5; i++) await nextSpeech.click();
  await expect.poll(() => feed.evaluate((node) => node.scrollHeight - node.clientHeight), { timeout: 15_000 }).toBeGreaterThan(120);
  await pause.click();
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: "test-results/ui/spectator-table-mobile.png" });
  await feed.evaluate((node) => { node.scrollTop = 0; });
  const before = await items.count();
  await resume.click();
  await nextSpeech.click();
  await expect.poll(() => items.count()).toBeGreaterThan(before);
  expect(await feed.evaluate((node) => node.scrollTop)).toBeLessThan(8);

  await feed.evaluate((node) => { node.scrollTop = node.scrollHeight; });
  const resumed = await items.count();
  await nextSpeech.click();
  await expect.poll(() => items.count()).toBeGreaterThan(resumed);
  await expect.poll(() => feed.evaluate((node) => node.scrollHeight - node.clientHeight - node.scrollTop)).toBeLessThan(2);
});

test("password page shares navigation and shows validation clearly", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 950 });
  await page.addInitScript(() => localStorage.setItem("avalon.locale", "en"));
  const msg = messagesFor("en");
  await page.goto("/account/update-password");
  await expect(page.getByRole("heading", { name: msg.auth.updatePasswordTitle })).toBeVisible();
  await expect(page.getByRole("navigation", { name: msg.ui.navigation })).toBeVisible();
  await page.getByLabel(msg.auth.newPassword, { exact: true }).fill("test-password");
  await expect(page.getByLabel(msg.auth.newPassword, { exact: true })).toHaveCSS("background-color", "rgb(7, 20, 33)");
  await expect(page.getByLabel(msg.auth.newPassword, { exact: true })).toHaveCSS("outline-color", "rgb(222, 192, 130)");
  await page.getByLabel(msg.auth.confirmPassword, { exact: true }).fill("different-password");
  await page.getByRole("button", { name: msg.auth.updatePasswordSubmit, exact: true }).click();
  await expect(page.getByRole("main").getByRole("alert")).toContainText(msg.auth.passwordMismatch);
  await page.screenshot({ path: "test-results/ui/password-390.png", fullPage: true });
  expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(false);
});
