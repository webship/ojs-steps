'use strict';

// The session: logging in by a handle of the users registry or by a user name
// and a password, the refusal of the login form, logging out, who is signed
// in, and the pages a role may not open.
//
// Accounts are configuration, not test data: they are listed in cucumber.js
// (`worldParameters.users`) and made once by the build of the site. A feature
// never creates or deletes users.

const { Given, When, Then } = require('@cucumber/cucumber');
const { friendly } = require('webship-js/tests/step-definitions/webship');
const {
  budget,
  clean,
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
  long,
} = require('./ojs-helpers');
const { OWN_LENGTH } = require('webship-js/tests/step-definitions/webship');

/**
 * Log in as an account of the users registry (`worldParameters.users` in
 * cucumber.js), by its handle. An account that logged in earlier in the run
 * takes its session over; otherwise the step logs in through the login form.
 * The browser ends on the journal's home page.
 *
 * Example #1: Given I am a logged in user with the "editor" user
 * Example #2: Given we are a logged in user with the "author" user
 * Example #3: Given I am a logged in user with "reviewer"
 * Example #4: And I am a logged in user with the "manager" user
 * Example #5: Given I am a logged in user with the "administrator" user
 */
Given(/^(I am |we are )*a logged in user with( the)* "([^"]*)"( user)*$/, OWN_LENGTH, long(async function (pronounCase, theCase, handle, userCase) {
  await logInAs(this, handle);
}));

/**
 * Log in through the login form as an account of the users registry, as a
 * person does: a new session, never one taken over. The step fails when the
 * site refuses the login.
 *
 * Example #1: When I log in as "author" with the login form
 * Example #2: When we log in as "editor" with the login form
 * Example #3: And I log in as "reviewer" with the login form
 * Example #4: When I log in as "manager" with the login form
 * Example #5: Given I log in as "administrator" with the login form
 */
When(/^(I |we )*log in as "([^"]*)" with the login form$/, OWN_LENGTH, long(async function (pronounCase, handle) {
  await logInAs(this, handle, { form: true });
}));

/**
 * Log in through the login form as an account of the users registry, with its
 * email address instead of its user name (the form takes either). The step
 * fails when the site refuses the login.
 *
 * Example #1: When I log in as "editor" with its email address
 * Example #2: When we log in as "author" with its email address
 * Example #3: And I log in as "reviewer" with its email address
 * Example #4: When I log in as "manager" with its email address
 * Example #5: Given I log in as "administrator" with its email address
 */
When(/^(I |we )*log in as "([^"]*)" with its email address$/, OWN_LENGTH, long(async function (pronounCase, handle) {
  const user = resolveUser(this, handle);
  if (!user.email) throw friendly({ message: `The user "${handle}" has no email address in the users registry.`, hint: `Set worldParameters.users.${handle}.email in cucumber.js.` });
  await this.page.context().clearCookies();
  await forgetSession(this);
  const refusal = await submitLogin(this, { username: user.email, password: user.password });
  if (refusal) throw friendly({ message: `The login form refused "${handle}" by its email address (${user.email}): ${refusal}`, hint: 'Check the email address and the password of the account in worldParameters.users.' });
}));

/**
 * Send the login form with a user name (or an email address) and a password.
 * The step does not expect the login to succeed: assert the outcome with the
 * next step.
 *
 * Example #1: When I log in with the username "author" and the password "Not-the-password-1"
 * Example #2: When we log in with the username "nobody" and the password "Whatever-123!"
 * Example #3: And I log in with the username "editor@example.com" and the password "Wrong-password-2"
 * Example #4: When I log in with the username "reviewer" and the password "wrong"
 * Example #5: When we log in with the username "no-such-account" and the password "Nothing-at-all-1!"
 */
When(/^(I |we )*log in with the username "([^"]*)" and the password "([^"]*)"$/, OWN_LENGTH, long(async function (pronounCase, username, password) {
  await this.page.context().clearCookies();
  await forgetSession(this);
  await submitLogin(this, { username, password });
}));

/**
 * Assert the refusal the login page shows after a login it did not take.
 *
 * Example #1: Then the login should be refused with "Invalid username/email or password. Please try again."
 * Example #2: Then the login should be refused with "Invalid username/email or password"
 * Example #3: And the login should be refused with "Please try again."
 * Example #4: Then the login should be refused with "Invalid username"
 * Example #5: And the login should be refused with "or password"
 */
Then(/^the login should be refused with "([^"]*)"$/, async function (expected) {
  const found = await eventually(this, () => loginError(this), (text) => typeof text === 'string' && text.includes(expected),
    (text) => friendly({
      message: `Expected the login page to refuse the login with "${expected}", found ${text && typeof text === 'string' ? `"${text}"` : 'no refusal'} (${this.page.url()}).`,
      hint: 'The refusal shows above the login form after a login the site did not take. Send the form first (I log in with the username "..." and the password "...").',
    }));
  return found;
});

