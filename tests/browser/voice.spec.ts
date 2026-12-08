import { expect, test, type Page } from "@playwright/test";
import { messagesFor } from "../../src/i18n/messages";
import { createConfig, createGame, createRng, makePlaceholderPersonas } from "../../src/lib/game";

interface SpeechFixture {
  heard: { text: string; lang: string; voice: string }[];
  paused: boolean;
  cancellations: number;
  finish: () => void;
}

declare global {
  interface Window {
    speechFixture: SpeechFixture;
  }
}

const seed = 42;
const config = createConfig(5, { seed });
const { currentLeaderId } = createGame({ config, humanSeat: 0, personas: makePlaceholderPersonas(4), rng: createRng(seed) });

async function fixture(page: Page, language: "zh" | "en") {
  await page.addInitScript(({ language, seed }) => {
    localStorage.setItem("avalon.locale", language);
    const sample = crypto.getRandomValues.bind(crypto);
    crypto.getRandomValues = <T extends ArrayBufferView>(values: T): T => {
      const result = sample(values);
      if (result instanceof Uint32Array && result.length === 1) result[0] = seed;
      return result;
    };

    let current: SpeechSynthesisUtterance | null = null;
    const speech: SpeechFixture = {
      heard: [], paused: false, cancellations: 0,
      finish: () => {
        const completed = current;
        current = null;
        if (completed) completed.dispatchEvent(new Event("end"));
      },
    };
    window.speechFixture = speech;
    // Allow fixture voices on the native utterance, even on a headless machine.
    Object.defineProperty(SpeechSynthesisUtterance.prototype, "voice", { writable: true, value: null });
    const lang = language === "zh" ? "zh-CN" : "en-US";
    const voices = ["Female", "Male"].map(name => ({ name, lang, voiceURI: name }));
    Object.defineProperty(window, "speechSynthesis", {
      value: {
        get paused() { return speech.paused; },
        getVoices: () => voices,
        speak: (utterance: SpeechSynthesisUtterance) => {
          current = utterance;
          speech.heard.push({ text: utterance.text, lang: utterance.lang, voice: utterance.voice?.name ?? "" });
          utterance.dispatchEvent(new Event("start"));
        },
        pause: () => { speech.paused = true; },
        resume: () => { speech.paused = false; },
        cancel: () => { speech.cancellations++; current = null; },
      },
    });
  }, { language, seed });
  await page.goto("/");
  await page.addStyleTag({ content: "nextjs-portal { display: none !important; }" });
  await page.getByRole("radio", { name: "5", exact: true }).click();
}

const heard = (page: Page) => page.evaluate(() => window.speechFixture.heard);
const savedSpeeches = (page: Page) => page.evaluate(() => {
  const saved = JSON.parse(localStorage.getItem("avalon:active-game:v1:local") ?? "null");
  const generated = saved?.snapshot.checkpoint.state.speeches ?? [];
  const shown = saved?.snapshot.presentedState?.speeches ?? generated;
  return { generated, shown } as Record<"generated" | "shown", { seq: number; playerId: number; content: string }[]>;
});

