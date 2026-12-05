import { createHash } from "node:crypto";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, matchesGlob, posix, relative, sep } from "node:path";
import type { SFTPWrapper } from "ssh2";
import { LOCAL_EXCLUDES, MANIFEST_NAME } from "./config.ts";
import type { DeployConfig } from "./config.ts";
import { listRemote, readFile } from "./sftp.ts";
import type { RemoteFile } from "./sftp.ts";

export interface LocalFile {
	path: string;
	absolute: string;
	size: number;
	sha256: string;
}

export interface Manifest {
	version: 1;
	deployedAt: string;
	commit?: string;
	files: Record<string, { size: number; sha256: string }>;
}

export type Phase = "assets" | "html" | "htaccess";

export interface Upload {
	file: LocalFile;
	reason: "new" | "changed";
	phase: Phase;
}

export interface DeployPlan {
	local: LocalFile[];
	excluded: string[];
	remote: Map<string, RemoteFile>;
	manifest?: Manifest;
	uploads: Upload[];
	unchanged: string[];
	protectedSkipped: string[];
	remoteOnly: string[];
}

const isExcluded = (name: string) =>
	LOCAL_EXCLUDES.some((glob) => matchesGlob(name, glob));

export function listLocal(root: string): {
	files: LocalFile[];
	excluded: string[];
} {
	const files: LocalFile[] = [];
	const excluded: string[] = [];
	const walk = (dir: string) => {
		for (const entry of readdirSync(dir, { withFileTypes: true })) {
			const absolute = join(dir, entry.name);
			const path = relative(root, absolute).split(sep).join("/");
			if (isExcluded(entry.name) || path === MANIFEST_NAME) {
				excluded.push(path);
				continue;
			}
			if (entry.isDirectory()) walk(absolute);
			else if (entry.isFile()) {
				const content = readFileSync(absolute);
				files.push({
					path,
					absolute,
					size: content.length,
					sha256: createHash("sha256").update(content).digest("hex"),
				});
			}
		}
	};
	walk(root);
	files.sort((a, b) => a.path.localeCompare(b.path));
	return { files, excluded };
}

export function phaseOf(path: string): Phase {
	const name = posix.basename(path);
	if (name === ".htaccess") return "htaccess";
	if (name.endsWith(".html") || name.endsWith(".htm")) return "html";
	return "assets";
}

export const PHASE_ORDER: Phase[] = ["assets", "html", "htaccess"];

export function checkBuild(config: DeployConfig): void {
	let ok = false;
	try {
		ok = statSync(join(config.localDir, "index.html")).isFile();
	} catch {
		// handled below
	}
	if (!ok) {
		throw new Error(
			`${config.localDir}/index.html introuvable. Lance d'abord \`pnpm prod\`.`,
		);
	}
}

export async function readManifest(
	sftp: SFTPWrapper,
	config: DeployConfig,
	remote: Map<string, RemoteFile>,
) {
	if (!remote.has(MANIFEST_NAME)) return undefined;
	try {
		return JSON.parse(
			(
				await readFile(sftp, posix.join(config.remoteDir, MANIFEST_NAME))
			).toString(),
		) as Manifest;
	} catch {
		console.warn(
			`⚠ ${MANIFEST_NAME} distant illisible, tous les fichiers existants seront considérés comme modifiés.`,
		);
		return undefined;
	}
}

