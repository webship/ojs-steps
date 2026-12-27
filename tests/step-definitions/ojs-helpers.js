'use strict';

// Shared helpers for the step files of this pack.
//
// Not a step file: it registers no step definitions and no hooks. It holds the
// plumbing the steps use and that a project can require for its own steps:
// the wait budget, the addresses of the journal, the users registry and the
// session cache, the login form, the dialogs of the editorial pages, rich text
// fields, and the mail catcher.
//
// The site has two faces. The public journal (home, current issue, archives,
// an article, search, login, registration) is made of server-rendered pages.
// The editorial side (the dashboards, the submission wizard, a submission's
// workflow, a decision, the reviewer's pages) is made of page components that
// talk to the site's REST API: a step waits on what the person waits on (a
// heading, a step of the wizard, a dialog, a notice) and never sleeps.
//
// Everything builds on webship-js's own helpers (`gotoUrl`, `friendly`) so the
// steps fail the way the core webship-js steps do.

const { friendly, waitBudget, readUntil, gotoUrl, withinTimeLimit } = require('webship-js/tests/step-definitions/webship');

/**
 * The per-assertion wait budget: webship-js's step length, `waitBudget(world, 'step')` (WEBSHIP_WAIT_STEP, then
 * worldParameters.timeouts.step of cucumber.js: 15 seconds there), kept below webship-js's step timeout.
 */
function budget(world) {
  return waitBudget(world, 'step');
}

/** The longer wait of a page that does a lot (a submission completed, a review sent): webship-js's page length. */
function pageBudget(world) {
  return waitBudget(world, 'page');
}

/**
 * How long a step that does a whole flow may take (a login, a submission, a decision, a mail), past webship-js's 45 s
 * step timeout: OJS_WAIT_LONG, then worldParameters.ojs.waits.long of cucumber.js (ms), else the page length.
 */
function longBudget(world) {
  return packWait(world, 'long');
}

/** How long a mail may take to reach the mail catcher (it leaves through the job queue): OJS_WAIT_MAIL, then
 * worldParameters.ojs.waits.mail (ms), else the page length. Keep it below `long`. */
function mailBudget(world) {
  return packWait(world, 'mail');
}

/** A length of the pack's own: OJS_WAIT_<NAME>, then worldParameters.ojs.waits.<name> (ms), else the page length. */
function packWait(world, name) {
  const fromEnv = Number(process.env[`OJS_WAIT_${name.toUpperCase()}`]);
  const params = world && world.parameters && world.parameters.ojs;
  const fromConfig = Number(params && params.waits && params.waits[name]);
  return fromEnv > 0 ? fromEnv : fromConfig > 0 ? fromConfig : pageBudget(world);
}

/**
 * A step that does a whole flow: defined with webship-js's OWN_LENGTH (no cucumber time limit of its own) and bounded
 * by withinTimeLimit to longBudget(), so a site that stopped answering ends it with a plain failure. The wrapper keeps
 * the step function's arity, which cucumber checks against the step's parameters.
 */
function long(fn) {
  const wrapped = function (...args) {
    return withinTimeLimit(longBudget(this), 'The step', () => fn.apply(this, args));
  };
  Object.defineProperty(wrapped, 'length', { value: fn.length });
  return wrapped;
}

