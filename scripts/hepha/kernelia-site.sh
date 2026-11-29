#!/usr/bin/env bash
#
# Deploy the Kernelia site to Hepha (phase 9.E).
#
# WHY THE SITE LIVES ON A RASPBERRY PI
# ------------------------------------
# On 2026-11-29 Vercel paused the `raulfdeztdos-projects` Hobby account at
# 125% of its 4 included hours of Fluid Active CPU. The quota belongs to the
# ACCOUNT, shared with padelstats, so both sites answered
# `402 DEPLOYMENT_DISABLED` and neither comes back before 2026-12-28 without
# paying for Pro. kernelia gets about 5 human visits a day: practically all
# of that CPU was bots. Three rounds of cuts (OG cards and ingest moved to
# Hepha, robots.txt, bot rules in the Firewall, 7-day ISR on article pages,
# a 90-day sitemap, a daily sitemap `revalidate` and edge TTLs) were not
# enough, so the site itself moved here.
#
# THIS SCRIPT RUNS ON THE MAC, NOT ON THE PI
# ------------------------------------------
# Unlike its sibling `kernelia-worker.sh`, which is a cron entry on Hepha,
# this one is run by hand from the repo on the operator's Mac. Apple Silicon
# is arm64 and so is the Pi, so the image is built natively here and shipped
# over SSH; `docker build` on a Pi 4 that is already running 20 containers
# takes tens of minutes.
#
#   scripts/hepha/kernelia-site.sh build     # image, on this Mac
#   scripts/hepha/kernelia-site.sh push      # save + ssh docker load
#   scripts/hepha/kernelia-site.sh up        # compose up on the Pi
#   scripts/hepha/kernelia-site.sh deploy    # the three above, in order
#   scripts/hepha/kernelia-site.sh status    # container + health + ISR cache
#   scripts/hepha/kernelia-site.sh logs      # tail the container log
#   scripts/hepha/kernelia-site.sh rollback  # back to the previous image tag
#
# The runtime secrets never travel through here: they live on the Pi in
# `~/services/kernelia/.env` (0600), written once by hand from
# `scripts/hepha/kernelia-site.env.example`. This script only ever copies
# `docker-compose.yml` and an image.
set -euo pipefail

HOST="${KERNELIA_SITE_HOST:-raulfdeztdo@hepha.local}"
REMOTE_DIR="${KERNELIA_SITE_REMOTE_DIR:-services/kernelia}"
PORT="${KERNELIA_SITE_PORT:-3003}"
# One tag per commit so `rollback` has something to go back to, and
# `kernelia:latest` always points at whatever is deployed.
TAG="${KERNELIA_SITE_TAG:-$(git rev-parse --short HEAD)}"
IMAGE="kernelia:${TAG}"
REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"

say() { printf '\n\033[1m==> %s\033[0m\n' "$1"; }
die() { printf '\033[31merror:\033[0m %s\n' "$1" >&2; exit 1; }

remote() { ssh -o BatchMode=yes "${HOST}" "$@"; }

cmd_build() {
  say "Building ${IMAGE} for linux/arm64"
  # --platform pinned rather than inferred: an Intel Mac, or Rosetta, would
  # otherwise produce an amd64 image that the Pi cannot run, and the failure
  # would only show up at `docker load` time.
  #
  # NEXT_PUBLIC_* has to be baked in at build time (see the Dockerfile), and
  # these are public values, not secrets.
  # DATABASE_URL goes in as a BuildKit secret, not a build arg: `next build`
  # prerenders `/sitemap.xml` (ISR, 24h) and without a DB it comes out with
  # the static routes only, which is what the site then serves for a day. A
  # secret never lands in a layer or in `docker history`. Read-only use.
  #
  # Taken from the Pi's own env file if this shell does not already have it,
  # so a deploy does not depend on what happens to be exported.
  if [ -z "${DATABASE_URL:-}" ]; then
    DATABASE_URL="$(remote "grep -m1 '^DATABASE_URL=' '${REMOTE_DIR}/.env' | cut -d= -f2-" || true)"
  fi
  if [ -z "${DATABASE_URL:-}" ]; then
    printf '\033[33mwarning:\033[0m no DATABASE_URL for the build; /sitemap.xml will be prerendered nearly empty and served that way for 24h. See the Dockerfile.\n' >&2
  fi
  export DATABASE_URL

  DOCKER_BUILDKIT=1 docker build \
    --platform linux/arm64 \
    --secret id=database_url,env=DATABASE_URL \
    --build-arg NEXT_PUBLIC_SITE_URL="${NEXT_PUBLIC_SITE_URL:-https://kernelia.dev}" \
    --build-arg NEXT_PUBLIC_SUPABASE_URL="${NEXT_PUBLIC_SUPABASE_URL:-}" \
    --tag "${IMAGE}" \
    --tag kernelia:latest \
    "${REPO_ROOT}"
}

