'use strict';

// The public journal: the home page, the current issue and its table of
// contents, the archives, an issue, an article's page, the search, and the
// registration form's refusals.
//
// The registration steps only ever send the form with something the site
// refuses (a user name or an email address in use, passwords that differ): a
// feature never creates an account.

const { When, Then } = require('@cucumber/cucumber');
const { friendly, waitBudget } = require('webship-js/tests/step-definitions/webship');
const { budget, clean, listed, escapeRegExp, journalUrl, open, eventually } = require('./ojs-helpers');

/** The titles of the articles a page lists (an issue's table of contents, the search results). */
async function listedArticles(world) {
  return world.page.locator('.obj_article_summary .title a, .obj_article_summary h3 a, .obj_article_summary h4 a').allInnerTexts().then((all) => [...new Set(all.map(clean))]).catch(() => []);
}

/** The heading of the issue the page shows: "Vol. 1 No. 2 (2026): Accounts and Roles". */
async function issueHeading(world) {
  return world.page.evaluate(() => {
    const parts = [];
    const crumb = document.querySelector('.cmp_breadcrumbs .current span, .cmp_breadcrumbs li.current');
    const current = document.querySelector('.current_issue_title, .page_issue .page_title, #homepageIssue + * .current_issue_title');
    if (current) parts.push(current.textContent);
    if (crumb) parts.push(crumb.textContent);
    const h1 = document.querySelector('.page_issue h1');
    if (h1) parts.push(h1.textContent);
    return parts.map((p) => p.replace(/\s+/g, ' ').trim()).filter(Boolean);
  });
}

/**
 * Open a page of the public journal, as its navigation menu and links take a
 * reader there: the home page, the current issue, the archives, the search,
 * the login form, the registration form, or the "About the Journal" page.
 *
 * Example #1: When I open the journal's home page
 * Example #2: When I open the journal's current issue
 * Example #3: And I open the journal's archives
 * Example #4: When we open the journal's search
 * Example #5: When I open the journal's registration form
 */
When(/^(I |we )*open the journal's (home page|current issue|archives|search|login form|registration form|about page)$/, async function (pronounCase, which) {
  const paths = { 'home page': '', 'current issue': 'issue/current', archives: 'issue/archive', search: 'search', 'login form': 'login', 'registration form': 'user/register', 'about page': 'about' };
  const response = await open(this, journalUrl(this, paths[which]));
  if (response && response.status() >= 400) {
    throw friendly({ message: `The journal's ${which} answered ${response.status()} (${this.page.url()}).`, hint: 'Check launchUrl and journalPath in cucumber.js, and that the journal is enabled.' });
  }
});

/**
 * Assert the issue the page shows (the home page's "Current Issue", an issue's
 * page), by its identification as the site prints it: volume, number, year and
 * the issue's title.
 *
 * Example #1: Then I should see the issue "Vol. 1 No. 2 (2026): Accounts and Roles"
 * Example #2: Then I should see the issue "Vol. 1 No. 1 (2025)"
 * Example #3: And we should see the issue "Accounts and Roles"
 * Example #4: Then I should not see the issue "Vol. 1 No. 1 (2025)"
 * Example #5: And I should see the issue "Vol. 1 No. 2 (2026)"
 */
Then(/^(I |we )*should( not)* see the issue "([^"]*)"$/, async function (pronounCase, notCase, issue) {
  const headings = await issueHeading(this);
  const found = headings.some((h) => h.includes(issue));
  if (!notCase && !found) throw friendly({ message: `Expected the issue "${issue}", but the page shows ${listed(headings)} (${this.page.url()}).`, hint: 'An issue is named the way the site prints it: "Vol. 1 No. 2 (2026): Title". Open the current issue or an issue of the archives first.' });
  if (notCase && found) throw friendly({ message: `Expected another issue than "${issue}", but the page shows it (${this.page.url()}).`, hint: 'The home page shows the current issue: the newest one published and marked current.' });
});

