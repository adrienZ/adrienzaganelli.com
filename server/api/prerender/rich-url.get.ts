import getLinkPreview from "@nzambello/link-previewer";
import { defineCachedHandler } from "nitro/cache";
import { createError } from "nuxt/server";

// cache url to speed up build and avoid spam of sources
export default defineCachedHandler(
	async (event) => {
		const url = event.url.searchParams.get("url");

		if (!url) {
			throw createError({
				statusCode: 403,
			});
		}

		// @ts-expect-error no idea why import is global
		const parse: typeof getLinkPreview = getLinkPreview.default;

		try {
			return await parse(url, {
				followRedirects: true,
			});
		} catch (error) {
			console.warn(`[rich-url] failed to preview ${url}`, error);
			return null;
		}
	},
	{
		maxAge: 60 * 60 * 24 * 7 * 8 /* 8 weeks */,
		name: "rich-links",
		// Nitro v3 strips query params from cached handlers unless they are allowed
		allowQuery: ["url"],
		shouldBypassCache: () => false,
	},
);
