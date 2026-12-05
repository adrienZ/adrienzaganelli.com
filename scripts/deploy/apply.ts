import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join, posix } from "node:path";
import type { SFTPWrapper } from "ssh2";
import { MANIFEST_NAME } from "./config.ts";
import type { DeployConfig } from "./config.ts";
import { PHASE_ORDER } from "./plan.ts";
import type { DeployPlan, Manifest, Upload } from "./plan.ts";
import {
	fastGet,
	fastPut,
	mkdir,
	posixRename,
	stat,
	unlink,
	writeFile,
} from "./sftp.ts";

export interface BackupInfo {
	createdAt: string;
	host: string;
	remoteDir: string;
	full: boolean;
	/** remote files saved in files/ before being overwritten (or all files for a full backup) */
	saved: string[];
	/** files that did not exist before this deployment */
	created: string[];
}

async function pool<T>(
	items: T[],
	size: number,
	worker: (item: T) => Promise<void>,
): Promise<void> {
	let index = 0;
	const run = async () => {
		while (index < items.length) await worker(items[index++] as T);
	};
	await Promise.all(Array.from({ length: Math.min(size, items.length) }, run));
}

/** Downloads remote files into .deploy-backups/<timestamp>/files before anything is written. */
export async function backup(
	sftp: SFTPWrapper,
	config: DeployConfig,
	plan: DeployPlan,
	full: boolean,
): Promise<string> {
	const createdAt = new Date().toISOString();
	const dir = join(config.backupDir, createdAt.replace(/[:.]/g, "-"));
	const toSave = full
		? [...plan.remote.keys()]
		: [
				...plan.uploads
					.filter((u) => u.reason === "changed")
					.map((u) => u.file.path),
				MANIFEST_NAME,
			].filter((p) => plan.remote.has(p));

	console.log(
		`\nSauvegarde de ${toSave.length} fichier(s) distant(s) dans ${dir}`,
	);
	let done = 0;
	await pool(toSave, config.concurrency, async (rel) => {
		const local = join(dir, "files", ...rel.split("/"));
		mkdirSync(dirname(local), { recursive: true });
		await fastGet(sftp, posix.join(config.remoteDir, rel), local);
		done++;
		if (done % 50 === 0) console.log(`  ${done}/${toSave.length}`);
	});

	const info: BackupInfo = {
		createdAt,
		host: config.host,
		remoteDir: config.remoteDir,
		full,
		saved: toSave.sort(),
		created: plan.uploads
			.filter((u) => u.reason === "new")
			.map((u) => u.file.path),
	};
	mkdirSync(dir, { recursive: true });
	writeFileSync(
		join(dir, "backup.json"),
		`${JSON.stringify(info, null, "\t")}\n`,
	);
	console.log("  Sauvegarde terminée.");
	return dir;
}

async function ensureDirs(
	sftp: SFTPWrapper,
	config: DeployConfig,
	uploads: Upload[],
): Promise<void> {
	const dirs = new Set<string>();
	for (const u of uploads) {
		let dir = posix.dirname(u.file.path);
		while (dir !== ".") {
			dirs.add(dir);
			dir = posix.dirname(dir);
		}
	}
	for (const dir of [...dirs].sort(
		(a, b) => a.split("/").length - b.split("/").length,
	)) {
		const full = posix.join(config.remoteDir, dir);
		const existing = await stat(sftp, full);
		if (!existing) await mkdir(sftp, full);
		else if (!existing.isDirectory())
			throw new Error(`${full} existe et n'est pas un dossier.`);
	}
}

export async function upload(
	sftp: SFTPWrapper,
	config: DeployConfig,
	plan: DeployPlan,
): Promise<void> {
	await ensureDirs(sftp, config, plan.uploads);

	// Upload to a temp name then atomically rename when the server supports posix-rename,
	// so visitors never get a half-written file. Falls back to a direct write otherwise.
	let atomic = true;
	const put = async (u: Upload) => {
		const target = posix.join(config.remoteDir, u.file.path);
		if (atomic) {
			const tmp = posix.join(
				posix.dirname(target),
				`.${posix.basename(target)}.deploy-tmp`,
			);
			await fastPut(sftp, u.file.absolute, tmp);
			try {
				await posixRename(sftp, tmp, target);
				return;
			} catch {
				atomic = false;
				console.log(
					"  (posix-rename non supporté, écriture directe des fichiers)",
				);
				await unlink(sftp, tmp).catch(() => {});
			}
		}
		await fastPut(sftp, u.file.absolute, target);
	};

	for (const phase of PHASE_ORDER) {
		const items = plan.uploads.filter((u) => u.phase === phase);
		if (!items.length) continue;
		console.log(`\nEnvoi étape ${phase} : ${items.length} fichier(s)`);
		let done = 0;
		// .htaccess and html are few: send them one by one, assets in parallel
		await pool(
			items,
			phase === "assets" ? config.concurrency : 1,
			async (u) => {
				await put(u);
				done++;
				if (phase !== "assets" || done % 25 === 0 || done === items.length) {
					console.log(
						`  ${done}/${items.length} ${phase === "assets" ? "" : u.file.path}`,
					);
				}
			},
		);
	}
}

export async function writeManifest(
	sftp: SFTPWrapper,
	config: DeployConfig,
	plan: DeployPlan,
): Promise<void> {
	let commit: string | undefined;
	try {
		commit = execFileSync("git", ["rev-parse", "--short", "HEAD"], {
			encoding: "utf8",
		}).trim();
	} catch {
		commit = undefined;
	}
	const manifest: Manifest = {
		version: 1,
		deployedAt: new Date().toISOString(),
		commit,
		files: Object.fromEntries(
			plan.local
				.filter((f) => !plan.protectedSkipped.includes(f.path))
				.map((f) => [f.path, { size: f.size, sha256: f.sha256 }]),
		),
	};
	await writeFile(
		sftp,
		posix.join(config.remoteDir, MANIFEST_NAME),
		`${JSON.stringify(manifest)}\n`,
	);
}
