import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

async function startGame(page: Page, name: string) {
	await page.goto("/new-game");
	await page.getByLabel("Name").fill(name);
	await page.getByRole("radio", { name: "Female", exact: true }).click();
	await page.getByRole("radio", { name: /Scholar/ }).click();
	await page.getByRole("button", { name: "Begin the story" }).click();
	await expect(page.getByRole("list", { name: "Conversation" })).toBeVisible();
}

async function say(page: Page, words: string) {
	await page.getByLabel("Your words").fill(words);
	await page.keyboard.press("Enter");
}

const openScene = async (page: Page, isMobile: boolean) => {
	if (isMobile) await page.getByRole("button", { name: "Scene" }).click();
};

async function expectAccessible(page: Page) {
	// Fades lower the contrast that axe measures, and one can start a frame or
	// two after the click that causes it.
	await page.evaluate(async () => {
		for (let quietFrames = 0; quietFrames < 5; quietFrames++) {
			await new Promise(requestAnimationFrame);
			if (document.getAnimations().some((a) => a.playState === "running"))
				quietFrames = -1;
		}
	});
	const { violations } = await new AxeBuilder({ page }).analyze();
	expect(
		violations.map(
			(v) => `${v.id}: ${v.nodes.map((n) => n.target).join(", ")}`,
		),
	).toEqual([]);
}

test("a player talks, trades, travels, saves, and loads", async ({
	page,
	isMobile,
}) => {
	const problems: string[] = [];
	page.on(
		"console",
		(msg) => msg.type() === "error" && problems.push(msg.text()),
	);
	page.on("pageerror", (error) => problems.push(error.message));
	const { project, repeatEachIndex } = test.info();
	const name = `Ada ${project.name} ${repeatEachIndex}`;
	await startGame(page, name);

	const conversation = page.getByRole("list", { name: "Conversation" });
	await page.getByRole("radio", { name: "Gareth Ironhand" }).click();
	await say(page, "Well met, friend");
	await expect(conversation).toContainText("You said: well met, friend");
	await expect(conversation).toContainText("Trust +10");
	await expect(conversation).toContainText("Purse -5 coins, now 95.");

	await openScene(page, isMobile);
	await page
		.getByRole("button", { name: "Take Bottle of Darkfire Ale" })
		.click();
	await expect(
		page.getByRole("button", { name: "Drop Bottle of Darkfire Ale" }),
	).toBeVisible();
	await page.getByRole("button", { name: /Shadowed Cellar/ }).click();
	await expect(conversation).toContainText("You arrived at");
	if (isMobile) await page.keyboard.press("Escape");

	await page.getByRole("button", { name: "Menu" }).click();
	await page.getByRole("button", { name: "Save game" }).click();
	await expect(page.getByText("Game saved", { exact: true })).toBeVisible();

	await page.reload();
	await page.getByRole("button", { name: "Load game" }).click();
	await page
		.getByRole("listitem")
		.filter({ hasText: name })
		.filter({ hasNotText: "Autosave" })
		.getByRole("button")
		.click();
	await expect(conversation).toContainText("You said: well met, friend");
	await openScene(page, isMobile);
	await expect(
		page.getByRole("heading", { name: "Shadowed Cellar" }),
	).toBeVisible();
	await expect(
		page.getByRole("button", { name: "Drop Bottle of Darkfire Ale" }),
	).toBeVisible();
	expect(problems).toEqual([]);
});

test("a failed turn gives the player their words back", async ({ page }) => {
	await startGame(page, "Bea");
	await say(page, "silence");
	await expect(page.getByText(/No reply/)).toBeVisible();
	await expect(page.getByLabel("Your words")).toHaveValue("silence");
});

test("every screen is accessible and fits its width", async ({
	page,
	isMobile,
}) => {
	const check = async () => {
		await expectAccessible(page);
		const overflow = await page.evaluate(
			() => document.documentElement.scrollWidth - window.innerWidth,
		);
		expect(overflow).toBeLessThanOrEqual(0);
	};
	await page.goto("/");
	await expect(page.getByRole("button", { name: "New game" })).toBeEnabled();
	await check();
	await page.goto("/new-game");
	await page.getByRole("button", { name: "Begin the story" }).click();
	await expect(page.getByText("Give your character a name.")).toBeVisible();
	await expect(page.getByLabel("Name")).toBeFocused();
	await check();

	await startGame(page, "Cat");
	await say(page, "Well met, friend");
	await expect(page.getByText("You said: well met, friend")).toBeVisible();
	const toast = page.getByText("Purse updated");
	await expect(toast).toBeVisible();
	await check();
	// It fades out by itself, which could fall inside a later scan. A pointer
	// resting on it would hold it open.
	await page.mouse.move(0, 0);
	await expect(toast).toHaveCount(0);
	if (isMobile) {
		await openScene(page, isMobile);
		await check();
		await page.keyboard.press("Escape");
	}
	for (const tab of ["Map", "People", "Journal"]) {
		await page.getByRole("link", { name: tab }).click();
		await expect(page).toHaveTitle(new RegExp(`^${tab} · `));
		await check();
	}
	await page.getByRole("button", { name: "Menu" }).click();
	await expect(page.getByRole("dialog", { name: "Menu" })).toBeVisible();
	await check();
	await page.getByRole("button", { name: "Load game" }).click();
	await expect(page.getByRole("heading", { name: "Load game" })).toBeVisible();
	await expect(page.getByRole("listitem").first()).toBeVisible();
	await check();
	await page.goto("/nowhere");
	await check();
});