/**
 * Assert that the table of contents of the issue on the page (or the search
 * results) lists an article, by its title.
 *
 * Example #1: Then the page should list the article "Role-Based Access in Editorial Systems"
 * Example #2: Then the page should not list the article "Readable Failure Messages in Browser Tests"
 * Example #3: And the page should list the article "Test Data That Cleans Up After Itself"
 * Example #4: Then the page should list the article "A Review of Waiting Strategies for Web Pages"
 * Example #5: And the page should not list the article "An Article That Does Not Exist"
 */
Then(/^the page should( not)* list the article "([^"]*)"$/, async function (notCase, title) {
  const titles = await eventually(this, () => listedArticles(this), (all) => Array.isArray(all) && (notCase ? true : all.includes(title)),
    (all) => friendly({ message: `Expected the page to list the article "${title}", but it lists ${listed(Array.isArray(all) ? all : [])} (${this.page.url()}).`, hint: 'The table of contents of an issue and the search results list articles by their titles.' }), notCase ? 1 : undefined);
  if (notCase && titles.includes(title)) {
    throw friendly({ message: `Expected the page not to list the article "${title}", but it does (${this.page.url()}).`, hint: 'A published article stays in its issue until it is unpublished.' });
  }
});

/**
 * Assert how many articles the page lists (an issue's table of contents, the
 * search results).
 *
 * Example #1: Then the page should list 2 articles
 * Example #2: Then the page should list 1 article
 * Example #3: And the page should list 0 articles
 * Example #4: Then the page should list 4 articles
 * Example #5: And the page should list 2 articles
 */
Then(/^the page should list (\d+) articles?$/, async function (count) {
  const wanted = Number(count);
  await eventually(this, () => listedArticles(this), (all) => Array.isArray(all) && all.length === wanted,
    (all) => friendly({ message: `Expected the page to list ${wanted} article(s), but it lists ${Array.isArray(all) ? all.length : 0}: ${listed(Array.isArray(all) ? all : [])} (${this.page.url()}).`, hint: 'Each article of an issue or of the search results is one entry; check the issue or the search words.' }));
});

/**
 * Assert that the archives list an issue (by its identification or its
 * title), or how many issues they list.
 *
 * Example #1: Then the archives should list the issue "Vol. 1 No. 1 (2025)"
 * Example #2: Then the archives should list the issue "Accounts and Roles"
 * Example #3: And the archives should not list the issue "Vol. 9 No. 9 (2099)"
 * Example #4: Then the archives should list the issue "Testing in Practice"
 * Example #5: And the archives should list the issue "Vol. 1 No. 2 (2026)"
 */
Then(/^the archives should( not)* list the issue "([^"]*)"$/, async function (notCase, issue) {
  const issues = await this.page.locator('.issues_archive .obj_issue_summary').allInnerTexts().then((all) => all.map(clean));
  if (!issues.length && !/issue\/archive/.test(this.page.url())) {
    throw friendly({ message: `The page is not the archives (${this.page.url()}).`, hint: 'Open them first: When I open the journal\'s archives.' });
  }
  const found = issues.some((text) => text.includes(issue));
  if (!notCase && !found) throw friendly({ message: `Expected the archives to list the issue "${issue}", but they list ${listed(issues)}.`, hint: 'Only published issues are in the archives; an issue is named "Vol. 1 No. 1 (2025)" or by its title.' });
  if (notCase && found) throw friendly({ message: `Expected the archives not to list the issue "${issue}", but they do.`, hint: 'An issue leaves the archives when it is unpublished.' });
});

/**
 * Assert how many issues the archives list.
 *
 * Example #1: Then the archives should list 2 issues
 * Example #2: Then the archives should list 1 issue
 * Example #3: And the archives should list 2 issues
 * Example #4: Then the archives should list 0 issues
 * Example #5: And the archives should list 3 issues
 */
