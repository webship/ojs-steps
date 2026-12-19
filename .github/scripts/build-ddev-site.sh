#!/usr/bin/env bash
# Builds the site the suite runs against: the open-source journal publishing
# system at a pinned release, from its official release archive, installed with
# its own command-line installer, in a DDEV project of type php (DDEV has no
# project type of its own for it) on the project's MariaDB, served by Apache
# (its addresses carry the page after index.php). Then the test data of this
# pack (site/tools/webshipTestSetup.php, the application's own classes): a
# journal "testjournal" with the sections Articles and Reviews, two published
# issues with two made-up articles each (the second issue is the current one),
# the search index, and the accounts below. Mail goes to the project's mail
# catcher.
#
# Settings (environment variables, all optional):
#   PROJECT_NAME       the DDEV project name                      (default ojssteps)
#   SITE_DIR           the project folder                         (default a new temporary folder)
#   PHP_VERSION        the PHP of the web container               (default 8.3)
#   APP_VERSION        the release of the application             (default 3.5.0-7)
#   ACCOUNT_PASSWORD   the password of the accounts below         (default the workspace's shared test password)
#   ACCOUNTS_ONLY      1: build nothing, make the accounts of the site in SITE_DIR again
#   COUNTS_ONLY        1: build nothing, print what the site holds (accounts, issues, submissions), to compare runs
#   TIDY_ONLY          1: build nothing, remove the submissions a stopped run left behind ("Webship test ...")
#   MEMORY_LIMIT       the memory cap of each container           (default 1g; "" for none)
#   START_LOCK         a lock file: `ddev start` runs under `flock -x` on it (machines with several builds at once)
#
# The accounts are configuration: this script creates them and cucumber.js names
# them; the features never create or delete users.
#   administrator  administrator@example.com  the site administrator (and a journal manager)
#   manager        manager@example.com        journal manager
#   editor         editor@example.com         journal editor
#   reviewer       reviewer@example.com       reviewer
#   author         author@example.com         author
#
# Only the open-source release is installed: no paid service, no sign-in to any
# service.
set -euo pipefail

PROJECT_NAME="${PROJECT_NAME:-ojssteps}"
PHP_VERSION="${PHP_VERSION:-8.3}"
APP_VERSION="${APP_VERSION:-3.5.0-7}"
MEMORY_LIMIT="${MEMORY_LIMIT-1g}"
REPO_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
SITE_DIR="${SITE_DIR:-$(mktemp -d)}"
DEFAULT_PASSWORD='dD.123123ddd'

# The password goes to the container in a file only its owner reads, never on a
# command line; the file is removed right after.
password_file() {
  (umask 077; printf '%s\n' "${ACCOUNT_PASSWORD:-$DEFAULT_PASSWORD}" > .webship-test-password)
}
setup_tool() {
  password_file
  ddev exec "cd ojs && WEBSHIP_TEST_PASSWORD_FILE=../.webship-test-password php tools/webshipTestSetup.php $1" < /dev/null || { rm -f .webship-test-password; exit 1; }
  rm -f .webship-test-password
}

mkdir -p "$SITE_DIR"
cd "$SITE_DIR"

if [ "${ACCOUNTS_ONLY:-}" = "1" ]; then setup_tool users; exit 0; fi
if [ "${COUNTS_ONLY:-}" = "1" ]; then ddev exec "cd ojs && php tools/webshipTestSetup.php counts 2>/dev/null" < /dev/null; exit 0; fi
if [ "${TIDY_ONLY:-}" = "1" ]; then ddev exec "cd ojs && php tools/webshipTestSetup.php tidy 2>/dev/null" < /dev/null; exit 0; fi

# Node.js 24, the line of the Webship Workspace (the site itself needs none).
ddev config --project-type=php --docroot=ojs --project-name="$PROJECT_NAME" --php-version="$PHP_VERSION" --nodejs-version=24 --webserver-type=apache-fpm
if [ -n "$MEMORY_LIMIT" ]; then
  cat > .ddev/docker-compose.memory.yaml <<YAML
# The memory cap of the containers of this project.
services:
  web:
    mem_limit: ${MEMORY_LIMIT}
  db:
    mem_limit: ${MEMORY_LIMIT}
YAML
fi
if [ -n "${START_LOCK:-}" ]; then
  flock -x "$START_LOCK" ddev start -y < /dev/null
else
  ddev start -y < /dev/null
fi
SITE_URL="$(ddev describe -j | python3 -c "import json,sys; print(json.load(sys.stdin)['raw']['primary_url'])")"
SITE_HOST="${SITE_URL#https://}"

# The official release archive, unpacked into the docroot; the files folder
# outside it.
ddev exec "rm -rf ojs/* && curl -fsSL --retry 3 https://pkp.sfu.ca/ojs/download/ojs-${APP_VERSION}.tar.gz -o /tmp/app.tgz \
  && tar xzf /tmp/app.tgz --strip-components=1 -C ojs && rm /tmp/app.tgz && mkdir -p files" < /dev/null

# The command-line installer reads its answers from standard input: the locale,
# the files folder, the administrator, the database of the project, the
# repository identifier, no usage beacon, and yes to install.
(umask 077; printf 'en\n\n/var/www/html/files\nadministrator\n%s\n%s\nadministrator@example.com\nmariadb\ndb\ndb\ndb\ndb\n%s\nn\ny\n' \
  "${ACCOUNT_PASSWORD:-$DEFAULT_PASSWORD}" "${ACCOUNT_PASSWORD:-$DEFAULT_PASSWORD}" "$SITE_HOST" > .webship-install-answers)
ddev exec "cd ojs && php tools/install.php < ../.webship-install-answers 2>&1 | grep -v -e Deprecated -e stty | tail -3" < /dev/null || { rm -f .webship-install-answers; exit 1; }
rm -f .webship-install-answers
ddev exec "grep -q '^installed = On' ojs/config.inc.php" < /dev/null || { echo "The installer did not finish." >&2; exit 1; }

# The address of the site, its host, its time zone (the editorial pages need one), and mail to the project's mail
# catcher.
ddev exec "sed -i \
  -e 's#^base_url = .*#base_url = \"${SITE_URL}\"#' \
  -e 's#^allowed_hosts = .*#allowed_hosts = \"[\\\\\"${SITE_HOST}\\\\\"]\"#' \
  -e 's#^time_zone = .*#time_zone = \"UTC\"#' \
  -e 's#^default = sendmail#default = smtp#' \
  -e 's#^; smtp = On#smtp = On#' \
  -e 's#^; smtp_server = mail.example.com#smtp_server = localhost#' \
  -e 's#^; smtp_port = 25#smtp_port = 1025#' ojs/config.inc.php" < /dev/null

# The test data, then the search index (its jobs run at once).
cp "$REPO_DIR/site/tools/webshipTestSetup.php" ojs/tools/
setup_tool setup
ddev exec "cd ojs && php tools/rebuildSearchIndex.php > /dev/null 2>&1 && php lib/pkp/tools/jobs.php run > /dev/null 2>&1; true" < /dev/null

if [ -n "${GITHUB_ENV:-}" ]; then
  echo "LAUNCH_URL=$SITE_URL" >> "$GITHUB_ENV"
fi
echo "Built release ${APP_VERSION} at $SITE_URL (journal: $SITE_URL/index.php/testjournal)"