test("the game can be played from the keyboard", async ({ page, isMobile }) => {
	test.skip(isMobile, "Keyboard paths are the same at every width.");
	await startGame(page, "Dee");
	await page.goto("/new-game");
	await page.getByRole("radio", { name: "Male", exact: true }).focus();
	await page.keyboard.press("End");
	await expect(page.getByRole("radio", { name: "Other" })).toBeChecked();
	await page.keyboard.press("Home");
	await expect(
		page.getByRole("radio", { name: "Male", exact: true }),
	).toBeFocused();

	await startGame(page, "Dee");
	await page.evaluate(() => (document.activeElement as HTMLElement)?.blur());
	await page.keyboard.press("Tab");
	await expect(
		page.getByRole("link", { name: "Skip to the game" }),
	).toBeFocused();
	await page.keyboard.press("Enter");
	await expect(page.locator("#main")).toBeFocused();

	const menu = page.getByRole("button", { name: "Menu" });
	const tooltip = page.locator("kbd", { hasText: "Escape" });
	await menu.focus();
	await expect(tooltip).toBeVisible();
	await page.keyboard.press("Escape");
	await expect(tooltip).toBeHidden();
	await expect(page.getByRole("dialog")).toBeHidden();
	await page.keyboard.press("Escape");
	await expect(page.getByRole("dialog", { name: "Menu" })).toBeVisible();
	await page.keyboard.press("Escape");
	await expect(menu).toBeFocused();
});

test("focus follows the map between list and detail", async ({
	page,
	isMobile,
}) => {
	test.skip(!isMobile, "Wide screens show both at once.");
	await startGame(page, "Eve");
	await page.getByRole("link", { name: "Map" }).click();
	const row = page.getByRole("button", { name: /The Weeping Market/ });
	await row.click();
	await expect(
		page.getByRole("heading", { name: "The Weeping Market" }),
	).toBeVisible();
	await expect(page.locator("[data-detail]")).toBeFocused();
	await page.getByRole("button", { name: "All places" }).click();
	await expect(row).toBeFocused();
});

test("a new story opens at its first line", async ({ page }) => {
	await startGame(page, "Fay");
	const transcript = page.getByRole("region", { name: "Transcript" });
	expect(await transcript.evaluate((el) => el.scrollTop)).toBe(0);
	await say(page, "Hello");
	await expect(page.getByText("You said: hello")).toBeInViewport();
});

test("choosing someone from People addresses them in the scene", async ({
	page,
}) => {
	await startGame(page, "Gus");
	await page.getByRole("link", { name: "People" }).click();
	await page.getByRole("button", { name: /^Lira/ }).click();
	await expect(
		page.getByRole("meter", { name: "Lira’s trust in you" }),
	).toHaveAttribute("aria-valuenow", "-5");
	await page.getByRole("button", { name: "Speak to Lira" }).click();
	await expect(page.getByRole("radio", { name: /^Lira/ })).toBeChecked();
	await expect(page.getByLabel("Your words")).toHaveAttribute(
		"placeholder",
		"Say something to Lira…",
	);
});

test("places on the map never overlap", async ({ page }) => {
	await startGame(page, "Hal");
	await page.getByRole("link", { name: "Map" }).click();
	await expect(
		page.getByRole("button", { name: /The Weeping Market/ }),
	).toBeVisible();
	for (const width of [320, 768, 1024, 1440]) {
		await page.setViewportSize({ width, height: 800 });
		const boxes = await page
			.getByRole("navigation", { name: "All places" })
			.getByRole("button")
			.evaluateAll((nodes) =>
				nodes.map((node) => {
					const { left, right, top, bottom } = node.getBoundingClientRect();
					return { name: node.textContent, left, right, top, bottom };
				}),
			);
		expect(boxes.length).toBeGreaterThan(1);
		const overlaps = boxes.flatMap((a, i) =>
			boxes
				.slice(i + 1)
				.filter(
					(b) =>
						a.left < b.right &&
						b.left < a.right &&
						a.top < b.bottom &&
						b.top < a.bottom,
				)
				.map((b) => `${width}: ${a.name} / ${b.name}`),
		);
		expect(overlaps).toEqual([]);
	}
});

test("a screen whose request failed offers a retry", async ({ page }) => {
	await page.route("**/api/game/metadata", (route) => route.abort(), {
		times: 1,
	});
	await page.goto("/new-game");
	await page.getByRole("button", { name: "Try again" }).click();
	await expect(page.getByLabel("Name")).toBeVisible();

	await page.route("**/api/game/sessions", (route) => route.abort(), {
		times: 1,
	});
	await page.goto("/session");
	await expect(page.getByText("Saves unavailable")).toBeVisible();
	await page.getByRole("button", { name: "Try again" }).click();
	await expect(page.getByText("Saves unavailable")).toBeHidden();
});