Then(/^the archives should list (\d+) issues?$/, async function (count) {
  const issues = await this.page.locator('.issues_archive .obj_issue_summary').allInnerTexts().then((all) => all.map(clean));
  if (issues.length !== Number(count)) {
    throw friendly({ message: `Expected the archives to list ${count} issue(s), but they list ${issues.length}: ${listed(issues)} (${this.page.url()}).`, hint: 'Open the archives first; only published issues are listed.' });
  }
});

/**
 * Open an issue from the archives, or an article from the page (an issue's
 * table of contents, the search results), by its title, as a reader clicks it.
 *
 * Example #1: When I open the issue "Testing in Practice"
 * Example #2: When I open the article "Role-Based Access in Editorial Systems"
 * Example #3: And we open the article "A Review of Waiting Strategies for Web Pages"
 * Example #4: When I open the issue "Vol. 1 No. 1 (2025)"
 * Example #5: And I open the article "Readable Failure Messages in Browser Tests"
 */
When(/^(I |we )*open the (issue|article) "([^"]*)"$/, async function (pronounCase, kind, title) {
  const page = this.page;
  const scope = kind === 'issue' ? page.locator('.obj_issue_summary').filter({ hasText: title }) : page.locator('.obj_article_summary').filter({ has: page.getByRole('link', { name: title, exact: true }) });
  const link = kind === 'issue' ? scope.locator('a.title, h2 a').first() : scope.getByRole('link', { name: title, exact: true }).first();
  if (!(await link.count())) {
    const names = kind === 'issue' ? await page.locator('.obj_issue_summary').allInnerTexts() : await listedArticles(this);
    throw friendly({ message: `No ${kind} "${title}" on ${page.url()}. Found: ${listed(names)}.`, hint: kind === 'issue' ? 'Open the archives first (When I open the journal\'s archives).' : 'Open an issue or search first: the step clicks the title of an article the page lists.' });
  }
  await Promise.all([page.waitForURL(kind === 'issue' ? /\/issue\/view\// : /\/article\/view\//, { timeout: budget(this) }), link.click()]);
  await page.waitForLoadState('load').catch(() => {});
});

/**
 * Assert the article page the browser shows: its title (the page's heading).
 *
 * Example #1: Then I should see the article "Role-Based Access in Editorial Systems"
 * Example #2: Then we should see the article "Readable Failure Messages in Browser Tests"
 * Example #3: And I should see the article "Test Data That Cleans Up After Itself"
 * Example #4: Then I should see the article "A Review of Waiting Strategies for Web Pages"
 * Example #5: And we should see the article "Role-Based Access in Editorial Systems"
 */
Then(/^(I |we )*should see the article "([^"]*)"$/, async function (pronounCase, title) {
  const heading = this.page.locator('.obj_article_details h1.page_title, h1.page_title');
  const text = clean(await heading.first().innerText({ timeout: budget(this) }).catch(() => ''));
  if (text !== title) {
    throw friendly({ message: `Expected the article "${title}", but ${text ? `the page shows "${text}"` : 'the page is not an article'} (${this.page.url()}).`, hint: 'Open the article first (When I open the article "...").' });
  }
});

/**
 * Assert a detail of the article page: an author, a keyword, a phrase of the
 * abstract, the issue or the section it was published in.
 *
 * Example #1: Then the article should name the author "Ari Author"
 * Example #2: Then the article should have the keyword "test automation"
 * Example #3: And the article's abstract should contain "made-up study"
 * Example #4: Then the article should be published in the issue "Vol. 1 No. 1 (2025): Testing in Practice"
 * Example #5: And the article should be published in the section "Reviews"
 */
