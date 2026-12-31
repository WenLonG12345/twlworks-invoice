// @ts-check
import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "astro/config";

export default defineConfig({
	site: "https://invoice.twlworks.com",
	output: "static",
	trailingSlash: "ignore",
	// everything stays an external file, so the CSP needs no hashes or 'unsafe-inline'
	build: { inlineStylesheets: "never" },
	vite: { plugins: [tailwindcss()], build: { assetsInlineLimit: 0 } },
});
