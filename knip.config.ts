import type { KnipConfig } from "knip";

const config: KnipConfig = {
	// Only `!` files ship: tests don't.
	project: ["**/*.{ts,vue,css,scss,sass}!", "!tests/**!"],
	entry: [
		// Nuxt Content renders these from markdown, so nothing imports them.
		"app/components/content/**/*.vue!",
		"**/*.config.{ts,mts}",
	],
};

export default config;
