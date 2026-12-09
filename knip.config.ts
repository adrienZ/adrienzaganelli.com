import type { KnipConfig } from "knip";

const config: KnipConfig = {
	// Only `!` files ship: tests don't.
	project: ["**/*.{ts,vue,css,scss,sass}!", "!tests/**!"],
	entry: [
		// Nuxt Content renders these from markdown, so nothing imports them.
		"app/components/content/**/*.vue!",
		// Loaded by @nuxtjs/tailwindcss through `tailwindcss.configPath` in nuxt.config.ts.
		"app/config/tailwind.config.ts!",
		"content.config.ts!",
		"golar.config.mts",
	],
	ignore: [
		// Dev helper, dropped into a page by hand to tweak the theme colors.
		"app/components/dev/ColorSchema.vue",
	],
	ignoreDependencies: [
		// Peer dependencies of vite-plugin-vue-devtools and @unhead/bundler, pulled in by @nuxt/devtools.
		"@vitejs/devtools",
		"@vitejs/devtools-kit",
	],
	ignoreIssues: {
		// `nitropack/runtime` comes from a Nuxt alias that knip only reads outside --production;
		// nuxt/server has no cached handlers to import instead.
		"server/api/prerender/*.ts": ["unlisted"],
	},
};

export default config;
