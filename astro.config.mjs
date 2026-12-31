// @ts-check
import vercel from "@astrojs/vercel";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "astro/config";

export default defineConfig({
	site: "https://invoice.twlworks.com",
	output: "static",
	// for one page: src/pages/suggest.astro runs on the server, everything else is a plain file
	adapter: vercel(),
	trailingSlash: "ignore",
	// everything stays an external file, so the CSP needs no hashes or 'unsafe-inline'
	build: { inlineStylesheets: "never" },
	vite: { plugins: [tailwindcss()], build: { assetsInlineLimit: 0 } },
});
