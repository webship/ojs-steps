<p align="center"><img src="https://raw.githubusercontent.com/webship/ojs-steps/2.0.x/assets/logo.svg" alt="Journal logo" width="160"></p>

# ojs-steps

[![Test](https://github.com/webship/ojs-steps/actions/workflows/test.yml/badge.svg)](https://github.com/webship/ojs-steps/actions/workflows/test.yml)

<!-- links:start -->
**Links:** [npm](https://www.npmjs.com/package/@webship-js/ojs-steps) · [GitHub](https://github.com/webship/ojs-steps) · [Issues](https://github.com/webship/ojs-steps/issues) · [Changelog](https://github.com/webship/ojs-steps/blob/2.0.x/CHANGELOG.md) · [Webship-js](https://webship.co/docs/webship-js/2.0.x)
<!-- links:end -->

Cucumber step definitions for testing journals made with Open Journal Systems (OJS 3.5), with
[webship-js](https://webship.co/docs/webship-js/2.0.x), a BDD browser automation harness built on Playwright and
Cucumber-js. The pack covers what the publishing system gives every journal:

- **the session**: the login form and its refusal, who is signed in (the account menu of the page header), logging out;
- **roles and access**: the dashboard's lists each role gets (an author's submissions, an editor's lists, a reviewer's
  assignments), and the site's refusal of a page a role may not open;
- **the public journal**: the current issue on the home page and its table of contents, the archives, an issue, an
  article's page (authors, keywords, abstract, issue, section) and the search;
- **registration refusals**: a user name or an email address in use, passwords that differ, a required field left
  empty (no scenario ever completes a registration);
- **the submission wizard**: start (title, section, checklist, privacy statement) and its errors, the details, a
  manuscript uploaded with its kind, the review page and the submit;
- **the editorial workflow**: a submission opened from a list of the dashboard, its stage, the decisions offered and
  recorded ("Send for Review", "Accept Submission", …), a reviewer assigned and the reviewer's status;
- **the reviewer's side**: the request opened, accepted, and the review submitted with a recommendation;
- **mail**: the messages the journal sends (a submission's confirmation, a review request) in the local mail catcher.

Each step waits for what a person waits for (the next page, the wizard's step, a dialog, a notice, the answer of the
site's API to a decision or an upload). No step waits on the clock.

No step phrase names the system: a scenario reads `When I record the decision "Send for Review"` and
`Then the reviewers should list "Rae Reviewer" with "Review Submitted"`.

Open Journal Systems is under the GPL-3.0 licence. The pack's test data (in [`site/`](site)) is made up: one journal,
two sections, two published issues with two articles each, and five accounts.

CI builds that site with [DDEV](https://ddev.com) on the runner, runs the whole suite against it twice on every push and
pull request (Node.js 24 and 26), checks after each run that the site holds what it held before, then runs the
assertions that must fail. See [The test site](#the-test-site) and
[`.github/workflows/test.yml`](.github/workflows/test.yml).

## Logging in first

Most scenarios start by logging in, so these are the steps to know first:

| Step | What it does |
| --- | --- |
| `Given I am a logged in user with the "editor" user` | Logs in as an account of the users registry, by its handle. The first time in a run through the login form, then its session is put back |
| `When I log in as "author" with the login form` | A new session through the login form; fails when the site refuses it |
| `When I log in with the username "reviewer" and the password "…"` | Sends the login form as typed and asserts nothing: for scenarios about the login itself |
| `Then the login should be refused with "…"` | The refusal above the login form |
| `Given I am an anonymous user` | webship-js's own: the browser forgets its session |
| `Then I should be logged in as "editor"` / `Then I should be logged in` / `should not be logged in` | The account menu of the journal's page header names the account |
| `When I log out` | The account menu, then "Logout" |
| `Then I should see the login form` / `should not see` | The journal's login form |

```gherkin
Scenario: An author logs in and out
  When I log in as "author" with the login form
  Then I should be logged in as "author"
  When I log out
  Then I should not be logged in
```

## From nothing to a green run

What the machine needs: Docker, [DDEV](https://ddev.com), git, python3, and Node.js 24 or later with npm. The site runs
in one DDEV project (a web and a database container, about 600 MB of memory together).

**1. The site.** Either way makes the same site: Open Journal Systems 3.5.0-7 with the journal "Journal of Webship
Testing" (path `testjournal`), its sections, two published issues, and the accounts `administrator`, `manager`,
`editor`, `reviewer` and `author` (each `@example.com`; see [The test site](#the-test-site)).

The pack's own build script (the one CI runs) makes it in a DDEV project; its accounts have the password
`dD.123123ddd`:

```bash
git clone https://github.com/webship/ojs-steps.git
SITE_DIR="$PWD/ojs-site" ojs-steps/.github/scripts/build-ddev-site.sh
```

The site answers at `https://ojssteps.ddev.site`, the journal at `https://ojssteps.ddev.site/index.php/testjournal`.

In the [Webship Workspace](https://github.com/webship/workspace) (container-based, DDEV by default), its plugin for this
system builds the same site in a sites folder and wires this pack into the testing setup of the site. Its accounts are
the same five, with the workspace's shared password. A new workspace has the `dev/` sites folder:

```bash
bash core/scripts/plugins.sh --require @webship.co/workspace-ojs --with-needs
bash core/scripts/plugins.sh --activate ojs --with-needs
bash core/scripts/plugins.sh --install ojs
bash dev/cmd-ojs-project.sh ojssite --install --add-users
bash dev/cmd-tools-testing.sh ojssite --run
```

That site answers at `https://ojssite.ddev.site`.

**2. A test project.**

```bash
mkdir journal-tests && cd journal-tests
npm init -y
npm install --save-dev webship-js @webship-js/ojs-steps
npx init-webship-js
```

**3. `cucumber.js`.** Add the pack's step definitions after webship-js's own, and give the world its parameters:

```javascript
requireModule: ['tsx/cjs'],
require: [
  'node_modules/webship-js/tests/step-definitions/**/*.js',
  'node_modules/@webship-js/ojs-steps/tests/step-definitions/**/*.js',
],
tags: process.env.CUCUMBER_TAGS || 'not @wip and not @must-fail',
worldParameters: {
  // The browser logs "Failed to load resource ... status of N" for a page that answers with an error status (an
  // article that does not exist), and the editorial pages for a request of their own they may not make (403).
  javascript: { mode: 'warn', levels: ['error'], ignore: 'status of (400|403|404|405|500)' },
  launchUrl: process.env.LAUNCH_URL || 'https://ojssteps.ddev.site',
  journalPath: 'testjournal',
  users: {
    administrator: { username: 'administrator', email: 'administrator@example.com', password: process.env.CMS_ADMINISTRATOR_PASSWORD || 'dD.123123ddd', name: 'Ada Admin' },
    manager: { username: 'manager', email: 'manager@example.com', password: process.env.CMS_MANAGER_PASSWORD || 'dD.123123ddd', name: 'Mina Manager' },
    editor: { username: 'editor', email: 'editor@example.com', password: process.env.CMS_EDITOR_PASSWORD || 'dD.123123ddd', name: 'Eli Editor' },
    reviewer: { username: 'reviewer', email: 'reviewer@example.com', password: process.env.CMS_REVIEWER_PASSWORD || 'dD.123123ddd', name: 'Rae Reviewer' },
    author: { username: 'author', email: 'author@example.com', password: process.env.CMS_AUTHOR_PASSWORD || 'dD.123123ddd', name: 'Ari Author' },
  },
  // The mail catcher (the default is the site's address on port 8026, DDEV's).
  mailUrl: process.env.MAIL_URL || null,
  // How long the steps wait, in ms: webship-js's waitBudget lengths (WEBSHIP_WAIT_<KIND> wins), and the pack's own
  // for a step that does a whole flow and for a mail (OJS_WAIT_LONG, OJS_WAIT_MAIL win).
  timeouts: { lookup: 5000, step: 15000, page: 30000 },
  ojs: { waits: { long: 120000, mail: 60000 } },
  // … webship-js's own parameters (minWaitTime, screenshot …)
},
```

The pack needs webship-js 2.0.23 or later: its waits are webship-js's `waitBudget`, `readUntil`, `gotoUrl`, `smartSettle`, `OWN_LENGTH` and `withinTimeLimit`.

This repository's own [`cucumber.js`](cucumber.js) is a whole example.

**4. A feature.** Copy one of the pack's features (they ship in
`node_modules/@webship-js/ojs-steps/tests/features/`) into your `tests/features/`, or write one:

```gherkin
Feature: The journal
  Scenario: A reader finds an article in the archives
    Given I am an anonymous user
    When I open the journal's archives
    And I open the issue "Testing in Practice"
    And I open the article "A Review of Waiting Strategies for Web Pages"
    Then the article should name the author "Ari Author"
```

The upload step takes a path from the folder cucumber-js runs in: a copied feature that uploads
`tests/fixtures/manuscript.pdf` needs that file (it ships in
`node_modules/@webship-js/ojs-steps/tests/fixtures/`; copy it, or give that path).

**5. Run.** Set `LAUNCH_URL` to the site's address (the default is the build script's), and run:

```bash
LAUNCH_URL=https://ojssteps.ddev.site npx cucumber-js
LAUNCH_URL=https://ojssite.ddev.site npx cucumber-js            # the Workspace's site
npx cucumber-js tests/features/review.feature                   # one feature
CUCUMBER_TAGS=@journal npx cucumber-js                          # one tag
```

## Install

```bash
npm install --save-dev webship-js @webship-js/ojs-steps
```

Then add its steps to `cucumber.js`, after those of webship-js, as in [From nothing to a green run](#from-nothing-to-a-green-run).

In the [Webship Workspace](https://webship.co/docs/webship-workspace/1.0.x) (container-based, DDEV by default), the
[`@webship.co/workspace-ojs`](https://github.com/webship/workspace-ojs) plugin builds a site and wires this pack into
its tests: see [its Install section](https://github.com/webship/workspace-ojs#install).

## Steps

Each step's JSDoc in [`tests/step-definitions/`](tests/step-definitions) gives five ways to write it and what it says
when it fails.

### Roles and access

| Step | What it does |
| --- | --- |
| `Then I should be refused access to the page` / `should not be refused` | The site's refusal page ("The current role does not have access to this operation."); a visitor gets the login form instead |
| `Then the dashboard should offer the "Needs editor" list` / `should not offer` | The lists of the dashboard's menu, which depend on the role |
| `Then the dashboard should offer the "Published" list with 4 items` | The count the menu shows for a list |

### The public journal

| Step | What it does |
| --- | --- |
| `When I open the journal's home page` / `current issue` / `archives` / `search` / `login form` / `registration form` / `about page` | Opens a page of the journal (`journalPath`) |
| `Then I should see the issue "Vol. 1 No. 2 (2026): Accounts and Roles"` / `should not see` | The issue on the page, as the site names it |
| `Then the page should list the article "…"` / `should not list` / `Then the page should list 2 articles` | The table of contents of an issue, or the search results |
| `Then the archives should list the issue "Vol. 1 No. 1 (2025)"` / `should not list` / `should list 2 issues` | The archives |
| `When I open the issue "Testing in Practice"` / `When I open the article "…"` | Clicks an issue of the archives, or an article the page lists |
| `Then I should see the article "…"` | The article's page, by its title |
| `Then the article should name the author "Ari Author"` / `have the keyword "…"` / `be published in the issue "…"` / `be published in the section "…"`, `Then the article's abstract should contain "…"` | The details of the article's page |
| `When I search the journal for "waiting"` | The search page's form, and its results |

### Registration refusals

| Step | What it does |
| --- | --- |
| `When I fill in the registration form with:` and a table `\| label \| value \|` | Fills in the fields by their labels and agrees to the privacy statement |
| `When I send the registration form` | Sends it: only ever with something the site refuses |
| `Then the registration should be refused with "The passwords do not match."` | An error the site lists for the form |
| `Then the registration form should not be sent because "Username" is required` | The browser kept the form: the required field is empty |

### The submission wizard

| Step | What it does |
| --- | --- |
| `When I start a new submission titled "…" in the "Articles" section` | The start form, filled in and begun; ends on the "Details" step |
| `When I begin a submission without filling in the form` | The start form sent empty |
| `Then the "Title" field should show the error "This field is required."` | The error under a field (or a group of choices) of the editorial forms |
| `When I type "…" in the "Abstract" rich text field` | Types into a rich text editor (title, abstract, a review's comments) by the field's label |
| `When I continue the submission` / `Then the submission should be at the "Upload Files" step` | The wizard's steps: Details, Upload Files, Contributors, For the Editors, Review |
| `When I upload the file "tests/fixtures/manuscript.pdf" as "Article Text"` | Uploads a file and says what kind it is |
| `Then the submission files should list "manuscript.pdf" as "Article Text"` | The files of the submission |
| `When I submit the submission` / `Then the submission should be complete` | "Submit", confirmed; the "Submission complete" page |

### The editorial workflow and review

| Step | What it does |
| --- | --- |
| `When I open the "Active submissions" list of the dashboard` | A list of the dashboard, by its name |
| `Then the list should hold the submission "…"` / `should not hold` | The rows of the list |
| `When I open the submission "…" from the "Needs editor" list` / `from the dashboard` | The submission's workflow, in a dialog |
| `Then the submission should be in the "Review" stage` | Submission, Review, Copyediting or Production |
| `Then I should be offered the decisions "Send for Review, Accept and Skip Review"` / `should not be offered` | The decisions the workflow offers at its stage |
| `When I record the decision "Send for Review"` / `Then the decision should be recorded with "…"` | The decision's pages (the mails, the files), "Record Decision", and its confirmation |
| `When I assign "Rae Reviewer" as a reviewer` | "Add Reviewer", the reviewer chosen, the request sent |
| `Then the reviewers should list "Rae Reviewer" with "Review Submitted"` / `should not list` | The reviewers of the round and their status |
| `When I open the review request for "…"` / `When I accept the review request` | The reviewer's request, accepted |
| `When I submit the review "…" with the recommendation "Accept Submission"` / `Then the review should be submitted` | The review form, submitted and confirmed |
| `When I remove the submission "…"` | Removes a submission a scenario made (a journal editor or manager) |
| `Given there is no submission titled "…"` / `Then there should be no submission titled "…"` | Removes one a stopped run left behind; or asserts there is none |
| `Then a mail "Invitation to review" should reach "reviewer"` | A mail of this scenario in the mail catcher, to an account's address (by its handle) or an address |

## Rules of a suite

- **Accounts are configuration.** The build makes them; a scenario never creates or deletes one, and the registration
  steps only meet refusals.
- **What a scenario makes, it removes**: a submission is removed at the end of its scenario (as a journal editor), and
  one an earlier stopped run left behind is removed first (`there is no submission titled "…"`). Name it "Webship test
  …": the build's `TIDY_ONLY=1` removes those too.
- **The published issues and articles are read, never changed.**

## What the site does that a suite meets

- The editorial pages are page components that talk to the site's REST API: a dashboard's list loads after the page,
  a submission opens in a dialog (the address gains `workflowSubmissionId=…`), a decision is recorded on a page of its
  own, then confirmed in a dialog.
- A decision's first page loads its mail to the author before it may go on; the steps wait for it (a decision sent
  before it is there is refused).
- The title, the abstract and a review's comments are rich text editors in frames; the steps type into them.
- The site's addresses carry the page after `index.php` (`/index.php/testjournal/issue/archive`).
- Mail leaves through the site's job queue, which runs with its requests; the mail step waits for it.
- A page a role may not open answers with the site's refusal page (HTTP 200); a visitor is sent to the login form.

## Users and roles

| User | Role in the journal | What they can do |
| --- | --- | --- |
| `administrator` | site administrator, journal manager | Everything, and the site's administration |
| `manager` | journal manager | The journal's settings, users, issues and every submission |
| `editor` | journal editor | The editorial lists, decisions, reviewers, removing a submission |
| `reviewer` | reviewer | The review requests sent to them |
| `author` | author | Their own submissions |

## The test site

The build script [`.github/scripts/build-ddev-site.sh`](.github/scripts/build-ddev-site.sh) makes the site in a DDEV
project of type `php` (DDEV has no type of its own for it) served by Apache, PHP 8.3, MariaDB, each container capped at
1 GB:

1. the official release archive `ojs-3.5.0-7.tar.gz`, unpacked into the docroot (`ojs/`), the files folder beside it;
2. the system's own command-line installer (`php tools/install.php`), its answers given on its input (the password in
   a file only its owner reads);
3. the address of the site, its host, its time zone and mail to DDEV's mail catcher in `config.inc.php`;
4. the test data, made with the system's own classes by [`site/tools/webshipTestSetup.php`](site/tools/webshipTestSetup.php):
   the journal "Journal of Webship Testing" (`testjournal`), the sections Articles and Reviews, the issues "Vol. 1
   No. 1 (2025): Testing in Practice" and "Vol. 1 No. 2 (2026): Accounts and Roles" (current) with two made-up
   articles each, and the five accounts with their roles;
5. the search index.

The test data tool ships in the npm package too (`site/`): the Webship Workspace's builder takes it from there.

Settings: `PROJECT_NAME`, `SITE_DIR`, `PHP_VERSION`, `APP_VERSION`, `ACCOUNT_PASSWORD`, `MEMORY_LIMIT`, `START_LOCK`;
`ACCOUNTS_ONLY=1` makes the accounts again, `COUNTS_ONLY=1` prints what the site holds, `TIDY_ONLY=1` removes the
submissions a stopped run left behind.

## Not covered

- Copyediting and production (galleys, scheduling an article into an issue, publishing it), revisions, discussions,
  the journal's settings and its users (read only through access checks), subscriptions and payments, DOIs, statistics,
  plugins and their gallery, other themes than the default one, and more than one journal per site.

## Licence

MIT, see [LICENSE](LICENSE).

---

Logo: [Simple Icons](https://simpleicons.org) 16.37.0 has no icon for this system; the pack shows a plain journal mark
drawn for it (an open book, #1E6292).
