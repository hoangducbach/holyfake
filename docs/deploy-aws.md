# Deploy to AWS

One EC2 instance runs the whole stack with Docker Compose. Caddy sits in front and serves HTTPS. This fits a hackathon demo: one machine, one command, about 35 USD a month.

```
internet ──443──▶ Caddy ──▶ web  (site)
                        └─▶ api  (api host) ──▶ Postgres
                            resolver ──▶ CoinGecko, Solana devnet
```

## What you need

- An AWS account.
- Your local `.env` (it has the CoinGecko key and the Solana key).
- Optional: a domain. Without one, `sslip.io` gives you host names from the server's IP.

## 1. Launch the instance

In the EC2 console, **Launch instance**:

| Setting | Value |
|---|---|
| Image | Ubuntu Server 24.04 LTS, 64-bit x86 |
| Type | `t3.medium` (2 vCPU, 4 GB). `t3.small` works but builds slowly |
| Key pair | create one and keep the `.pem` file |
| Storage | 30 GB gp3 |
| Security group | inbound 22 from **My IP**; 80 and 443 from anywhere |

Then **Elastic IPs → Allocate → Associate** with the instance, so the address survives a restart.

## 2. Pick the host names
| You have | Site | App | API |
|---|---|---|---|
| A domain | `holyfake.live` | `app.holyfake.live` | `api.holyfake.live` |
| No domain, IP `1.2.3.4` | `1-2-3-4.sslip.io` | `app.1-2-3-4.sslip.io` | `api.1-2-3-4.sslip.io` |

With a domain, add three **A records** that point the three names to the Elastic IP. The site shows the landing page and the docs; the app host shows the markets at its root.

## 3. Prepare the server

```sh
ssh -i holyfake.pem ubuntu@<elastic-ip>
curl -fsSL https://raw.githubusercontent.com/hoangducbach/holyfake/main/scripts/aws-bootstrap.sh | bash
exit
```

The script installs Docker and git, adds 4 GB of swap for the web build, and clones the repo to `~/holyfake`.

## 4. Send the secrets

From your own machine, copy `.env` to the server. It never goes through git.

```sh
scp -i holyfake.pem .env ubuntu@<elastic-ip>:~/holyfake/.env
```

On the server, edit `~/holyfake/.env` and set these seven lines to your host names:

```sh
WEB_ORIGIN=https://<app>
NEXT_PUBLIC_APP_URL=https://<app>
NEXT_PUBLIC_SITE_URL=https://<site>
NEXT_PUBLIC_API_URL=https://<api>
SITE_DOMAIN=<site>
APP_DOMAIN=<app>
API_DOMAIN=<api>
```

Also change `POSTGRES_PASSWORD` to a long random value, and make sure `NEXT_PUBLIC_DEV_WALLET` is empty. Then `chmod 600 ~/holyfake/.env`.

## 5. Start it

**Stop the stack on your own machine first** (`docker compose down`). Two resolvers with the same Solana key would both try to open and settle markets.

```sh
ssh -i holyfake.pem ubuntu@<elastic-ip>
cd ~/holyfake
docker compose -f compose.yaml -f compose.aws.yaml up -d --build
```

The first build takes 10 to 15 minutes. Caddy gets the certificates on the first request to each host name.

## 6. Check it

| Check | Expect |
|---|---|
| `https://<site>` | the landing page, with a padlock |
| `https://<app>` | markets appear within about 15 minutes of the first start |
| `https://<api>/health` | `{"status":"ok"}` |
| `docker compose -f compose.yaml -f compose.aws.yaml ps` | five services running |
| `docker compose logs resolver --tail 50` | no repeating errors |

The program, the test USDC mint and the treasury already exist on devnet, so the one-time `setup` step is not needed again. The database on the server starts empty: markets opened from your own machine do not show there.

## Update later

```sh
cd ~/holyfake && git pull
docker compose -f compose.yaml -f compose.aws.yaml up -d --build
```

## Things to know

- **Resolver wallet.** It pays for every market it opens (about 0.0035 SOL each). Top it up at https://faucet.solana.com when it runs low.
- **Devnet RPC.** The public endpoint rate-limits. A free RPC key from a provider can go in `SOLANA_RPC_URL`; keep `NEXT_PUBLIC_SOLANA_RPC_URL` on a key-less endpoint, because the browser can read it.
- **Backups.** The database lives in a Docker volume on the instance disk. For more than a demo, snapshot the EBS volume.
- **Cost.** `t3.medium` on demand is about 30 USD a month, plus a few dollars for disk and the Elastic IP. Stop the instance when you do not need it.
- **Share cards and Blinks on X** need the site on HTTPS, which this setup gives.

## Status

This setup runs the live site (holyfake.live, app.holyfake.live, api.holyfake.live) since 5 December 2026. If Caddy asks for a certificate before the DNS records exist, it backs off; `docker restart holyfake-caddy-1` makes it try again at once.