Then(/^the article(?:'s abstract)* should (name the author|have the keyword|contain|be published in the issue|be published in the section) "([^"]*)"$/, async function (what, value) {
  const page = this.page;
  const read = (selector) => page.locator(selector).first().innerText({ timeout: budget(this) }).then(clean).catch(() => '');
  let found;
  let ok;
  if (what === 'name the author') {
    found = await page.locator('.item.authors .name').allInnerTexts().then((all) => all.map(clean)).catch(() => []);
    ok = found.includes(value);
  } else if (what === 'have the keyword') {
    const text = (await read('.item.keywords .value')) || (await read('.item.keywords')).replace(/^Keywords:\s*/, '');
    found = text.split(/\s*[,;]\s*/).filter(Boolean);
    ok = found.includes(value);
  } else if (what === 'contain') {
    found = [await read('.item.abstract')];
    ok = found[0].includes(value);
  } else if (what === 'be published in the issue') {
    found = [await read('.item.issue .sub_item:first-child .value, .item.issue .title')];
    ok = found[0].includes(value);
  } else {
    found = [(await read('.item.issue .sub_item:nth-child(2) .value'))];
    ok = found[0] === value;
  }
  if (!ok) {
    throw friendly({ message: `Expected the article to ${what.replace('contain', 'have an abstract that contains')} "${value}", but found ${listed(found)} (${page.url()}).`, hint: 'Open the article first (When I open the article "..."). The details are those of the article page: Authors, Keywords, Abstract, Issue, Section.' });
  }
});

/**
 * Search the journal's articles for some words, as the search page does, and
 * wait for the results.
 *
 * Example #1: When I search the journal for "waiting"
 * Example #2: When we search the journal for "roles"
 * Example #3: And I search the journal for "made-up"
 * Example #4: When I search the journal for "no-such-word-anywhere"
 * Example #5: When I search the journal for "test data"
 */
When(/^(I |we )*search the journal for "([^"]*)"$/, async function (pronounCase, words) {
  const page = this.page;
  if (!/\/search(\/|$|\?)/.test(page.url())) await open(this, journalUrl(this, 'search'));
  const field = page.locator('input[name="query"]');
  await field.fill(words, { timeout: budget(this) });
  await Promise.all([page.waitForURL(/\/search\/(index|search)\?/, { timeout: budget(this) }), page.locator('form.cmp_form button[type="submit"], form button.submit').first().click()]);
  await page.waitForLoadState('load').catch(() => {});
});

/**
 * Fill in the registration form of the journal from a table of label and
 * value, and agree to the privacy statement. Only for the refusals: send it
 * with "I send the registration form" with a user name or an email address in
 * use, or passwords that differ, never to make an account.
 *
 * Example #1: When I fill in the registration form with:
 *   | Given Name      | Webship              |
 *   | Affiliation     | Webship Test College |
 *   | Country         | Jordan               |
 *   | Email           | author@example.com   |
 *   | Username        | author               |
 *   | Password        | dD.123123ddd         |
 *   | Repeat password | dD.123123ddd         |
 * Example #2: And we fill in the registration form with:
 *   | Username | author |
 * Example #3: When I fill in the registration form with:
 *   | Email | editor@example.com |
 * Example #4: When I fill in the registration form with:
 *   | Password | One-password-1 |
 * Example #5: And I fill in the registration form with:
 *   | Repeat password | Another-password-2 |
 */
When(/^(I |we )*fill in the registration form with:$/, async function (pronounCase, table) {
  const page = this.page;
  const form = page.locator('form#register');
  if (!(await form.count())) await open(this, journalUrl(this, 'user/register'));
  await form.waitFor({ state: 'visible', timeout: budget(this) });
  for (const [label, value] of table.raw()) {
    const field = form.getByLabel(new RegExp(`^\\s*${escapeRegExp(label)}\\b`), { exact: false }).first();
    if (!(await field.count())) {
      const labels = await form.locator('label .label, label').allInnerTexts();
      throw friendly({ message: `The registration form has no field "${label}". Fields: ${listed(labels.map((l) => l.replace(/\*?\s*Required.*$/s, '')))}.`, hint: 'Name a field by its label: Given Name, Family Name, Affiliation, Country, Email, Username, Password, Repeat password.' });
    }
    if (await field.evaluate((el) => el.tagName === 'SELECT')) await field.selectOption({ label: value });
    else await field.fill(value);
  }
  await form.locator('input[name="privacyConsent"]').check().catch(() => {});
});