for (const [language, width] of [["zh", 1280], ["en", 375]] as const) {
  test(`early assassination preserves the draft, pauses speech and resumes at target selection (${language})`, async ({ page }) => {
    const msg = messagesFor(language);
    await page.setViewportSize({ width, height: 840 });
    await page.route("**/api/tts", route => route.fulfill({ status: 502 }));
    await fixture(page, language);
    const { currentLeaderId: leader } = createGame({
      config, humanSeat: 0, preferredHumanRole: "ASSASSIN", personas: makePlaceholderPersonas(4), rng: createRng(seed),
    });
    if (leader !== 0) await page.getByRole("button", { name: msg.setup.seatAria(leader), exact: true }).click();
    await page.getByRole("button", { name: msg.setup.rolePreferenceChooseAria(msg.setup.rolePreferenceRandom) }).click();
    await page.getByRole("radio", { name: msg.roles.ASSASSIN.label, exact: true }).click();
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: msg.setup.submit, exact: true }).click();
    const trigger = page.getByRole("button", { name: msg.strike.start, exact: true });
    await expect(trigger).toHaveCount(0);
    await page.getByRole("button", { name: msg.role.flipToFront }).click();
    await page.getByRole("button", { name: msg.role.start, exact: true }).click();
    const draft = page.getByRole("textbox");
    await draft.fill("My opening team");
    const tableSeat = page.locator("button[aria-pressed=false]:visible").filter({ has: page.locator("[data-portrait-index]") });
    const form = page.locator("section").filter({ has: draft }).last();
    const candidates = width >= 1024 ? tableSeat : form.locator("button[aria-pressed=false]");
    await candidates.first().click();
    await candidates.first().click();
    await expect(trigger).toBeInViewport({ ratio: 1 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await trigger.click();
    const dialog = page.getByRole("dialog", { name: msg.strike.start });
    await expect(dialog).toHaveAccessibleDescription(msg.strike.prompt);
    await page.keyboard.press("Escape");
    await expect(draft).toHaveValue("My opening team");
    await form.getByRole("button", { name: msg.turn.submitTeam }).click();
    await expect.poll(() => heard(page)).toHaveLength(1);
    await expect.poll(async () => (await savedSpeeches(page)).generated.length).toBeGreaterThan(2);
    await trigger.click();
    const shown = (await savedSpeeches(page)).shown;
    expect(await page.evaluate(() => window.speechFixture.paused)).toBe(true);
    await dialog.getByRole("button", { name: msg.strike.cancel }).click();
    expect(await page.evaluate(() => window.speechFixture.paused)).toBe(false);
    await trigger.click();
    await dialog.getByRole("button", { name: msg.strike.confirmStart }).click();
    const target = page.getByRole("heading", { name: msg.turn.assassination.title });
    await expect(target).toBeVisible();
    await expect(trigger).toHaveCount(0);
    expect((await savedSpeeches(page)).generated).toEqual(shown);
    await page.getByRole("button", { name: msg.recovery.saveExit }).click();
    await page.getByRole("button", { name: msg.recovery.resume, exact: true }).click();
    await expect(target).toBeVisible();
    const score = msg.history.score(0, 0);
    await expect(page.getByText(msg.strike.earlyHint(score))).toBeVisible();
    const hit = language === "zh";
    const chosen = await page.evaluate(hit => {
      const { players } = JSON.parse(localStorage.getItem("avalon:active-game:v1:local")!).snapshot.checkpoint.state;
      return (players as { id: number; name: string; role: string }[]).find(p => p.role === (hit ? "MERLIN" : "ASSASSIN"))!;
    }, hit);
    const targetForm = page.locator("section").filter({ has: target }).last();
    const targets = width >= 1024 ? tableSeat : targetForm.locator("button[aria-pressed=false]");
    await targets.nth(chosen.id).click();
    await targetForm.getByRole("button", { name: msg.strike.confirm(chosen.id, hit ? chosen.name : msg.strike.yourself) }).click();
    await expect(page.getByText(msg.strike.earlyResult(hit, score), { exact: true })).toBeVisible();
  });
}

async function expectVoiceMatchesPortrait(page: Page) {
  const speaker = (await savedSpeeches(page)).shown.at(-1)!;
  const portrait = page.locator("[data-portrait-index]:visible").nth(speaker.playerId);
  const index = Number(await portrait.getAttribute("data-portrait-index"));
  expect((await heard(page)).at(-1)).toMatchObject({
    text: speaker.content, voice: [1, 3, 6, 8].includes(index) ? "Female" : "Male",
  });
}

