/**
 * Déploiement SFTP du build statique (.output/public) vers one.com.
 *
 *   pnpm deploy:plan            lecture seule : liste le serveur et montre ce qui serait envoyé
 *   pnpm deploy:apply           sauvegarde, envoi (assets → html → .htaccess), vérifications HTTPS
 *   pnpm deploy:check           vérifications HTTPS seules
 *   pnpm deploy:restore <dir>   renvoie les fichiers d'une sauvegarde de .deploy-backups/
 *
 * Voir scripts/deploy/README.md.
 */
import { existsSync, readFileSync } from "node:fs";
import { join, posix } from "node:path";
import { backup, upload, writeManifest } from "./apply.ts";
import type { BackupInfo } from "./apply.ts";
import { loadConfig, prompt } from "./config.ts";
import { buildPlan, printPlan } from "./plan.ts";
import { connect, fastPut, FingerprintError } from "./sftp.ts";
import { smokeChecks } from "./smoke.ts";

const [command, ...args] = process.argv.slice(2);
const flags = new Set(args.filter((a) => a.startsWith("--")));
const positional = args.filter((a) => !a.startsWith("--"));

async function plan() {
	const config = loadConfig();
	const remote = await connect(config);
	try {
		printPlan(
			await buildPlan(remote.sftp, config),
			config,
			flags.has("--verbose"),
		);
		console.log(
			"\nLecture seule : rien n'a été modifié. Lance `pnpm deploy:apply` pour déployer.",
		);
	} finally {
		remote.close();
	}
}

async function apply() {
	const config = loadConfig();
	const remote = await connect(config);
	try {
		const deployPlan = await buildPlan(remote.sftp, config);
		printPlan(deployPlan, config, flags.has("--verbose"));
		if (!deployPlan.uploads.length) {
			console.log("\nRien à envoyer.");
		} else {
			if (!flags.has("--yes")) {
				const answer = await prompt(
					`\nTape "deploy" pour envoyer vers ${config.host}:${config.remoteDir} : `,
				);
				if (answer !== "deploy") {
					console.log("Annulé, rien n'a été modifié.");
					return;
				}
			}
			const full = flags.has("--full-backup") || !deployPlan.manifest;
			const backupDir = await backup(remote.sftp, config, deployPlan, full);
			await upload(remote.sftp, config, deployPlan);
			await writeManifest(remote.sftp, config, deployPlan);
			console.log(
				`\nDéploiement terminé. Pour revenir en arrière : pnpm deploy:restore ${backupDir}`,
			);
		}
	} finally {
		remote.close();
	}
	if (!flags.has("--no-check") && !(await smokeChecks(config)))
		process.exitCode = 1;
}

async function check() {
	if (!(await smokeChecks(loadConfig()))) process.exitCode = 1;
}

async function restore() {
	const dir = positional[0];
	if (!dir || !existsSync(join(dir, "backup.json"))) {
		throw new Error("Usage : pnpm deploy:restore .deploy-backups/<horodatage>");
	}
	const info = JSON.parse(
		readFileSync(join(dir, "backup.json"), "utf8"),
	) as BackupInfo;
	const config = loadConfig();
	if (info.host !== config.host || info.remoteDir !== config.remoteDir) {
		throw new Error(
			`Cette sauvegarde vient de ${info.host}:${info.remoteDir}, pas de ${config.host}:${config.remoteDir}.`,
		);
	}
	console.log(
		`Restauration de ${info.saved.length} fichier(s) sauvegardé(s) le ${info.createdAt}.`,
	);
	if (
		!flags.has("--yes") &&
		(await prompt('Tape "restore" pour confirmer : ')) !== "restore"
	) {
		console.log("Annulé.");
		return;
	}
	const remote = await connect(config);
	try {
		for (const rel of info.saved) {
			await fastPut(
				remote.sftp,
				join(dir, "files", ...rel.split("/")),
				posix.join(config.remoteDir, rel),
			);
		}
	} finally {
		remote.close();
	}
	console.log("Fichiers restaurés.");
	if (info.created.length) {
		console.log(
			`\n${info.created.length} fichier(s) avaient été créés par ce déploiement. Ils ne sont pas supprimés automatiquement ; liste dans ${join(dir, "backup.json")} (clé "created").`,
		);
	}
}

const commands: Record<string, () => Promise<void>> = {
	plan,
	apply,
	check,
	restore,
};

const run = command ? commands[command] : undefined;
if (!run) {
	console.error(
		"Usage : node scripts/deploy/deploy.ts <plan|apply|check|restore> [--verbose] [--yes] [--full-backup] [--no-check]",
	);
	process.exit(1);
}

run().catch((err: unknown) => {
	console.error(
		`\n✗ ${err instanceof FingerprintError ? "" : "Erreur : "}${(err as Error).message}`,
	);
	process.exit(1);
});
