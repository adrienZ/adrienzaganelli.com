import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { resolve } from "node:path";
import { createInterface } from "node:readline";

export interface DeployConfig {
	host: string;
	port: number;
	username: string;
	/** OpenSSH style "SHA256:xxxx" fingerprint of the server host key. Empty until verified. */
	fingerprint: string;
	/** Absolute remote folder that serves the site (the one.com web root). */
	remoteDir: string;
	/** Public HTTPS url used for the smoke checks. */
	siteUrl: string;
	/** Optional private key path, password auth otherwise. */
	privateKeyPath?: string;
	keychainService: string;
	/** Globs (relative to remoteDir) that are never overwritten even if the build contains them. */
	protect: string[];
	localDir: string;
	backupDir: string;
	concurrency: number;
}

export const ENV_FILE = ".env.deploy";

/** Files never uploaded even if present in the build output. */
export const LOCAL_EXCLUDES = [
	".DS_Store",
	"Thumbs.db",
	"desktop.ini",
	"._*",
	"*.deploy-tmp",
];

/** Remote file holding the hashes of the last deployment. */
export const MANIFEST_NAME = ".deploy-manifest.json";

function env(name: string, fallback?: string): string {
	const value = process.env[name]?.trim();
	if (value) return value;
	if (fallback !== undefined) return fallback;
	throw new Error(
		`Variable ${name} manquante. Copie .env.deploy.example vers ${ENV_FILE} et remplis-la (voir scripts/deploy/README.md).`,
	);
}

export function loadConfig(): DeployConfig {
	const envPath = resolve(ENV_FILE);
	if (existsSync(envPath)) process.loadEnvFile(envPath);

	const remoteDir = env("DEPLOY_REMOTE_DIR").replace(/\/+$/, "") || "/";
	if (!remoteDir.startsWith("/")) {
		throw new Error(
			`DEPLOY_REMOTE_DIR doit être un chemin absolu (reçu "${remoteDir}").`,
		);
	}

	const siteUrl = env("DEPLOY_SITE_URL", "https://adrienzaganelli.com").replace(
		/\/+$/,
		"",
	);
	if (!siteUrl.startsWith("https://")) {
		throw new Error("DEPLOY_SITE_URL doit commencer par https://");
	}

	const protect = env("DEPLOY_PROTECT", "")
		.split(",")
		.map((glob) => glob.trim())
		.filter(Boolean);

	return {
		host: env("DEPLOY_SFTP_HOST"),
		port: Number(env("DEPLOY_SFTP_PORT", "22")),
		username: env("DEPLOY_SFTP_USER"),
		fingerprint: env("DEPLOY_SFTP_FINGERPRINT", ""),
		remoteDir,
		siteUrl,
		privateKeyPath:
			env("DEPLOY_SFTP_PRIVATE_KEY", "").replace(/^~(?=\/)/, homedir()) ||
			undefined,
		keychainService: env("DEPLOY_KEYCHAIN_SERVICE", "adrienzaganelli.com-sftp"),
		protect,
		localDir: resolve(env("DEPLOY_LOCAL_DIR", ".output/public")),
		backupDir: resolve(env("DEPLOY_BACKUP_DIR", ".deploy-backups")),
		concurrency: Math.max(1, Number(env("DEPLOY_CONCURRENCY", "4"))),
	};
}

/**
 * Password lookup order: DEPLOY_SFTP_PASSWORD env var, then macOS Keychain, then an interactive prompt.
 * The password is never written to disk by these scripts.
 */
export async function getPassword(config: DeployConfig): Promise<string> {
	const fromEnv = process.env.DEPLOY_SFTP_PASSWORD;
	if (fromEnv) return fromEnv;

	if (process.platform === "darwin") {
		try {
			const out = execFileSync(
				"security",
				[
					"find-generic-password",
					"-s",
					config.keychainService,
					"-a",
					config.username,
					"-w",
				],
				{ encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] },
			);
			const password = out.replace(/\n$/, "");
			if (password) return password;
		} catch {
			console.log(
				`(Aucun mot de passe dans le Trousseau pour service="${config.keychainService}" compte="${config.username}", saisie manuelle.)`,
			);
		}
	}

	return promptHidden(
		`Mot de passe SFTP pour ${config.username}@${config.host} : `,
	);
}

export function promptHidden(question: string): Promise<string> {
	if (!process.stdin.isTTY) {
		return Promise.reject(
			new Error("Pas de terminal interactif pour saisir le mot de passe."),
		);
	}
	return new Promise((resolvePromise) => {
		const rl = createInterface({
			input: process.stdin,
			output: process.stdout,
			terminal: true,
		});
		// mute echo of typed characters
		const output = rl as unknown as { _writeToOutput: (s: string) => void };
		output._writeToOutput = (s: string) => {
			if (s.startsWith(question)) process.stdout.write(question);
		};
		rl.question(question, (answer) => {
			rl.close();
			process.stdout.write("\n");
			resolvePromise(answer);
		});
	});
}

export function prompt(question: string): Promise<string> {
	return new Promise((resolvePromise) => {
		const rl = createInterface({
			input: process.stdin,
			output: process.stdout,
		});
		rl.question(question, (answer) => {
			rl.close();
			resolvePromise(answer.trim());
		});
	});
}