test("Chinese spectator prepares speech ahead and waits for manual playback after pause, skip, and recovery", async ({ page }) => {
  const msg = messagesFor("zh");
  await fixture(page, "zh");
  const requests: unknown[] = [];
  page.on("request", (request) => {
    if (new URL(request.url()).pathname === "/api/tts") requests.push(request.postDataJSON());
  });
  await page.getByRole("button", { name: msg.setup.standUp, exact: true }).click();
  await page.getByRole("button", { name: msg.setup.spectate, exact: true }).click();
  await expect(page.getByRole("button", { name: msg.voice.toggle })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: msg.spectator.start, exact: true }).click();
  await page.getByRole("radio", { name: msg.spectator.pace.instant, exact: true }).click();

  const feed = page.getByRole("region", { name: msg.feed.title, exact: true });
  const skip = page.getByRole("button", { name: msg.voice.skip });
  const next = page.getByRole("button", { name: msg.feed.nextSpeech, exact: true });
  await expect.poll(() => heard(page)).toHaveLength(1);
  const opening = (await savedSpeeches(page)).shown[0]!;
  expect(opening.seq).toBe(0);
  expect(requests[0]).toEqual({ playerId: opening.playerId, avatarSeed: seed, text: opening.content });
  await expectVoiceMatchesPortrait(page);
  expect((await heard(page))[0]?.lang).toBe("zh-CN");
  await expect(feed.getByText(opening.content, { exact: true })).toBeVisible();
  await expect(page.getByText(/正在发言$/, { exact: false })).toBeVisible();
  await expect.poll(async () => (await savedSpeeches(page)).generated).toHaveLength(5);
  await expect(feed.locator("ol > li")).toHaveCount(1);
  await expect(next).toBeDisabled();

  await page.getByRole("button", { name: msg.spectator.pause, exact: true }).click();
  await expect(page.getByText(msg.voice.paused, { exact: true })).toBeVisible();
  expect(await page.evaluate(() => window.speechFixture.paused)).toBe(true);
  await page.getByRole("button", { name: msg.spectator.resume, exact: true }).click();
  expect(await page.evaluate(() => window.speechFixture.paused)).toBe(false);
  expect((await savedSpeeches(page)).shown).toHaveLength(1);

  await page.evaluate(() => window.speechFixture.finish());
  await expect(next).toBeEnabled();
  await expect(feed.locator("ol > li")).toHaveCount(1);
  expect(await heard(page)).toHaveLength(1);
  await next.click();
  await expect.poll(() => heard(page)).toHaveLength(2);
  await expectVoiceMatchesPortrait(page);
  await skip.click();
  await expect.poll(() => page.evaluate(() => window.speechFixture.cancellations)).toBe(1);
  await expect(next).toBeEnabled();
  expect(await heard(page)).toHaveLength(2);
  await next.click();
  await expect.poll(() => heard(page)).toHaveLength(3);

  await page.getByRole("button", { name: msg.recovery.saveExit, exact: true }).click();
  await expect(page.getByRole("heading", { name: msg.recovery.title })).toBeVisible();
  expect(await page.evaluate(() => window.speechFixture.cancellations)).toBe(2);
  const saved = await savedSpeeches(page);
  await page.getByRole("button", { name: msg.recovery.resume, exact: true }).click();
  await expect(next).toBeEnabled();
  expect(await heard(page)).toHaveLength(3);
  await expect(feed.locator("ol > li")).toHaveCount(saved.shown.length);
  await next.click();
  await expect.poll(() => heard(page)).toHaveLength(4);
  await expectVoiceMatchesPortrait(page);
  expect((await savedSpeeches(page)).shown).toHaveLength(saved.shown.length + 1);
});

test("English seated play reads AI only after a cloud error and remembers mute", async ({ page }) => {
  const msg = messagesFor("en");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.route("**/api/tts", (route) => route.fulfill({ status: 502 }));
  await fixture(page, "en");
  if (currentLeaderId !== 0) {
    await page.getByRole("button", { name: msg.setup.seatAria(currentLeaderId), exact: true }).click();
  }
  await page.getByRole("button", { name: msg.setup.submit, exact: true }).click();
  await page.getByRole("button", { name: msg.role.flipToFront, exact: true }).click();
  await page.getByRole("button", { name: msg.role.start, exact: true }).click();

  const turn = page.locator("section[aria-live='polite']").filter({ has: page.getByRole("heading", { name: msg.turn.team.title }) });
  await expect(turn).toBeVisible();
  const seats = turn.locator("button[aria-pressed='false']");
  await seats.first().click();
  await seats.first().click();
  const humanSpeech = "I propose these two seats.";
  await turn.getByRole("textbox").fill(humanSpeech);
  await turn.getByRole("button", { name: msg.turn.submitTeam, exact: true }).click();
  await expect.poll(() => heard(page)).toHaveLength(1);
  expect((await heard(page))[0]).toMatchObject({ lang: "en-US", text: expect.not.stringContaining(humanSpeech) });
  expect((await savedSpeeches(page)).shown).toHaveLength(2);
  await expectVoiceMatchesPortrait(page);

  const voice = page.getByRole("button", { name: msg.voice.toggle, exact: true });
  await voice.click();
  await expect(voice).toHaveAttribute("aria-pressed", "false");
  await expect.poll(() => page.evaluate(() => window.speechFixture.cancellations)).toBe(1);
  const next = page.getByRole("button", { name: msg.feed.nextSpeech, exact: true });
  const approve = page.getByRole("button", { name: new RegExp(`^${msg.turn.vote.approve}`) });
  await expect(next).toBeEnabled();
  await expect(approve).toHaveCount(0);
  await next.dblclick();
  await expect.poll(async () => (await savedSpeeches(page)).shown).toHaveLength(3);
  await next.click();
  expect(await heard(page)).toHaveLength(1);

  await voice.click();
  await next.press("Enter");
  await expect.poll(() => heard(page)).toHaveLength(2);
  await expect(approve).toHaveCount(0);
  await page.evaluate(() => window.speechFixture.finish());
  await expect(approve).toBeVisible();
  await voice.click();
  await page.getByRole("button", { name: msg.recovery.saveExit, exact: true }).click();
  await expect(page.getByRole("heading", { name: msg.recovery.title })).toBeVisible();
  await page.reload();
  await page.getByRole("button", { name: msg.recovery.resume, exact: true }).click();
  await expect(voice).toHaveAttribute("aria-pressed", "false");
});
