import path from "node:path";
import { defineConfig, devices } from "@playwright/test";

const ROOT = path.resolve(import.meta.dirname, "..");
const PYTHON = path.join(
	ROOT,
	".venv",
	process.platform === "win32" ? "Scripts/python.exe" : "bin/python",
);

/** The production build against the real backend, with only the models stubbed. */
export default defineConfig({
	testDir: "./e2e",
	outputDir: "./test-results",
	forbidOnly: Boolean(process.env.CI),
	fullyParallel: true,
	workers: 2,
	timeout: 60_000,
	// Accessibility scans keep every core busy, which slows the server beside them.
	expect: { timeout: 10_000 },
	reporter: "list",
	use: { baseURL: "http://localhost:8080", trace: "retain-on-failure" },
	projects: [
		{
			name: "desktop",
			use: {
				...devices["Desktop Chrome"],
				viewport: { width: 1440, height: 900 },
			},
		},
		{ name: "phone", use: { ...devices["Pixel 7"] } },
	],
	webServer: [
		{
			command: `"${PYTHON}" -u tests/e2e_server.py`,
			cwd: path.join(ROOT, "Backend"),
			url: "http://127.0.0.1:8000/health",
			// A cold start reads PyTorch from disk, which has taken over a minute.
			timeout: 180_000,
		},
		{
			command: "npm run preview",
			url: "http://localhost:8080",
			timeout: 60_000,
		},
	],
});
