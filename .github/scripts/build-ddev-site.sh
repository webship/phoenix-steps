#!/usr/bin/env bash
# Builds the app the suite runs against, in a DDEV project of type generic
# with a PostgreSQL database: a new app made with the official installer
# (mix phx.new), then the official generators of the authentication
# (mix phx.gen.auth) and of a list of records (a product catalogue), served
# by the web container as a daemon at https://<PROJECT_NAME>.ddev.site.
#
#   live        the generators' live pages (the default): every page of the
#               login and of the list is a live page over a socket
#   controller  the same, as pages rendered on each request (mix phx.gen.auth
#               --no-live and mix phx.gen.html)
#
# Elixir and Erlang/OTP come from the official Elixir image, copied into the
# web container when its image is built. The app sends its mail to the mail
# catcher of the project (Mailpit). The pack adds one route of its own to the
# app (/failing, a page that fails, for the steps of a server error) and a
# script that writes the accounts below.
#
# Settings (environment variables, all optional):
#   PROJECT_NAME      the DDEV project name                          (default phoenixsteps)
#   SITE_DIR          the project folder                             (default a new temporary folder)
#   VIEWS             live or controller                             (default live)
#   ELIXIR_IMAGE      the official Elixir image Elixir is copied from (default elixir:1.20.5-otp-29-slim)
#   PHX_NEW_VERSION   the release of the installer (phx_new)         (default 1.8.19)
#   SERVER_MODE       production (MIX_ENV=prod, the assets built and
#                     digested) or development (MIX_ENV=dev)         (default production)
#   ACCOUNT_PASSWORD  the password of the accounts below             (default dD.123123ddd)
#   MEMORY_LIMIT      the memory cap of the web and db containers    (default 1g)
#   ACCOUNTS_ONLY     1: build nothing; write the accounts below again
#   SERVE_ONLY        1: build nothing; serve the app in SITE_DIR in SERVER_MODE
#   COUNTS_ONLY       1: build nothing; print the accounts the app holds, one
#                     line each, and the number of records of the list (a run
#                     must leave them as it found them)
#
# The accounts are configuration: this script writes them and cucumber.js
# names them; the features never create or delete accounts. Both are
# confirmed and have a password; the generated app has no roles.
#   administrator  administrator@example.com
#   editor         editor@example.com
#
# Nothing is installed that the app does not bring: no hosted service, no
# account at any vendor, no telemetry.
set -euo pipefail

PROJECT_NAME="${PROJECT_NAME:-phoenixsteps}"
VIEWS="${VIEWS:-live}"
ELIXIR_IMAGE="${ELIXIR_IMAGE:-elixir:1.20.5-otp-29-slim}"
PHX_NEW_VERSION="${PHX_NEW_VERSION:-1.8.19}"
SERVER_MODE="${SERVER_MODE:-production}"
ACCOUNT_PASSWORD="${ACCOUNT_PASSWORD:-dD.123123ddd}"
MEMORY_LIMIT="${MEMORY_LIMIT:-1g}"
REPO_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
SITE_DIR="${SITE_DIR:-$(mktemp -d)}"
HOST="${PROJECT_NAME}.ddev.site"
SITE_URL="https://${HOST}"
APP_DIR=/var/www/html/site
PORT=4000
ACCOUNTS='[{"email":"administrator@example.com"},{"email":"editor@example.com"}]'

case "$VIEWS" in
  live|controller) ;;
  *) echo "VIEWS is live or controller, not \"$VIEWS\"." >&2; exit 1 ;;
esac
case "$SERVER_MODE" in
  production|development) ;;
  *) echo "SERVER_MODE is production or development, not \"$SERVER_MODE\"." >&2; exit 1 ;;
esac

mkdir -p "$SITE_DIR"
SITE_DIR="$(cd "$SITE_DIR" && pwd)"
cd "$SITE_DIR"

# A command in the app's folder of the web container, with the app's settings
# (.ddev/phoenix-env) and the mode's MIX_ENV, and with stdin closed (an open
# stdin pipe keeps some tools waiting for input when this runs in the
# background).
mix_env() {
  if [ "$SERVER_MODE" = "production" ]; then echo prod; else echo dev; fi
}
in_app() {
  ddev exec -d "$APP_DIR" "set -a; . /var/www/html/.ddev/phoenix-env; set +a; export MIX_ENV=$(mix_env); $*" </dev/null
}

# The accounts (see the header), written by the script of this repository.
write_accounts() {
  in_app "WEBSHIP_ACCOUNTS='$ACCOUNTS' ACCOUNT_PASSWORD='$ACCOUNT_PASSWORD' mix run priv/repo/webship_accounts.exs"
}

