# Déploiement SFTP vers one.com

Ces scripts envoient le site statique (`.output/public/`, produit par `pnpm prod`) vers l'hébergement one.com en SFTP. Ils tournent sur le Mac, à la main.

```sh
pnpm prod              # build statique dans .output/public
pnpm deploy:plan       # lecture seule : ce qui serait envoyé
pnpm deploy:apply      # sauvegarde, envoi, vérifications HTTPS
pnpm deploy:check      # vérifications HTTPS seules
pnpm deploy:restore .deploy-backups/<horodatage>   # retour arrière
```

## Garanties

- **SFTP uniquement**, jamais de FTP en clair.
- **Empreinte du serveur vérifiée** avant l'envoi du mot de passe. Si elle ne correspond pas à `DEPLOY_SFTP_FINGERPRINT`, la connexion est coupée.
- **Aucun secret dans Git** : `.env.deploy` est ignoré, et le mot de passe vient du Trousseau macOS (ou d'une saisie masquée).
- **Sauvegarde avant écriture** dans `.deploy-backups/<horodatage>/` (ignoré par Git). Au premier déploiement, tout le dossier distant est sauvegardé. Ensuite, seuls les fichiers qui vont être écrasés le sont (ou tout avec `--full-backup`).
- **Ordre d'envoi** : assets (JS, CSS, images, `feed.xml`…) puis pages HTML, puis `.htaccess`. Les pages ne pointent donc jamais vers un asset absent. Chaque fichier est écrit sous un nom temporaire puis renommé (si le serveur gère `posix-rename`).
- **Aucune suppression** : les fichiers présents uniquement sur le serveur sont listés et conservés.
- **Fichiers exclus** : `.DS_Store`, `._*`, `Thumbs.db`, `desktop.ini`.
- **Confirmation** : `deploy:apply` demande de taper `deploy` (sauf `--yes`).

Pour savoir ce qui a changé, le script dépose `.deploy-manifest.json` à la racine distante (empreintes SHA-256 des fichiers envoyés, rien de secret). Un fichier dont la taille a changé sur le serveur depuis le dernier déploiement est considéré comme modifié et sera renvoyé, après sauvegarde.

## Configuration (une seule fois)

### 1. Infos de connexion dans le panneau one.com

Panneau de contrôle → **Paramètres avancés** → **SSH & SFTP** ([aide one.com](https://help.one.com/hc/fr/articles/115005585689-Utilisation-du-SFTP)). Cette page affiche l'**hôte**, le **port** et l'**identifiant** propres au domaine.

Si aucun mot de passe SFTP n'existe encore, clique sur **Envoyer** sous « Administration SSH et SFTP ». Un e-mail « Change SSH/SFTP password » arrive, avec un lien **Reset password** ([aide](https://help.one.com/hc/en-us/articles/115005593765)).

```sh
cp .env.deploy.example .env.deploy
# remplir DEPLOY_SFTP_HOST, DEPLOY_SFTP_PORT, DEPLOY_SFTP_USER
```

### 2. Mot de passe dans le Trousseau

```sh
security add-generic-password -s adrienzaganelli.com-sftp -a <identifiant SFTP> -w
# le mot de passe est demandé de façon masquée
```

Sans Trousseau, il est demandé à chaque lancement. `DEPLOY_SFTP_PASSWORD` en variable d'environnement fonctionne aussi, mais évite de le laisser dans l'historique du shell.

### 3. Empreinte du serveur

Laisse `DEPLOY_SFTP_FINGERPRINT` vide et lance `pnpm deploy:plan`. Le script s'arrête **avant** d'envoyer le mot de passe et affiche l'empreinte présentée, par exemple `SHA256:AbC…`.

Compare-la par un autre canal avant de la copier dans `.env.deploy` :

```sh
ssh-keyscan -p 22 <hôte> 2>/dev/null | ssh-keygen -lf -
```

L'idéal est de la confirmer aussi depuis un autre réseau (partage de connexion du téléphone), ou de la demander au support one.com. Le panneau ne l'affiche pas. Si elle change un jour sans explication, ne la remplace pas sans vérifier.

### 4. Dossier distant

Après connexion SFTP, one.com place l'utilisateur dans le dossier public du site (`/www`, aussi appelé `httpd.www` selon les docs). Le dossier `httpd.private` n'est pas public.

Renseigne `DEPLOY_REMOTE_DIR` (chemin absolu), puis lance `pnpm deploy:plan`. Il liste le premier niveau du dossier distant et prévient s'il n'y a pas d'`index.html`. Vérifie que c'est bien le site en ligne avant tout `apply`. La dernière vérification de `deploy:apply` contrôle aussi que l'accueil en ligne référence bien les assets du build local, ce qui détecte un mauvais dossier.

### Fichiers à protéger

`DEPLOY_PROTECT` (globs séparés par des virgules, relatifs au dossier distant) liste des fichiers qui existent sur le serveur et ne doivent jamais être écrasés, même si le build en contient une version.

## Vérifications après envoi

`deploy:apply` (et `deploy:check`) contrôlent en HTTPS :

- l'accueil `/`, `/tech-gems`, `/feed.xml` (contient `<rss`) et `/.well-known/atproto-did` ;
- un asset `/_nuxt/…` référencé par l'accueil ;
- que l'accueil en ligne correspond au build local ;
- la redirection HTTP → HTTPS du `.htaccess`.

En cas d'échec, la commande sort en erreur. Le retour arrière se fait avec `pnpm deploy:restore <dossier de sauvegarde>`. Il renvoie les fichiers sauvegardés et liste ceux créés par le déploiement, qu'il ne supprime pas.

## rsync

La doc one.com indique que `rsync` est disponible avec SSH sur les forfaits qui l'incluent. Ces scripts n'en dépendent pas : SFTP marche sur tous les forfaits, et le site est assez petit pour que l'envoi différentiel par empreintes suffise.
