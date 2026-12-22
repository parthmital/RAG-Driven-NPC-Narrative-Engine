// Browser tests: `npm run e2e` from the repository root.
// Builds the frontend and plays the game in Chromium against the real backend
// with stubbed models. Extra arguments go to Playwright, for example
// `npm run e2e -- --project phone`.
import {
	FRONTEND,
	SetupError,
	ensureSetup,
	fail,
	npm,
	run,
} from "./lib/workspace.mjs";
import path from "node:path";

const PLAYWRIGHT = path.join(FRONTEND, "node_modules/@playwright/test/cli.js");
const playwright = (args, what) =>
	run(process.execPath, [PLAYWRIGHT, ...args], { cwd: FRONTEND, what });

try {
	await ensureSetup();
	// Quick when the browser is already in .cache/playwright.
	playwright(["install", "--only-shell", "chromium"], "Browser download");
	npm(["run", "--silent", "build"], {
		cwd: FRONTEND,
		what: "Frontend build",
		quiet: true,
	});
	playwright(["test", ...process.argv.slice(2)], "Browser tests");
} catch (error) {
	if (!(error instanceof SetupError)) throw error;
	fail(error.message);
	process.exit(1);
}