# Wait until the app's server answers on its own port in the web container.
wait_for_server() {
  local attempt
  for attempt in $(seq 1 150); do
    if ddev exec "curl -fsS -o /dev/null http://127.0.0.1:${PORT}/" </dev/null >/dev/null 2>&1; then
      return 0
    fi
    sleep 2
  done
  echo "The app's server did not answer; its last lines:" >&2
  docker logs --tail 40 "ddev-${PROJECT_NAME}-web" 2>&1 | tail -40 >&2 || true
  return 1
}

# Stop the app's server and wait until its port is free.
stop_server() {
  ddev exec "supervisorctl stop webextradaemons:phoenix" </dev/null >/dev/null 2>&1 || true
  ddev exec "for i in \$(seq 1 20); do fuser ${PORT}/tcp >/dev/null 2>&1 || exit 0; sleep 1; done; fuser -k -TERM ${PORT}/tcp >/dev/null 2>&1; sleep 2; fuser -k -KILL ${PORT}/tcp >/dev/null 2>&1; exit 0" </dev/null || true
}

# Serve the app the way SERVER_MODE says: compiled for production with its
# assets built and digested, or the development server; the database migrated
# first, the accounts written.
serve() {
  stop_server
  echo "$SERVER_MODE" > "$SITE_DIR/.ddev/phoenix-mode"
  if [ "$SERVER_MODE" = "production" ]; then
    echo "Compiling the app for production (MIX_ENV=prod mix compile, mix assets.deploy)."
    in_app "mix compile && mix assets.deploy"
  else
    in_app "mix compile"
  fi
  in_app "mix ecto.migrate"
  write_accounts
  ddev exec "supervisorctl start webextradaemons:phoenix" </dev/null
  wait_for_server
}

# The accounts the app holds, one line each (email and state), and the number
# of records of the list.
counts() {
  in_app "WEBSHIP_ACCOUNTS_MODE=list mix run priv/repo/webship_accounts.exs"
}

if [ "${ACCOUNTS_ONLY:-}" = "1" ]; then
  SERVER_MODE="$(cat "$SITE_DIR/.ddev/phoenix-mode" 2>/dev/null || echo "$SERVER_MODE")"
  write_accounts
  exit 0
fi
if [ "${SERVE_ONLY:-}" = "1" ]; then
  serve
  echo "Serving the app ($SERVER_MODE) at $SITE_URL"
  exit 0
fi
if [ "${COUNTS_ONLY:-}" = "1" ]; then
  SERVER_MODE="$(cat "$SITE_DIR/.ddev/phoenix-mode" 2>/dev/null || echo "$SERVER_MODE")"
  counts
  exit 0
fi

# A project of this name somewhere else is somebody else's: never touch it.
if ddev describe "$PROJECT_NAME" -j </dev/null >/dev/null 2>&1; then
  EXISTING="$(ddev describe "$PROJECT_NAME" -j </dev/null 2>/dev/null | python3 -c "import json,sys; print(json.load(sys.stdin)['raw']['approot'])" || true)"
  if [ -n "$EXISTING" ] && [ "$EXISTING" != "$SITE_DIR" ]; then
    echo "A DDEV project named $PROJECT_NAME already lives at $EXISTING. Choose another PROJECT_NAME, or delete that project first." >&2
    exit 1
  fi
fi

# A generic project with a PostgreSQL database: the web container runs no web
# server of its own; the router sends ports 80 and 443 of the project's
# address to the app's server.
ddev config --project-type=generic --webserver-type=generic --docroot="" --project-name="$PROJECT_NAME" \
  --database=postgres:17 --webimage-extra-packages=build-essential,inotify-tools </dev/null

# Elixir and Erlang/OTP from the official Elixir image, with Hex, rebar and the
# installer of the release this pack was proven on.
mkdir -p .ddev/web-build
cat > .ddev/web-build/Dockerfile.phoenix <<DOCKEREOF
# Elixir and Erlang/OTP, copied from the official Elixir image (Debian, like the web image).
COPY --from=${ELIXIR_IMAGE} /usr/local/lib/erlang /usr/local/lib/erlang
COPY --from=${ELIXIR_IMAGE} /usr/local/lib/elixir /usr/local/lib/elixir
COPY --from=${ELIXIR_IMAGE} /usr/local/bin/rebar3 /usr/local/bin/rebar3
RUN for b in ct_run dialyzer epmd erl erlc escript run_erl to_erl typer; do ln -sf ../lib/erlang/bin/\$b /usr/local/bin/\$b; done \\
 && for b in elixir elixirc iex mix; do ln -sf ../lib/elixir/bin/\$b /usr/local/bin/\$b; done