export async function buildPlan(
	sftp: SFTPWrapper,
	config: DeployConfig,
): Promise<DeployPlan> {
	checkBuild(config);
	const { files: local, excluded } = listLocal(config.localDir);
	const remote = await listRemote(sftp, config.remoteDir);
	const manifest = await readManifest(sftp, config, remote);

	const uploads: Upload[] = [];
	const unchanged: string[] = [];
	const protectedSkipped: string[] = [];

	for (const file of local) {
		const existing = remote.get(file.path);
		if (!existing) {
			uploads.push({ file, reason: "new", phase: phaseOf(file.path) });
			continue;
		}
		if (config.protect.some((glob) => matchesGlob(file.path, glob))) {
			protectedSkipped.push(file.path);
			continue;
		}
		const known = manifest?.files[file.path];
		// unchanged only if we deployed this exact content and nobody touched its size since
		if (known && known.sha256 === file.sha256 && known.size === existing.size)
			unchanged.push(file.path);
		else uploads.push({ file, reason: "changed", phase: phaseOf(file.path) });
	}

	const localPaths = new Set(local.map((f) => f.path));
	const remoteOnly = [...remote.keys()]
		.filter((p) => !localPaths.has(p) && p !== MANIFEST_NAME)
		.sort();

	uploads.sort(
		(a, b) =>
			PHASE_ORDER.indexOf(a.phase) - PHASE_ORDER.indexOf(b.phase) ||
			a.file.path.localeCompare(b.file.path),
	);

	return {
		local,
		excluded,
		remote,
		manifest,
		uploads,
		unchanged,
		protectedSkipped,
		remoteOnly,
	};
}

const kb = (bytes: number) => `${(bytes / 1024).toFixed(1)} Ko`;

export function printPlan(
	plan: DeployPlan,
	config: DeployConfig,
	verbose = false,
): void {
	const total = plan.uploads.reduce((sum, u) => sum + u.file.size, 0);
	const list = (
		title: string,
		items: string[],
		limit = verbose ? Infinity : 15,
	) => {
		console.log(`\n${title} (${items.length})`);
		for (const item of items.slice(0, limit)) console.log(`  ${item}`);
		if (items.length > limit)
			console.log(
				`  … ${items.length - limit} de plus (--verbose pour tout voir)`,
			);
	};

	console.log(
		`\nServeur      : ${config.username}@${config.host}:${config.port}`,
	);
	console.log(`Dossier      : ${config.remoteDir}`);
	console.log(
		`Build local  : ${config.localDir} (${plan.local.length} fichiers)`,
	);
	console.log(
		plan.manifest
			? `Dernier déploiement : ${plan.manifest.deployedAt}${plan.manifest.commit ? ` (${plan.manifest.commit})` : ""}`
			: `Aucun ${MANIFEST_NAME} distant : premier déploiement avec ce script, sauvegarde complète prévue.`,
	);

	const topLevel = [
		...new Set([...plan.remote.keys()].map((p) => p.split("/")[0] ?? p)),
	].sort();
	list("Contenu distant actuel (1er niveau)", topLevel, Infinity);
	if (plan.remote.size > 0 && !plan.remote.has("index.html")) {
		console.log(
			"  ⚠ Pas d'index.html dans ce dossier : vérifie que c'est bien la racine du site.",
		);
	}

	if (plan.excluded.length)
		list("Exclus du build (jamais envoyés)", plan.excluded);
	for (const phase of PHASE_ORDER) {
		const items = plan.uploads
			.filter((u) => u.phase === phase)
			.map(
				(u) =>
					`${u.reason === "new" ? "+" : "~"} ${u.file.path} (${kb(u.file.size)})`,
			);
		if (items.length) list(`À envoyer, étape ${phase}`, items);
	}
	console.log(`\nInchangés : ${plan.unchanged.length}`);
	if (plan.protectedSkipped.length)
		list("Protégés (DEPLOY_PROTECT, non écrasés)", plan.protectedSkipped);
	if (plan.remoteOnly.length)
		list(
			"Présents uniquement sur le serveur (conservés, jamais supprimés)",
			plan.remoteOnly,
		);

	const overwrites = plan.uploads.filter((u) => u.reason === "changed").length;
	console.log(
		`\nRésumé : ${plan.uploads.length} fichier(s) à envoyer (${kb(total)}), dont ${overwrites} écrasement(s) sauvegardé(s) avant envoi. Aucune suppression.`,
	);
}
