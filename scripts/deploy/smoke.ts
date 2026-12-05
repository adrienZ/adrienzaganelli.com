import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { DeployConfig } from "./config.ts";

interface Check {
	name: string;
	run: () => Promise<string | undefined>;
}

const firstNuxtAsset = (html: string) =>
	html.match(/\/_nuxt\/[\w.-]+\.(?:js|css)/)?.[0];

// redirects are followed (Apache adds a trailing slash to /tech-gems), except where init says otherwise
async function get(url: string, init?: RequestInit) {
	const res = await fetch(url, {
		signal: AbortSignal.timeout(15_000),
		...init,
	});
	return { res, body: init?.method === "HEAD" ? "" : await res.text() };
}

/** HTTPS checks against the live site. Returns false if any check failed. */
export async function smokeChecks(config: DeployConfig): Promise<boolean> {
	const base = config.siteUrl;
	let localHome = "";
	try {
		localHome = readFileSync(join(config.localDir, "index.html"), "utf8");
	} catch {
		// no local build, the "same build" check is skipped
	}
	let liveHome = "";
	const expect200 = async (path: string, contains?: string) => {
		const { res, body } = await get(`${base}${path}`);
		if (res.status !== 200) return `HTTP ${res.status}`;
		if (contains && !body.includes(contains))
			return `ne contient pas "${contains}"`;
		if (path === "/") liveHome = body;
		return undefined;
	};

	const checks: Check[] = [
		{ name: "Accueil /", run: () => expect200("/", "</html>") },
		{
			name: "Tech Gems /tech-gems",
			run: () => expect200("/tech-gems", "</html>"),
		},
		{ name: "Flux /feed.xml", run: () => expect200("/feed.xml", "<rss") },
		{
			name: "/.well-known/atproto-did",
			run: () => expect200("/.well-known/atproto-did", "did:"),
		},
		{
			name: "Asset /_nuxt de l'accueil",
			run: async () => {
				const asset = firstNuxtAsset(liveHome);
				if (!asset) return "aucun asset /_nuxt/ trouvé dans l'accueil";
				const { res } = await get(`${base}${asset}`, { method: "HEAD" });
				return res.status === 200 ? undefined : `${asset} → HTTP ${res.status}`;
			},
		},
		{
			name: "L'accueil en ligne correspond au build local",
			run: async () => {
				if (!localHome) return undefined;
				const expected = firstNuxtAsset(localHome);
				return expected && liveHome.includes(expected)
					? undefined
					: `l'accueil en ligne ne référence pas ${expected} (mauvais dossier distant ou cache ?)`;
			},
		},
		{
			name: "Redirection HTTP → HTTPS",
			run: async () => {
				const { res } = await get(base.replace(/^https:/, "http:"), {
					redirect: "manual",
				});
				const location = res.headers.get("location") ?? "";
				return res.status >= 300 &&
					res.status < 400 &&
					location.startsWith("https://")
					? undefined
					: `HTTP ${res.status} ${location}`;
			},
		},
	];

	console.log(`\nVérifications sur ${base}`);
	let ok = true;
	for (const check of checks) {
		let error: string | undefined;
		try {
			error = await check.run();
		} catch (err) {
			error = (err as Error).message;
		}
		console.log(
			`  ${error ? "✗" : "✓"} ${check.name}${error ? ` : ${error}` : ""}`,
		);
		if (error) ok = false;
	}
	return ok;
}