/**
 * Log out as a person does: the account menu of the page header, then its
 * "Logout" link. The session ends on the server.
 *
 * Example #1: When I log out
 * Example #2: When we log out
 * Example #3: And I log out
 * Example #4: Then I log out
 * Example #5: Given I log out
 */
When(/^(I |we )*log out$/, async function (pronounCase) {
  const page = this.page;
  await forgetSession(this);
  await open(this, journalUrl(this));
  const menu = page.locator('#navigationUser > li.profile > a[data-toggle="dropdown"]');
  if (!(await menu.count())) {
    throw friendly({ message: `The page header has no account menu (${page.url()}): is anybody logged in?`, hint: 'Log in first (I am a logged in user with the "..." user). The account menu is the user name at the top of the journal\'s pages.' });
  }
  await menu.click();
  const logout = page.locator('#navigationUser').getByRole('link', { name: 'Logout' });
  await logout.waitFor({ state: 'visible', timeout: budget(this) });
  await Promise.all([page.waitForURL(/\/login|\/index$|\/index\.php\/[^/]+\/?$/, { timeout: budget(this) }).catch(() => {}), logout.click()]);
  await page.waitForLoadState('load').catch(() => {});
});

/**
 * Assert that an account is (or is not) signed in: the page header of the
 * journal names it in its account menu.
 *
 * Example #1: Then I should be logged in
 * Example #2: Then I should not be logged in
 * Example #3: And we should be logged in
 * Example #4: And I should not be logged in
 * Example #5: Then we should not be logged in
 */
Then(/^(I |we )*should( not)* be logged in$/, async function (pronounCase, notCase) {
  const who = await signedInAs(this);
  if (!notCase && !who) throw friendly({ message: 'Expected an account to be signed in, but the journal\'s pages show "Login" and "Register".', hint: 'Log in first, and check that the login was not refused.' });
  if (notCase && who) throw friendly({ message: `Expected nobody to be signed in, but the page header names "${who}".`, hint: 'Log out first (I log out), or start the scenario with "Given I am an anonymous user".' });
});

/**
 * Assert which account is signed in, by its handle in the users registry: the
 * page header of the journal names its user name.
 *
 * Example #1: Then I should be logged in as "author"
 * Example #2: And we should be logged in as "editor"
 * Example #3: Then I should be logged in as "reviewer"
 * Example #4: And I should be logged in as "manager"
 * Example #5: Then I should be logged in as "administrator"
 */
Then(/^(I |we )*should be logged in as "([^"]*)"$/, async function (pronounCase, handle) {
  const user = resolveUser(this, handle);
  const who = await signedInAs(this);
  if (who !== user.username) {
    throw friendly({ message: `Expected "${user.username}" (${handle}) to be signed in, but ${who ? `the page header names "${who}"` : 'nobody is'}.`, hint: 'Log in as that account first (I am a logged in user with the "..." user).' });
  }
});

/**
 * Assert that the browser shows the login form of the journal (a page that
 * needs an account sends a visitor there).
 *
 * Example #1: Then I should see the login form
 * Example #2: Then I should not see the login form
 * Example #3: And we should see the login form
 * Example #4: And I should not see the login form
 * Example #5: Then we should see the login form
 */
Then(/^(I |we )*should( not)* see the login form$/, async function (pronounCase, notCase) {
  const form = this.page.locator('form#login');
  if (notCase) {
    if (await form.isVisible()) throw friendly({ message: `Expected no login form, but ${this.page.url()} shows one.`, hint: 'The site sends a visitor to the login form when a page needs an account.' });
    return;
  }
  await form.waitFor({ state: 'visible', timeout: budget(this) }).catch(() => {
    throw friendly({ message: `Expected the login form, but ${this.page.url()} shows none.`, hint: LOGIN_HINT });
  });
});

/**
 * Assert that the site refused the page to the signed-in account's role: its
 * "access denied" page ("The current role does not have access to this
 * operation."). A visitor is sent to the login form instead.
 *
 * Example #1: Then I should be refused access to the page
 * Example #2: Then I should not be refused access to the page
 * Example #3: And we should be refused access to the page
 * Example #4: And I should not be refused access to the page
 * Example #5: Then we should be refused access to the page
 */
Then(/^(I |we )*should( not)* be refused access to the page$/, async function (pronounCase, notCase) {
  const page = this.page;
  const read = () => page.evaluate(() => {
    const denied = /authorizationDenied/.test(location.pathname) || document.body.classList.contains('pkp_op_authorizationDenied');
    const text = document.querySelector('.page_message .description');
    return { denied, text: text ? text.textContent.replace(/\s+/g, ' ').trim() : '', url: location.href };
  });
  const state = await read();
  if (!notCase && !state.denied) {
    throw friendly({ message: `Expected the site to refuse the page to this role, but it showed ${state.url}.`, hint: 'The refusal page says "The current role does not have access to this operation."; a visitor is sent to the login form instead (I should see the login form).' });
  }
  if (notCase && state.denied) {
    throw friendly({ message: `Expected the page to open, but the site refused it: "${clean(state.text)}" (${state.url}).`, hint: 'Check the role of the signed-in account (worldParameters.users and the build of the site).' });
  }
});