cmd_push() {
  say "Shipping ${IMAGE} to ${HOST}"
  docker image inspect "${IMAGE}" >/dev/null 2>&1 || die "no local image ${IMAGE}; run build first"
  # Straight through the pipe: the image is ~400 MB and writing a tarball to
  # the Pi's USB disk first would double the I/O for nothing. gzip because
  # home upstream, not the Pi, is the bottleneck.
  docker save "${IMAGE}" kernelia:latest | gzip --fast | remote 'gunzip | docker load'
}

cmd_up() {
  say "Starting kernelia on ${HOST}:${PORT}"
  remote "mkdir -p '${REMOTE_DIR}'"
  scp -q -o BatchMode=yes "${REPO_ROOT}/docker-compose.yml" "${HOST}:${REMOTE_DIR}/docker-compose.yml"
  remote "test -f '${REMOTE_DIR}/.env'" \
    || die "${HOST}:${REMOTE_DIR}/.env is missing. Create it from scripts/hepha/kernelia-site.env.example (chmod 600) before deploying."

  # The tag is recorded next to the compose file instead of being baked into
  # it, so the Pi can be restarted (reboot, `docker compose up -d`) on its
  # own without this Mac being around, and `rollback` only has to put one
  # file back. `--env-file .image-tag` feeds `${KERNELIA_IMAGE}` and
  # `${KERNELIA_PORT}` to compose's interpolation; the runtime secrets reach
  # the container through the service's own `env_file: .env`, which compose
  # passes straight to Docker without interpolating it.
  remote "cd '${REMOTE_DIR}' && { [ -f .image-tag ] && cp -f .image-tag .image-tag.prev; } ; \
    printf 'KERNELIA_IMAGE=kernelia:%s\nKERNELIA_PORT=%s\n' '${TAG}' '${PORT}' > .image-tag"
  remote "cd '${REMOTE_DIR}' && docker compose --env-file .image-tag up -d --remove-orphans"
  cmd_status
}

cmd_status() {
  say "Status"
  remote "docker ps --filter name=kernelia --format 'table {{.Names}}\t{{.Image}}\t{{.Status}}\t{{.Ports}}'"
  remote "cat '${REMOTE_DIR}/.image-tag' 2>/dev/null || true"
  printf '\n-- /api/health --\n'
  remote "curl --silent --show-error --max-time 15 'http://127.0.0.1:${PORT}/api/health'" || true
  printf '\n\n-- ISR cache on disk --\n'
  remote "docker exec kernelia du -sh /app/.next/cache 2>/dev/null || echo '(cache dir not readable yet)'"
}

cmd_logs() {
  remote "docker logs --tail '${KERNELIA_SITE_LOG_LINES:-80}' kernelia"
}

cmd_rollback() {
  say "Rolling back to the previous image"
  remote "test -f '${REMOTE_DIR}/.image-tag.prev'" || die "no .image-tag.prev on the Pi; nothing to roll back to"
  remote "cd '${REMOTE_DIR}' && cp -f .image-tag.prev .image-tag \
    && docker compose --env-file .image-tag up -d --remove-orphans"
  cmd_status
}

case "${1:?uso: kernelia-site.sh <build|push|up|deploy|status|logs|rollback>}" in
  build) cmd_build ;;
  push) cmd_push ;;
  up) cmd_up ;;
  deploy) cmd_build; cmd_push; cmd_up ;;
  status) cmd_status ;;
  logs) cmd_logs ;;
  rollback) cmd_rollback ;;
  *) die "unknown command: $1" ;;
esac
