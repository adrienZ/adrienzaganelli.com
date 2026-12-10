import type { KnipConfig } from "knip";

const config: KnipConfig = {
	// Only `!` files ship: tests don't.
	project: ["**/*.{ts,vue,css,scss,sass}!", "!tests/**!"],
	entry: [
		// Nuxt Content renders these from markdown, so nothing imports them.
		"app/components/content/**/*.vue!",
		"**/*.config.{ts,mts}",
	],
	ignoreIssues: {
		// `nitropack/runtime` comes from a Nuxt alias that knip only reads outside --production;
		// nuxt/server has no cached handlers to import instead.
		"server/api/prerender/*.ts": ["unlisted"],
	},
};

export default config;