/** Escape a literal string for use in a RegExp. */
function escapeRegExp(text) {
  return String(text).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** White space collapsed and trimmed. */
function clean(text) {
  return String(text === null || text === undefined ? '' : text).replace(/\s+/g, ' ').trim();
}

/** A list for an error message: `"a", "b", "c"` or `(none)`. */
function listed(values) {
  const items = [...new Set((values || []).map(clean).filter(Boolean))];
  return items.length ? items.map((item) => `"${item}"`).join(', ') : '(none)';
}

/** The site root without a trailing slash. */
function siteRoot(world) {
  return String(world.launchUrl || (world.parameters && world.parameters.launchUrl) || '').replace(/\/+$/, '');
}

/** The path of the journal (`worldParameters.journalPath`, testjournal). */
function journalPath(world) {
  return String((world.parameters && world.parameters.journalPath) || 'testjournal').replace(/^\/+|\/+$/g, '');
}

/**
 * An address of the journal: `journalUrl(world, 'issue/archive')` gives
 * https://site/index.php/testjournal/issue/archive. `index` instead of the
 * journal's path gives an address of the site itself.
 */
function journalUrl(world, page, { site = false } = {}) {
  const base = `${siteRoot(world)}/index.php/${site ? 'index' : journalPath(world)}`;
  return page ? `${base}/${String(page).replace(/^\/+/, '')}` : base;
}

/**
 * Open an address with webship-js's gotoUrl (friendly errors for a refused connection or an unknown host; one more
 * load when the machine's network changed) and wait for the page to load. Returns the answer of the page's document
 * as webship-js records it (`{ status() }`), or null.
 */
async function open(world, url) {
  await gotoUrl(world.page, url);
  await world.page.waitForLoadState('load', { timeout: budget(world) }).catch(() => {});
  const status = world._lastResponseStatus;
  return status ? { status: () => status } : null;
}

/**
 * Wait until `read()` gives a value `check()` accepts, and return it; fail with
 * `explain(lastValue)` (a friendly error) when the budget runs out.
 */
async function eventually(world, read, check, explain, timeout) {
  let value;
  const reading = async () => {
    try {
      value = await read();
    } catch (e) {
      value = { error: e };
    }
    return value;
  };
  // webship-js's readUntil reads again until the check holds, bounded by the step's time limit.
  await readUntil(world, reading, (v) => check(v), timeout || budget(world));
  if (check(value)) return value;
  throw explain(value);
}

// ---------------------------------------------------------------------------
// Accounts and sessions
// ---------------------------------------------------------------------------

/** An account of the users registry (`worldParameters.users`), by its handle. */
function resolveUser(world, handle) {
  const users = (world.parameters && world.parameters.users) || {};
  const entry = users[handle];
  if (!entry) {
    throw friendly({
      message: `The user "${handle}" is not in the users registry. Known users: ${Object.keys(users).join(', ') || '(none)'}.`,
      hint: `Add it to worldParameters.users in cucumber.js: users: { ${handle}: { username: '${handle}', email: '${handle}@example.com', password: process.env.CMS_${String(handle).toUpperCase()}_PASSWORD, name: 'Given Family' } }. The account itself is made by the build of the site, never by a feature.`,
    });
  }
  if (!entry.username || !entry.password) {
    throw friendly({
      message: `The user "${handle}" has no ${entry.password ? 'user name' : 'password'} in the users registry.`,
      hint: `Set worldParameters.users.${handle}.username and .password in cucumber.js.`,
    });
  }
  return { handle, username: entry.username, email: entry.email || '', password: entry.password, name: entry.name || '' };
}

const SESSIONS = new Map();

/** Session reuse is on unless `worldParameters.reuseSessions` is false. */
function reuseSessions(world) {
  return !(world.parameters && world.parameters.reuseSessions === false);
}

const LOGIN_HINT = 'The login form is at /index.php/<journal>/login: the fields "Username or Email" and "Password", the "Keep me logged in" box and the "Login" button. Check launchUrl and journalPath in cucumber.js.';

/** The user name the page header names (the account menu of the public pages), or '' for a visitor. */
async function headerAccount(world) {
  return world.page.evaluate(() => {
    const link = document.querySelector('#navigationUser > li.profile > a[data-toggle="dropdown"], .pkp_navigation_user > li.profile > a[data-toggle="dropdown"]');
    if (link) return (link.childNodes[0] ? link.childNodes[0].textContent : link.textContent).replace(/\s+/g, ' ').trim();
    const current = window.pkp && window.pkp.currentUser;
    return current && current.username ? current.username : '';
  });
}

/** Who is signed in: the user name the journal's home page names, or '' (the home page is opened). */
async function signedInAs(world) {
  await open(world, journalUrl(world));
  return headerAccount(world);
}

/** The refusal of the login page (`.pkp_form_error`), or ''. */
async function loginError(world) {
  return world.page.evaluate(() => {
    const el = document.querySelector('form#login .pkp_form_error, .pkp_form_error');
    return el ? el.textContent.replace(/\s+/g, ' ').trim() : '';
  });
}

/**
 * Send the login form with a user name and a password; returns the refusal of
 * the page ('' when the site took the login and left the login page).
 */
async function submitLogin(world, { username, password }, { remember = false } = {}) {
  const page = world.page;
  await open(world, journalUrl(world, 'login'));
  const form = page.locator('form#login');
  await form.waitFor({ state: 'visible', timeout: budget(world) }).catch(() => {
    throw friendly({ message: `No login form at ${page.url()}.`, hint: LOGIN_HINT });
  });
  await form.locator('#username').fill(username);
  await form.locator('#password').fill(password);
  const box = form.locator('#remember');
  if (await box.count()) await box.setChecked(remember);
  await Promise.all([
    page.waitForURL((url) => !/\/login\/?$/.test(url.pathname), { timeout: budget(world) }).catch(() => {}),
    form.getByRole('button', { name: 'Login' }).click(),
  ]);
  await page.waitForLoadState('load', { timeout: budget(world) }).catch(() => {});
  return /\/login(\/signIn)?\/?$/.test(new URL(page.url()).pathname) ? (await loginError(world)) || 'the login page came back' : '';
}

/** End the session in the browser (cookies) and forget the cached one of the scenario. */
async function forgetSession(world) {
  if (world.__ojsSessionKey) SESSIONS.delete(world.__ojsSessionKey);
  world.__ojsSessionKey = null;
}

/**
 * Log in as an account of the users registry: the session of an earlier login
 * of the run is taken over when it still holds, otherwise the login form is
 * used. Ends on the journal's home page with the account signed in.
 */
async function logInAs(world, handle, { form = false } = {}) {
  const user = resolveUser(world, handle);
  const key = `${siteRoot(world)}|${user.username}`;
  const context = world.page.context();
  if (!form && reuseSessions(world) && SESSIONS.has(key)) {
    await context.clearCookies();
    await context.addCookies(SESSIONS.get(key));
    if ((await signedInAs(world)) === user.username) {
      world.__ojsSessionKey = key;
      return user;
    }
    SESSIONS.delete(key);
  }
  await context.clearCookies();
  const refusal = await submitLogin(world, user);
  if (refusal) {
    throw friendly({
      message: `Could not log in as "${handle}" (${user.username}): ${refusal}`,
      hint: 'Check the user name and the password of the account in worldParameters.users, and that the build of the site made the account (ACCOUNTS_ONLY=1 .github/scripts/build-ddev-site.sh makes them again).',
    });
  }
  if (reuseSessions(world)) {
    SESSIONS.set(key, await context.cookies());
    world.__ojsSessionKey = key;
  }
  return user;
}

// ---------------------------------------------------------------------------
// The editorial pages
// ---------------------------------------------------------------------------

/** The dialogs open on the page, outermost first. */
function dialogs(world) {
  return world.page.locator('[role="dialog"]').filter({ visible: true });
}

/** The innermost open dialog (the last one opened). */
function topDialog(world) {
  return dialogs(world).last();
}

/** The text of the open dialogs, for an error message. */
async function dialogText(world) {
  const texts = await dialogs(world).allInnerTexts().catch(() => []);
  return texts.map(clean).map((t) => (t.length > 300 ? `${t.slice(0, 300)}…` : t)).join(' | ') || '(no dialog)';
}

/** The visible buttons of a locator's scope, by their names, for an error message. */
async function buttonNames(scope) {
  return scope.getByRole('button').filter({ visible: true }).evaluateAll((els) => els.map((el) => (el.getAttribute('aria-label') || el.textContent || '').replace(/\s+/g, ' ').trim()).filter(Boolean)).catch(() => []);
}

/** The notices the editorial pages show at the top (".app__notifications"), newest last. */
async function notices(world) {
  return world.page.locator('.app__notifications, .pkp_notification, [role="status"]').filter({ visible: true }).allInnerTexts().then((all) => all.map(clean).filter(Boolean)).catch(() => []);
}

/**
 * A rich text field (an editor in a frame), found by its label: the frame of
 * the editor is `<id of the field>_ifr`. Returns the body of the editor.
 */
async function richTextBody(world, label) {
  const page = world.page;
  const scope = (await dialogs(world).count()) ? topDialog(world) : page;
  const field = scope.locator('label').filter({ hasText: new RegExp(`^\\s*${escapeRegExp(label)}\\b`) }).filter({ visible: true }).first();
  const id = await field.getAttribute('for', { timeout: budget(world) }).catch(() => null);
  let frameId = id ? `${id}_ifr` : null;
  if (!frameId) {
    // The review form labels its editors with a sentence; its frames are named after the field (comments-...).
    const frames = await page.locator('iframe[id$="_ifr"]').filter({ visible: true }).evaluateAll((els) => els.map((el) => el.id));
    frameId = frames.find((f) => f.toLowerCase().startsWith(String(label).toLowerCase().replace(/\s+/g, ''))) || null;
    if (!frameId) {
      const labels = await scope.locator('label').filter({ visible: true }).allInnerTexts().catch(() => []);
      throw friendly({
        message: `No rich text field "${label}" on ${page.url()}. Fields: ${listed(labels.map((l) => l.replace(/\*?\s*Required$/, '')))}; editors: ${listed(frames)}.`,
        hint: 'Name the field by its label as the page shows it ("Title", "Abstract"), or by the start of its editor\'s name ("comments").',
      });
    }
  }
  const body = page.frameLocator(`#${frameId.replace(/([:.[\]])/g, '\\$1')}`).locator('body');
  await body.waitFor({ state: 'attached', timeout: budget(world) });
  return body;
}

// ---------------------------------------------------------------------------
// Mail
// ---------------------------------------------------------------------------

/** The mail catcher's address (`worldParameters.mailUrl`, by default the site's address on port 8026). */
function mailUrl(world) {
  const configured = world.parameters && world.parameters.mailUrl;
  if (configured) return String(configured).replace(/\/+$/, '');
  try {
    const url = new URL(siteRoot(world));
    url.port = '8026';
    return url.origin;
  } catch {
    return '';
  }
}

/** The messages of the mail catcher whose subject contains a text, sent to an address, newest first. */
async function mailsTo(world, address, subject) {
  const query = `to:"${address}" subject:"${subject}"`;
  const response = await world.page.context().request.get(`${mailUrl(world)}/api/v1/search?query=${encodeURIComponent(query)}&limit=50`, { ignoreHTTPSErrors: true, timeout: budget(world) });
  if (!response.ok()) throw new Error(`the mail catcher answered ${response.status()}`);
  const json = await response.json();
  return (json.messages || []).map((m) => ({ subject: m.Subject, to: (m.To || []).map((t) => t.Address), created: Date.parse(m.Created) }));
}

module.exports = {
  budget,
  pageBudget,
  longBudget,
  mailBudget,
  long,
  escapeRegExp,
  clean,
  listed,
  siteRoot,
  journalPath,
  journalUrl,
  open,
  eventually,
  resolveUser,
  LOGIN_HINT,
  headerAccount,
  signedInAs,
  loginError,
  submitLogin,
  forgetSession,
  logInAs,
  dialogs,
  topDialog,
  dialogText,
  buttonNames,
  notices,
  richTextBody,
  mailUrl,
  mailsTo,
  SESSIONS,
};
