import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { posix } from "node:path";
import { Client } from "ssh2";
import type { FileEntryWithStats, SFTPWrapper, Stats } from "ssh2";
import { getPassword } from "./config.ts";
import type { DeployConfig } from "./config.ts";

export function fingerprintOf(hostKey: Buffer): string {
	return `SHA256:${createHash("sha256").update(hostKey).digest("base64").replace(/=+$/, "")}`;
}

export class FingerprintError extends Error {}

export interface Remote {
	sftp: SFTPWrapper;
	close: () => void;
}

/**
 * Opens an SFTP session. The connection is refused before authentication if the
 * server host key does not match DEPLOY_SFTP_FINGERPRINT, so the password is never
 * sent to an unverified server.
 */
export async function connect(config: DeployConfig): Promise<Remote> {
	let presented = "";
	const auth = config.privateKeyPath
		? { privateKey: readFileSync(config.privateKeyPath) }
		: config.fingerprint
			? { password: await getPassword(config) }
			: {};

	const client = new Client();
	return new Promise((resolvePromise, reject) => {
		client
			.on("ready", () => {
				client.sftp((err, sftp) => {
					if (err) {
						client.end();
						reject(err);
						return;
					}
					resolvePromise({ sftp, close: () => client.end() });
				});
			})
			.on("error", (err) => {
				if (presented && presented !== config.fingerprint) {
					reject(
						new FingerprintError(
							config.fingerprint
								? `Empreinte du serveur inattendue !\n  attendue : ${config.fingerprint}\n  reçue    : ${presented}\nConnexion annulée avant l'envoi du mot de passe.`
								: `DEPLOY_SFTP_FINGERPRINT n'est pas renseignée.\n  Empreinte présentée par ${config.host}:${config.port} : ${presented}\nVérifie-la par un autre canal (voir scripts/deploy/README.md) puis copie-la dans .env.deploy.`,
						),
					);
					return;
				}
				reject(err);
			})
			.connect({
				host: config.host,
				port: config.port,
				username: config.username,
				readyTimeout: 20_000,
				hostVerifier: (key: Buffer) => {
					presented = fingerprintOf(key);
					return (
						Boolean(config.fingerprint) && presented === config.fingerprint
					);
				},
				...auth,
			});
	});
}

export function readdir(
	sftp: SFTPWrapper,
	path: string,
): Promise<FileEntryWithStats[]> {
	return new Promise((res, rej) =>
		sftp.readdir(path, (err, list) => (err ? rej(err) : res(list))),
	);
}

export function stat(
	sftp: SFTPWrapper,
	path: string,
): Promise<Stats | undefined> {
	return new Promise((res, rej) =>
		sftp.stat(path, (err, stats) => {
			if (!err) return res(stats);
			// 2 = SSH_FX_NO_SUCH_FILE
			if ((err as { code?: number }).code === 2) return res(undefined);
			rej(err);
		}),
	);
}

export function mkdir(sftp: SFTPWrapper, path: string): Promise<void> {
	return new Promise((res, rej) =>
		sftp.mkdir(path, { mode: 0o755 }, (err) => (err ? rej(err) : res())),
	);
}

export function fastGet(
	sftp: SFTPWrapper,
	remote: string,
	local: string,
): Promise<void> {
	return new Promise((res, rej) =>
		sftp.fastGet(remote, local, (err) => (err ? rej(err) : res())),
	);
}

export function fastPut(
	sftp: SFTPWrapper,
	local: string,
	remote: string,
): Promise<void> {
	return new Promise((res, rej) =>
		sftp.fastPut(local, remote, { mode: 0o644 }, (err) =>
			err ? rej(err) : res(),
		),
	);
}

export function unlink(sftp: SFTPWrapper, path: string): Promise<void> {
	return new Promise((res, rej) =>
		sftp.unlink(path, (err) => (err ? rej(err) : res())),
	);
}

export function posixRename(
	sftp: SFTPWrapper,
	from: string,
	to: string,
): Promise<void> {
	return new Promise((res, rej) =>
		sftp.ext_openssh_rename(from, to, (err) => (err ? rej(err) : res())),
	);
}

export function readFile(sftp: SFTPWrapper, path: string): Promise<Buffer> {
	return new Promise((res, rej) =>
		sftp.readFile(path, (err, data) => (err ? rej(err) : res(data))),
	);
}

export function writeFile(
	sftp: SFTPWrapper,
	path: string,
	data: string,
): Promise<void> {
	return new Promise((res, rej) =>
		sftp.writeFile(path, data, { mode: 0o644 }, (err) =>
			err ? rej(err) : res(),
		),
	);
}

export interface RemoteFile {
	size: number;
	mtime: number;
}

/** Recursive listing of regular files below `root`, keyed by posix path relative to root. */
export async function listRemote(
	sftp: SFTPWrapper,
	root: string,
): Promise<Map<string, RemoteFile>> {
	const files = new Map<string, RemoteFile>();
	const walk = async (dir: string) => {
		for (const entry of await readdir(sftp, dir)) {
			const full = posix.join(dir, entry.filename);
			const rel = posix.relative(root, full);
			if (entry.attrs.isDirectory()) await walk(full);
			else if (entry.attrs.isFile())
				files.set(rel, { size: entry.attrs.size, mtime: entry.attrs.mtime });
		}
	};
	await walk(root);
	return files;
}