/**
 * Send the registration form. Only for the refusals (see "I fill in the
 * registration form with:"); the site answers with the form and its errors.
 *
 * Example #1: When I send the registration form
 * Example #2: When we send the registration form
 * Example #3: And I send the registration form
 * Example #4: Then I send the registration form
 * Example #5: And we send the registration form
 */
When(/^(I |we )*send the registration form$/, async function (pronounCase) {
  const page = this.page;
  const form = page.locator('form#register');
  await form.waitFor({ state: 'visible', timeout: budget(this) });
  this.__ojsRegisterFrom = page.url();
  const sent = page.waitForNavigation({ timeout: waitBudget(this, 'lookup') }).then(() => true).catch(() => false);
  await form.getByRole('button', { name: 'Register' }).click();
  this.__ojsRegisterSent = await sent;
  await page.waitForLoadState('load').catch(() => {});
});

/**
 * Assert the refusals of the registration form after it was sent: each error
 * the site lists for the form.
 *
 * Example #1: Then the registration should be refused with "The passwords do not match."
 * Example #2: Then the registration should be refused with "The selected username is already in use by another user."
 * Example #3: And the registration should be refused with "The selected email address is already in use by another user."
 * Example #4: Then the registration should be refused with "already in use"
 * Example #5: And the registration should be refused with "do not match"
 */
Then(/^the registration should be refused with "([^"]*)"$/, async function (expected) {
  const page = this.page;
  const errors = await page.evaluate(() => {
    const top = document.querySelector('form#register .pkp_form_error, .pkp_form_error');
    const items = [...document.querySelectorAll('form#register .pkp_form_error_list li, form#register span.error, #formErrors li')].map((e) => e.textContent.replace(/\s+/g, ' ').trim());
    const all = [...document.querySelectorAll('form#register *')].filter((e) => e.children.length === 0 && /in use|do not match|required|not valid|invalid/i.test(e.textContent)).map((e) => e.textContent.replace(/\s+/g, ' ').trim());
    return { top: top ? top.textContent.trim() : '', items: [...new Set([...items, ...all])] };
  });
  if (!errors.top || !errors.items.some((e) => e.includes(expected))) {
    throw friendly({ message: `Expected the registration to be refused with "${expected}", but ${errors.top ? `the form lists ${listed(errors.items)}` : 'the page shows no refusal'} (${page.url()}).`, hint: 'Send the form with a user name or email address in use, or passwords that differ. A field the browser requires stops the form before it is sent: see "the registration form should not be sent".' });
  }
});

/**
 * Assert that the browser kept the registration form because a required field
 * is empty (the form is not sent), and name that field by its label.
 *
 * Example #1: Then the registration form should not be sent because "Username" is required
 * Example #2: Then the registration form should not be sent because "Email" is required
 * Example #3: And the registration form should not be sent because "Given Name" is required
 * Example #4: Then the registration form should not be sent because "Affiliation" is required
 * Example #5: And the registration form should not be sent because "Password" is required
 */
Then(/^the registration form should not be sent because "([^"]*)" is required$/, async function (label) {
  const form = this.page.locator('form#register');
  const field = form.getByLabel(new RegExp(`^\\s*${escapeRegExp(label)}\\b`)).first();
  const state = await field.evaluate((el) => ({ required: el.required, missing: el.validity.valueMissing })).catch(() => null);
  if (this.__ojsRegisterSent) throw friendly({ message: `Expected the browser to keep the registration form, but it was sent (${this.page.url()}).`, hint: 'The browser sends the form only when every required field is filled in.' });
  if (!state || !state.required || !state.missing) {
    throw friendly({ message: `Expected "${label}" to be a required field left empty, but it is ${state ? (state.required ? 'filled in' : 'not required') : 'not on the form'}.`, hint: 'The required fields carry a "*": Given Name, Affiliation, Country, Email, Username, Password, Repeat password.' });
  }
});
