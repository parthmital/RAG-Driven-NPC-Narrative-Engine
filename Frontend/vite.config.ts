import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react-swc";
import path from "path";

const securityHeaders = {
	"Referrer-Policy": "same-origin",
	"X-Content-Type-Options": "nosniff",
	"X-Frame-Options": "DENY",
};

// Only the built app: the dev server injects inline scripts for hot reload.
// Sonner and Framer Motion set inline styles.
const contentSecurityPolicy = [
	"default-src 'self'",
	"style-src 'self' 'unsafe-inline'",
	"img-src 'self' data:",
	"object-src 'none'",
	"base-uri 'none'",
	"form-action 'self'",
	"frame-ancestors 'none'",
].join("; ");

// https://vite.dev/config/
export default defineConfig(() => {
	const apiUrl = process.env.VITE_API_URL || "http://localhost:8000";
	const wsUrl = apiUrl.replace(/^http/, "ws");
	const devHost = process.env.VITE_DEV_HOST || "localhost";

	return {
		server: {
			host: devHost,
			port: 8080,
			strictPort: true,
			headers: securityHeaders,
			hmr: {
				overlay: false,
			},
			proxy: {
				"/api": {
					target: apiUrl,
					changeOrigin: true,
				},
				"/health": {
					target: apiUrl,
					changeOrigin: true,
				},
				"/ws": {
					target: wsUrl,
					ws: true,
					changeOrigin: true,
				},
			},
		},
		// Same origin and proxy as the dev server, which the backend allows.
		preview: {
			host: devHost,
			port: 8080,
			strictPort: true,
			headers: {
				...securityHeaders,
				"Content-Security-Policy": contentSecurityPolicy,
			},
		},
		plugins: [react()],
		// Files, not data: URIs, so the policy above can stay strict and the
		// browser fetches only the character sets it needs.
		build: { assetsInlineLimit: 0 },
		test: {
			environment: "node",
			include: ["src/**/*.test.ts"],
		},
		resolve: {
			alias: {
				"@": path.resolve(import.meta.dirname, "./src"),
			},
		},
	};
});
