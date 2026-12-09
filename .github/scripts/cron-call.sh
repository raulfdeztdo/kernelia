#!/usr/bin/env bash
#
# Repeatedly hit one Kernelia cron endpoint from inside a single GitHub
# Actions job.
#
# WHY A LOOP AND NOT JUST MORE CRON ENTRIES
# -----------------------------------------
# `.github/workflows/cron.yml` asks for 48 classify ticks and 24
# broadcast ticks a day. Measured against `cron_runs`, GitHub delivered
# exactly that until 2026-08-31 and then, from 2026-09-01, dropped to
# 6-7 classify and 5-7 broadcast ticks a day — an ~87% shortfall, with
# the ticks that did land arriving 20-50 minutes late. The repo is
# public (unlimited Actions minutes) and nothing in the workflow
# changed, so this is the scheduler deprioritising a low-activity repo,
# which is documented best-effort behaviour we cannot appeal.
#
# The pipeline was sized for the requested cadence, so the shortfall
# starved classify (~18 articles/day of capacity against ~45/day
# arriving), the pending queue grew to 362, every classified article
# aged past the broadcast lookback, and the channels went silent for
# two weeks.
#
# The fix is to stop depending on tick COUNT. A scheduled run is now an
# entry point, not a unit of work: each one stays alive and calls its
# endpoint every INTERVAL_SECONDS for up to ITERATIONS times. Six
# delivered runs a day of a 17-call classify loop beat 48 single-call
# ticks that GitHub never delivers.
#
# Usage: cron-call.sh <path> [query]
#   ITERATIONS         how many calls to make (default 1)
#   INTERVAL_SECONDS   sleep between calls (default 180)
#   BASE_URL           https://host — no path, no trailing slash
#   CRON_SECRET        bearer token
set -euo pipefail

PATH_SEGMENT="${1:?usage: cron-call.sh <path> [query]}"
QUERY="${2:-}"
ITERATIONS="${ITERATIONS:-1}"
INTERVAL_SECONDS="${INTERVAL_SECONDS:-180}"

# Fail loud if the secrets are missing. Without this guard GitHub
# silently substitutes "" and curl reports the unhelpful
# "URL rejected: No host part in the URL" — costing one cron tick
# to figure out the real cause.
: "${BASE_URL:?KERNELIA_PROD_URL secret is empty/unset in repo settings}"
: "${CRON_SECRET:?CRON_SECRET secret is empty/unset in repo settings}"

# Trim leading/trailing whitespace (incl. the trailing \n that commonly
# sneaks in via copy-paste from a hosting dashboard) and a trailing slash.
BASE_URL="${BASE_URL#"${BASE_URL%%[![:space:]]*}"}"
BASE_URL="${BASE_URL%"${BASE_URL##*[![:space:]]}"}"
BASE_URL="${BASE_URL%/}"
if [[ ! "$BASE_URL" =~ ^https?://[^/]+$ ]]; then
  echo "::error::KERNELIA_PROD_URL is malformed (length=${#BASE_URL}). Expected something like https://kernelia.dev — no trailing slash, no quotes, no whitespace." >&2
  exit 1
fi

url="${BASE_URL}${PATH_SEGMENT}${QUERY}"
failures=0
body_file="$(mktemp)"
trap 'rm -f "${body_file}"' EXIT

for ((i = 1; i <= ITERATIONS; i++)); do
  echo "::group::${PATH_SEGMENT} — call ${i}/${ITERATIONS}"
  # A call counts as failed when curl itself fails (DNS, TLS, timeout)
  # OR the server answers anything but 2xx. curl exits 0 on a 401, 402,
  # 404 or 500, so checking only its exit code left the run green while
  # every call bounced: through the Vercel pause (Nov-Dec 2026) the
  # workflow stayed green on 402 DEPLOYMENT_PAUSED for ten days. The
  # handlers only answer 401 (bad CRON_SECRET) and 500 (unhandled
  # error) outside 2xx; a "nothing to do" tick is still a 200. curl
  # does not follow redirects, so a KERNELIA_PROD_URL that redirects
  # (http->https, apex->www) also fails: the handler never ran.
  #
  # No --retry: every handler enforces its own wall-clock budget and a
  # retry would just burn provider tokens. We also refuse to abort the
  # whole loop on one bad call: a transient 5xx at call 3 must not cost
  # us the remaining calls, which are the entire point of looping.
  # Failures are tallied and reported at the end instead.
  status=""
  if meta="$(curl --silent --show-error \
    --max-time 90 \
    --output "${body_file}" \
    --write-out "%{http_code} %{time_total}" \
    --header "Authorization: Bearer ${CRON_SECRET}" \
    "${url}")"; then
    status="${meta%% *}"
    # Cap the echo: a 404 renders a whole Next.js HTML page.
    head -c 2000 "${body_file}"
    echo
    echo "HTTP ${status} in ${meta#* }s"
  fi
  if [[ ! "${status}" =~ ^2[0-9][0-9]$ ]]; then
    failures=$((failures + 1))
    echo "::warning::call ${i}/${ITERATIONS} to ${PATH_SEGMENT} failed (HTTP ${status:-none})"
  fi
  echo "::endgroup::"

  # Don't sleep past the final call — it would just hold the runner
  # open for nothing.
  if ((i < ITERATIONS)); then
    sleep "${INTERVAL_SECONDS}"
  fi
done

if ((failures > 0)); then
  echo "::error::${failures}/${ITERATIONS} calls to ${PATH_SEGMENT} failed"
  exit 1
fi
echo "${ITERATIONS}/${ITERATIONS} calls to ${PATH_SEGMENT} succeeded"
