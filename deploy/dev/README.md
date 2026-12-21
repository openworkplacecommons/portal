# Dev environment: dev.openworkplacecommons.org

The dev site runs on the Contabo dev VPS behind the shared front door in
`thilina227/contabo-vps-infra`, which owns ports 80/443, TLS and the hostname
route to `127.0.0.1:18120`. Everything behind that port lives here.

```text
client ─TLS─▶ host Nginx (contabo-vps-infra) ─▶ 127.0.0.1:18120
                 web (nginx:alpine) ── auth_request ──▶ gate (services/gate)
                  │ serves /srv/owc-dev/current            │ /admin/, sign-in, settings.json
```

- **Private mode** (default on): only a signed-in admin sees the site. Visitors
  are sent to `/admin/` to sign in. The switch is on the admin page.
- **Always on for dev:** `X-Robots-Tag: noindex, nofollow, noarchive` and a
  `robots.txt` that disallows everything.
- **Fail closed:** if the gate is down, site pages return 500 instead of being
  served.
- **Deploys:** every push to the `dev` branch builds the site in GitHub Actions
  (`.github/workflows/deploy-dev.yml`) and uploads it over SSH as `owc-deploy`.
  That key can only run `owc-receive`, which unpacks a new release and switches
  the `current` symlink. It cannot get a shell, touch Docker or change the gate.

| Item                | Value                                                                                   |
| ------------------- | --------------------------------------------------------------------------------------- |
| Loopback port       | `127.0.0.1:18120`                                                                       |
| Front-door bridge   | `owc_dev_frontdoor`, `172.31.252.32/29`, gateway `172.31.252.33`                        |
| Releases            | `/srv/owc-dev/releases/<timestamp>`, newest five kept, `/srv/owc-dev/current` symlink   |
| Admin password hash | `/etc/owc-dev/admin-password-hash` (root-owned, mode 0644 so the container can read it) |
| Gate data           | Docker volume `owc-dev_gate-data` (`settings.json`, `session-secret`)                   |

## One-time VPS setup (operator)

Run as the operator account with sudo.

1. **Deploy user and release tree.**

   ```sh
   sudo adduser --system --group --shell /bin/sh --home /var/lib/owc-deploy owc-deploy
   sudo install -d -o owc-deploy -g owc-deploy -m 0755 /srv/owc-dev /srv/owc-dev/releases
   ```

2. **Upload script.** From a checkout of this repository on the VPS (for
   example `/opt/owc-portal`, cloned read-only over HTTPS since the repo is public):

   ```sh
   sudo install -o root -g root -m 0755 deploy/dev/owc-receive /usr/local/bin/owc-receive
   ```

3. **Deploy key.** Generate it anywhere safe, never on a shared machine:

   ```sh
   ssh-keygen -t ed25519 -N '' -C owc-portal-dev -f owc_dev
   ```

   Put the public key on the VPS, forced to the upload script:

   ```sh
   sudo install -d -o owc-deploy -g owc-deploy -m 0700 /var/lib/owc-deploy/.ssh
   echo "command=\"/usr/local/bin/owc-receive\",restrict $(cat owc_dev.pub)" \
     | sudo tee /var/lib/owc-deploy/.ssh/authorized_keys >/dev/null
   sudo chown owc-deploy:owc-deploy /var/lib/owc-deploy/.ssh/authorized_keys
   sudo chmod 0600 /var/lib/owc-deploy/.ssh/authorized_keys
   ```

   If `sshd_config` uses `AllowUsers` or `AllowGroups`, add `owc-deploy`.

4. **GitHub.** In the portal repo settings, create the environment `dev`, limit
   its deployment branches to `dev`, and add the secrets:
   - `DEV_SSH_KEY`: contents of `owc_dev` (the private key). Then delete the local copy.
   - `DEV_SSH_KNOWN_HOSTS`: output of `ssh-keyscan -t ed25519 <vps address>`,
     checked against `sudo ssh-keygen -lf /etc/ssh/ssh_host_ed25519_key.pub` on the VPS.
   - `DEV_SSH_HOST`: the VPS address.

   Protect the `dev` branch too (require CI, restrict who can push): anything
   that lands on it is deployed.

5. **Admin password.**

   ```sh
   cd /opt/owc-portal/deploy/dev
   sudo install -d -m 0755 /etc/owc-dev
   docker compose build gate
   docker compose run --rm -T --no-deps gate node src/hash-password.ts < /dev/tty \
     | sudo tee /etc/owc-dev/admin-password-hash >/dev/null
   sudo chmod 0644 /etc/owc-dev/admin-password-hash
   ```

   To change the password later, run the same command. No restart is needed.

6. **Start the stack**, then push to `dev` (or run the workflow by hand) for
   the first release:

   ```sh
   docker compose up -d --build
   curl -sI -H 'Host: dev.openworkplacecommons.org' http://127.0.0.1:18120/admin/
   ```

   Until the first release exists, site pages return 404 once you sign in.
   The front-door vhost (in contabo-vps-infra) can then be switched to HTTPS.

## Updating the gate or Nginx config

The deploy key ships only the static site. After changing `services/gate/` or
this folder, update the VPS checkout and run
`docker compose up -d --build` as the operator.

## Rollback

Point `current` at an earlier release:

```sh
ls /srv/owc-dev/releases
sudo -u owc-deploy ln -sfn releases/<older> /srv/owc-dev/current.next
sudo -u owc-deploy mv -T /srv/owc-dev/current.next /srv/owc-dev/current
```
