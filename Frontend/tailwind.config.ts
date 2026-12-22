import type { Config } from "tailwindcss";

// Palette roles (values live in src/index.css):
//   dark stone surfaces, sandstone text, gilt (aged gold) = the player and
//   primary actions, arcane (turquoise tile) = the people you meet and their
//   trust, ember (crimson) = danger, distrust, and errors.
const token = (name: string) => `hsl(var(--${name}) / <alpha-value>)`;

export default {
	content: ["./index.html", "./src/**/*.{ts,tsx}"],
	// Hover styles would otherwise stick after a tap on touch screens.
	future: { hoverOnlyWhenSupported: true },
	theme: {
		extend: {
			colors: {
				ground: token("ground"),
				surface: token("surface"),
				raised: token("raised"),
				line: token("line"),
				text: token("text"),
				muted: token("muted"),
				faint: token("faint"),
				gilt: { DEFAULT: token("gilt"), ink: token("gilt-ink") },
				arcane: token("arcane"),
				ember: token("ember"),
			},
			fontFamily: {
				display: ['"Cinzel Variable"', "Georgia", "serif"],
				read: ['"Alegreya Variable"', "Georgia", "serif"],
				ui: ['"Alegreya Sans"', "system-ui", "sans-serif"],
			},
			// Alegreya has a small x-height, so each step is a size up from usual.
			fontSize: {
				caption: ["0.875rem", { lineHeight: "1.125rem" }],
				label: ["0.9375rem", { lineHeight: "1.25rem" }],
				body: ["1rem", { lineHeight: "1.5rem" }],
				read: ["1.125rem", { lineHeight: "1.75rem" }],
				title: ["1.125rem", { lineHeight: "1.5rem" }],
				headline: ["1.75rem", { lineHeight: "2.125rem" }],
				hero: ["2.5rem", { lineHeight: "1.1" }],
				colossal: ["4rem", { lineHeight: "1.05" }],
			},
			transitionTimingFunction: {
				out: "cubic-bezier(0.22, 1, 0.36, 1)",
			},
		},
	},
} satisfies Config;