# The SCTP library Erlang/OTP looks for when it starts (it warns on every command without it).
RUN apt-get update && apt-get install -y --no-install-recommends libsctp1 && rm -rf /var/lib/apt/lists/*
ENV LANG=C.UTF-8 MIX_HOME=/opt/mix HEX_HOME=/opt/hex
RUN mix local.hex --force && mix local.rebar --force && mix archive.install hex phx_new ${PHX_NEW_VERSION} --force \\
 && chmod -R a+rwX /opt/mix /opt/hex
DOCKEREOF

# The app's server: compiled for production, or the development server when
# .ddev/phoenix-mode says so. It waits for the app rather than fail.
cat > .ddev/phoenix-serve.sh <<'SERVEEOF'
#!/usr/bin/env bash
# Serves the app on port 4000: compiled for production (MIX_ENV=prod), or the development server
# (MIX_ENV=dev) when .ddev/phoenix-mode says "development". Run by the web container's supervisor.
mode="$(cat /var/www/html/.ddev/phoenix-mode 2>/dev/null || echo production)"
cd /var/www/html/site 2>/dev/null && [ -f mix.exs ] && [ -f /var/www/html/.ddev/phoenix-env ] || { sleep 5; exit 1; }
set -a; . /var/www/html/.ddev/phoenix-env; set +a
if [ "$mode" = "development" ]; then
  export MIX_ENV=dev
else
  [ -f priv/static/cache_manifest.json ] || { sleep 5; exit 1; }
  export MIX_ENV=prod PHX_SERVER=true
fi
exec mix phx.server
SERVEEOF
chmod +x .ddev/phoenix-serve.sh
echo "$SERVER_MODE" > .ddev/phoenix-mode
echo "$VIEWS" > .ddev/phoenix-views

cat > .ddev/config.phoenix.yaml <<'YAMLEOF'
# The app in this project. The web container serves no files of its own: the router sends ports
# 80 and 443 of the project's address to the app's server on port 4000, which the web container
# runs as a daemon (.ddev/phoenix-serve.sh).
web_extra_exposed_ports:
  - name: phoenix
    container_port: 4000
    http_port: 80
    https_port: 443
web_extra_daemons:
  - name: phoenix
    command: "bash /var/www/html/.ddev/phoenix-serve.sh"
    directory: /var/www/html
web_environment:
  - LANG=C.UTF-8
  - MIX_HOME=/opt/mix
  - HEX_HOME=/opt/hex
YAMLEOF

# A memory cap, so a build on a shared machine never takes more than its share.
cat > .ddev/docker-compose.memory.yaml <<YAMLEOF
services:
  web:
    mem_limit: ${MEMORY_LIMIT}
  db:
    mem_limit: ${MEMORY_LIMIT}
YAMLEOF

ddev start -y </dev/null

# The app's settings, read by the server and by every mix command: the
# database of the project, the project's address, a secret of its own, and
# the mail catcher of the project (Mailpit, in the web container).
if [ ! -f .ddev/phoenix-env ]; then
  SECRET="$(python3 -c 'import secrets; print(secrets.token_urlsafe(64))')"
  cat > .ddev/phoenix-env <<ENVEOF
DATABASE_URL=ecto://db:db@db/db
SECRET_KEY_BASE=${SECRET}
PHX_HOST=${HOST}
PORT=${PORT}
SMTP_RELAY=127.0.0.1
SMTP_PORT=1025
ENVEOF
fi

# The app, in site/: the official installer, then the generators.
stop_server
rm -rf "$SITE_DIR/site"
ddev exec -d /var/www/html "mix phx.new site --install" </dev/null

# The settings the generated app reads from its config files: the
# development server listens on every address of the container (the router
# reaches it from outside), and its database is the project's; both modes
# send mail through SMTP to the mail catcher.
python3 - "$SITE_DIR/site" <<'PYEOF'
import re, sys
site = sys.argv[1]

dev = open(site + '/config/dev.exs').read()
dev = dev.replace('username: "postgres"', 'username: "db"').replace('password: "postgres"', 'password: "db"')
dev = dev.replace('hostname: "localhost"', 'hostname: "db"').replace('database: "site_dev"', 'database: "db"')
dev = dev.replace('http: [ip: {127, 0, 0, 1}', 'http: [ip: {0, 0, 0, 0}')
open(site + '/config/dev.exs', 'w').write(dev)

mix = open(site + '/mix.exs').read()
if ':gen_smtp' not in mix:
    mix = re.sub(r'(defp deps do\s*\[\s*\n)', r'\1      {:gen_smtp, "~> 1.3"},\n', mix, count=1)
    open(site + '/mix.exs', 'w').write(mix)

runtime = open(site + '/config/runtime.exs').read()
if 'SMTP_RELAY' not in runtime:
    runtime += '''
# Added by the build of the step pack: the mail of the app goes to the mail catcher of the project
# (Mailpit), in every mode but the tests.
if config_env() != :test and System.get_env("SMTP_RELAY") do
  config :site, Site.Mailer,
    adapter: Swoosh.Adapters.SMTP,
    relay: System.get_env("SMTP_RELAY"),
    port: String.to_integer(System.get_env("SMTP_PORT") || "1025"),
    ssl: false,
    tls: :never,
    auth: :never,
    retries: 1

  config :swoosh, local: false
end
'''
    open(site + '/config/runtime.exs', 'w').write(runtime)
PYEOF
# The mail library added above.
ddev exec -d "$APP_DIR" "mix deps.get" </dev/null

if [ "$VIEWS" = "live" ]; then
  ddev exec -d "$APP_DIR" "mix phx.gen.auth Accounts User users --live" </dev/null
  ddev exec -d "$APP_DIR" "mix deps.get" </dev/null
  ddev exec -d "$APP_DIR" "mix phx.gen.live Catalog Product products name:string description:text price:decimal" </dev/null
  PRODUCT_ROUTES='      live "/products", ProductLive.Index, :index\n      live "/products/new", ProductLive.Form, :new\n      live "/products/:id", ProductLive.Show, :show\n      live "/products/:id/edit", ProductLive.Form, :edit\n'
else
  ddev exec -d "$APP_DIR" "mix phx.gen.auth Accounts User users --no-live" </dev/null
  ddev exec -d "$APP_DIR" "mix deps.get" </dev/null
  ddev exec -d "$APP_DIR" "mix phx.gen.html Catalog Product products name:string description:text price:decimal" </dev/null
  PRODUCT_ROUTES='    resources "/products", ProductController\n'
fi

# The routes the generators print: the list of records, for signed-in
# accounts; and the pack's page that fails.
cp "$REPO_DIR/site/webship_failing_controller.ex" "$SITE_DIR/site/lib/site_web/controllers/"
cp "$REPO_DIR/site/webship_accounts.exs" "$SITE_DIR/site/priv/repo/"
python3 - "$SITE_DIR/site/lib/site_web/router.ex" "$VIEWS" "$PRODUCT_ROUTES" <<'PYEOF'
import re, sys
path, views, routes = sys.argv[1], sys.argv[2], sys.argv[3].replace('\\n', '\n')
src = open(path).read()
if 'WebshipFailingController' not in src:
    src = src.replace('    get "/", PageController, :home\n', '    get "/", PageController, :home\n    get "/failing", WebshipFailingController, :show\n', 1)
if '"/products' not in src:
    if views == 'live':
        anchor = re.search(r'live_session :require_authenticated_user,[^\n]*\n(?:[^\n]*\n)*?\s*live "/users/settings", UserLive\.Settings, :edit\n', src)
    else:
        anchor = re.search(r'pipe_through \[:browser, :require_authenticated_user\]\n(?:[^\n]*\n)*?\s*get "/users/settings", UserSettingsController, :edit\n', src)
    if not anchor:
        sys.exit('The router has no block of the signed-in pages to add the routes of the list to.')
    src = src[:anchor.end()] + '\n' + routes + src[anchor.end():]
open(path, 'w').write(src)
PYEOF

ddev exec -d "$APP_DIR" "mix deps.get" </dev/null
if [ "$SERVER_MODE" = "production" ]; then
  ddev exec -d "$APP_DIR" "mix assets.setup" </dev/null
fi

serve

if [ -n "${GITHUB_ENV:-}" ]; then
  echo "LAUNCH_URL=$SITE_URL" >> "$GITHUB_ENV"
  echo "MAIL_URL=https://${HOST}:8026" >> "$GITHUB_ENV"
fi
RELEASE="$(ddev exec -d "$APP_DIR" "mix run --no-start --no-compile -e 'IO.puts(Application.spec(:phoenix, :vsn))' 2>/dev/null" </dev/null | tr -d '\r' | tail -1 || true)"
LV="$(ddev exec -d "$APP_DIR" "mix run --no-start --no-compile -e 'IO.puts(Application.spec(:phoenix_live_view, :vsn))' 2>/dev/null" </dev/null | tr -d '\r' | tail -1 || true)"
echo "Built the app (${VIEWS} pages) on Phoenix ${RELEASE:-(unknown)}, LiveView ${LV:-(unknown)}, $(ddev exec 'elixir --short-version' </dev/null | tr -d '\r') (${SERVER_MODE}) at $SITE_URL"
