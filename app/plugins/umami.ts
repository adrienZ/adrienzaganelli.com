// Loads the official Umami tracker from the self-hosted instance.
// Rendered into the prerendered HTML so the first page view is tracked without hydration.
// Options: https://umami.is/docs/tracker-configuration
export default defineNuxtPlugin(() => {
	const { umamiHost, umamiId } = useRuntimeConfig().public;

	if (!umamiHost || !umamiId) {
		return;
	}

	useHead({
		script: [
			...(import.meta.dev
				? [
						{
							innerHTML: `window.umamiConfig = { beforeSend: (type, payload) => { console.debug("[umami]", type, payload); } };`,
						},
					]
				: []),
			{
				src: new URL("/script.js", umamiHost).href,
				defer: true,
				"data-website-id": umamiId,
				// Core Web Vitals (LCP, INP, CLS, FCP, TTFB), Umami >= 3.1
				"data-performance": "true",
				// track visitors even when their browser sends Do Not Track
				"data-do-not-track": "false",
				// uncomment to only track production: skips localhost, preprod and deploy previews
				// "data-domains": "adrienzaganelli.com",
			},
		],
	});
});
