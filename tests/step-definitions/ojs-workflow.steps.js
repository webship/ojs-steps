'use strict';

// The editorial side: the dashboards and their lists, the submission wizard
// (start, details, files, the review page, submit), a submission's workflow
// (its stage, the decisions offered and recorded, the reviewers), the
// reviewer's pages (the request, the review form), the removal of what a
// scenario made, and the mails that reach the mail catcher.
//
// A scenario that makes a submission removes it at its end ("I remove the
// submission ..."), and removes one an earlier stopped run left behind at its
// start ("there is no submission titled ..."). Name the submissions a suite
// makes "Webship test ..." so the build's tidy command finds them too.

const path = require('path');
const fs = require('fs');
const { Given, When, Then, Before } = require('@cucumber/cucumber');
const { friendly } = require('webship-js/tests/step-definitions/webship');
const {
  budget,
  clean,
  listed,
  escapeRegExp,
  journalUrl,
  open,
  eventually,
  dialogs,
  topDialog,
  dialogText,
  buttonNames,
  notices,
  richTextBody,
  mailsTo,
  long,
  pageBudget,
  mailBudget,
} = require('./ojs-helpers');
const { OWN_LENGTH, smartSettle, waitBudget } = require('webship-js/tests/step-definitions/webship');

const DASHBOARDS = ['editorial', 'mySubmissions', 'reviewAssignments'];

/** The views of the dashboard on the page, with their counts: [{name, count}]. */
async function dashboardViews(world) {
  return world.page.locator('nav').getByRole('link').or(world.page.locator('nav').getByRole('button')).filter({ visible: true }).evaluateAll((els) => els.map((el) => {
    const text = el.textContent.replace(/\s+/g, ' ').trim();
    const m = text.match(/^(\d+|-)\s+(.+)$/);
    return m ? { name: m[2], count: m[1] === '-' ? null : Number(m[1]) } : { name: text, count: null };
  })).catch(() => []);
}

/** Open the dashboard of the signed-in account (the site picks it by role). */
async function openDashboard(world) {
  const page = world.page;
  if (!DASHBOARDS.some((d) => page.url().includes(`/dashboard/${d}`))) {
    await open(world, journalUrl(world, 'dashboard'));
  }
  await page.locator('table').first().waitFor({ state: 'visible', timeout: budget(world) }).catch(() => {
    throw friendly({ message: `No dashboard at ${page.url()}.`, hint: 'Log in first: the dashboard belongs to the signed-in account (an author\'s submissions, an editor\'s lists, a reviewer\'s assignments).' });
  });
}

/** Choose a view of the dashboard by its name ("Active submissions"), and wait for its list. */
async function chooseView(world, view) {
  const page = world.page;
  await openDashboard(world);
  const control = page.locator('nav').getByRole('link', { name: new RegExp(`^\\s*(\\d+|-)?\\s*${escapeRegExp(view)}\\s*$`) })
    .or(page.locator('nav').getByRole('button', { name: new RegExp(`^\\s*(\\d+|-)?\\s*${escapeRegExp(view)}\\s*$`) })).filter({ visible: true }).first();
  if (!(await control.count())) {
    const views = await dashboardViews(world);
    throw friendly({ message: `The dashboard has no view "${view}". Views: ${listed(views.map((v) => v.name))}.`, hint: 'Name a view as the dashboard\'s menu shows it, without its count: "Active submissions", "My Assignments as Reviewer", "Published".' });
  }
  await control.click();
  await page.waitForLoadState('load').catch(() => {});
  await page.locator('h1').filter({ hasText: new RegExp(escapeRegExp(view), 'i') }).first().waitFor({ timeout: budget(world) }).catch(() => {});
}

/** The rows of the dashboard's list: their texts. */
async function listRows(world) {
  return world.page.locator('table tbody tr').allInnerTexts().then((all) => all.map(clean).filter((t) => t && t !== 'No Items')).catch(() => []);
}

/** Open a submission of the dashboard's list (its row's "View" button): its workflow opens in a dialog. */
async function openSubmission(world, title, view) {
  const page = world.page;
  if (view) await chooseView(world, view);
  else await openDashboard(world);
  const row = page.locator('table tbody tr').filter({ hasText: title }).first();
  await row.waitFor({ state: 'visible', timeout: budget(world) }).catch(async () => {
    throw friendly({ message: `The list ${view ? `"${view}" ` : ''}has no submission "${title}". Rows: ${listed(await listRows(world))}.`, hint: 'Choose the list the submission is in ("Active submissions", "All in review stage") and check its title.' });
  });
  await row.getByRole('button').last().click();
  await dialogs(world).first().waitFor({ state: 'visible', timeout: budget(world) });
  await page.waitForURL(/workflowSubmissionId=\d+/, { timeout: budget(world) }).catch(() => {});
}

/**
 * The stage of the submission open in the workflow dialog ("Submission", "Review", "Copyediting", "Production"): the
 * dialog's own heading ("WORKFLOW: REVIEW (ROUND 1)") when it shows the workflow, otherwise the stage the site's API
 * gives for the submission the address names (workflowSubmissionId).
 */
async function workflowStage(world) {
  if (!(await dialogs(world).count())) return '';
  const text = clean(await dialogs(world).first().innerText({ timeout: budget(world) }).catch(() => ''));
  const m = text.match(/WORKFLOW:\s*([A-Z ]+?)(?:\s*\(ROUND \d+\))?\s+Current/i);
  if (m) return m[1].trim().toLowerCase().replace(/^\w/, (c) => c.toUpperCase());
  const id = (world.page.url().match(/workflowSubmissionId=(\d+)/) || [])[1];
  if (!id) return '';
  const api = journalUrl(world, `api/v1/submissions/${id}`);
  const stageId = await world.page.evaluate(async (api) => {
    const token = window.pkp && window.pkp.currentUser && window.pkp.currentUser.csrfToken;
    const res = await fetch(api, { headers: { 'X-Csrf-Token': token || '' } });
    return res.ok ? (await res.json()).stageId : null;
  }, api).catch(() => null);
  return { 1: 'Submission', 2: 'Review', 3: 'Review', 4: 'Copyediting', 5: 'Production' }[stageId] || '';
}

// ---------------------------------------------------------------------------
// Dashboards
// ---------------------------------------------------------------------------

/**
 * Open the dashboard of the signed-in account and choose one of its lists, by
 * the name its menu shows (without the count).
 *
 * Example #1: When I open the "Active submissions" list of the dashboard
 * Example #2: When I open the "Published" list of the dashboard
 * Example #3: And we open the "All in review stage" list of the dashboard
 * Example #4: When I open the "All assignments" list of the dashboard
 * Example #5: When I open the "Active submissions" list of the dashboard
 */
When(/^(I |we )*open the "([^"]*)" list of the dashboard$/, async function (pronounCase, view) {
  await chooseView(this, view);
});

/**
 * Assert that the dashboard's menu offers a list (or not), or how many items
 * a list holds by the count its menu shows.
 *
 * Example #1: Then the dashboard should offer the "Active submissions" list
 * Example #2: Then the dashboard should not offer the "Needs editor" list
 * Example #3: And the dashboard should offer the "All assignments" list
 * Example #4: Then the dashboard should offer the "Published" list with 4 items
 * Example #5: And the dashboard should offer the "Declined" list with 0 items
 */
Then(/^the dashboard should( not)* offer the "([^"]*)" list(?: with (\d+) items?)*$/, async function (notCase, view, count) {
  await openDashboard(this);
  const read = () => dashboardViews(this);
  const views = await eventually(this, read, (all) => Array.isArray(all) && (notCase || all.some((v) => v.name === view && (count === undefined || count === null || v.count === Number(count)))),
    (all) => friendly({ message: `Expected the dashboard to offer the "${view}" list${count !== undefined && count !== null ? ` with ${count} item(s)` : ''}, but it offers ${listed((Array.isArray(all) ? all : []).map((v) => (v.count === null ? v.name : `${v.count} ${v.name}`)))}.`, hint: 'The lists depend on the role of the signed-in account: an author sees "My Submissions as Author", an editor the editorial lists, a reviewer "My Assignments as Reviewer".' }), notCase ? 1 : undefined);
  if (notCase && views.some((v) => v.name === view)) {
    throw friendly({ message: `Expected the dashboard not to offer the "${view}" list, but it does.`, hint: 'The lists depend on the role of the signed-in account.' });
  }
});

/**
 * Assert that the dashboard's list on the page holds (or does not hold) a
 * submission, by its title.
 *
 * Example #1: Then the list should hold the submission "Webship test: A Study of Waiting"
 * Example #2: Then the list should not hold the submission "Webship test: A Study of Waiting"
 * Example #3: And the list should hold the submission "Role-Based Access in Editorial Systems"
 * Example #4: Then the list should hold the submission "Test Data That Cleans Up After Itself"
 * Example #5: And the list should not hold the submission "No Such Submission"
 */
Then(/^the list should( not)* hold the submission "([^"]*)"$/, async function (notCase, title) {
  const rows = await eventually(this, () => listRows(this), (all) => Array.isArray(all) && (notCase || all.some((r) => r.includes(title))),
    (all) => friendly({ message: `Expected the list to hold "${title}", but it holds ${listed(Array.isArray(all) ? all : [])} (${this.page.url()}).`, hint: 'Choose the list first (When I open the "..." list of the dashboard).' }), notCase ? waitBudget(this, 'lookup') : undefined);
  if (notCase && rows.some((r) => r.includes(title))) throw friendly({ message: `Expected the list not to hold "${title}", but it does (${this.page.url()}).`, hint: 'A submission leaves a list when its stage changes or it is removed.' });
});

// ---------------------------------------------------------------------------
// The submission wizard
// ---------------------------------------------------------------------------

/**
 * Start a new submission from the dashboard ("Start A New Submission"): the
 * title, the section, the submission checklist and the privacy statement, then
 * "Begin Submission". Ends on the wizard's "Details" step.
 *
 * Example #1: When I start a new submission titled "Webship test: A Study of Waiting" in the "Articles" section
 * Example #2: When we start a new submission titled "Webship test: Roles" in the "Reviews" section
 * Example #3: And I start a new submission titled "Webship test: Clean Data" in the "Articles" section
 * Example #4: When I start a new submission titled "Webship test: A Second Look" in the "Articles" section
 * Example #5: Given I start a new submission titled "Webship test: Draft" in the "Reviews" section
 */
When(/^(I |we )*start a new submission titled "([^"]*)" in the "([^"]*)" section$/, OWN_LENGTH, long(async function (pronounCase, title, section) {
  const page = this.page;
  await open(this, journalUrl(this, 'submission'));
  if (/login/.test(page.url())) throw friendly({ message: 'The submission form asks for a login.', hint: 'Log in first (I am a logged in user with the "author" user).' });
  const body = await richTextBody(this, 'Title');
  await body.click();
  await body.pressSequentially(title);
  const radio = page.getByLabel(section, { exact: true });
  if (!(await radio.count())) {
    throw friendly({ message: `The submission form offers no section "${section}".`, hint: 'The sections are those of the journal (the build makes "Articles" and "Reviews").' });
  }
  await radio.check();
  await page.getByLabel(/my submission meets all of these requirements/i).check();
  await page.getByLabel(/I agree to have my data collected/i).check();
  await Promise.all([page.waitForURL(/submission\?id=\d+/, { timeout: budget(this) }), page.getByRole('button', { name: 'Begin Submission' }).click()]);
  await page.locator('.submissionWizard__footer').waitFor({ timeout: budget(this) });
}));

/**
 * Press the start form's "Begin Submission" with nothing filled in: the form
 * then shows its errors under each field.
 *
 * Example #1: When I begin a submission without filling in the form
 * Example #2: When we begin a submission without filling in the form
 * Example #3: And I begin a submission without filling in the form
 * Example #4: Given I begin a submission without filling in the form
 * Example #5: Then I begin a submission without filling in the form
 */
When(/^(I |we )*begin a submission without filling in the form$/, async function (pronounCase) {
  const page = this.page;
  await open(this, journalUrl(this, 'submission'));
  await page.getByRole('button', { name: 'Begin Submission' }).click({ timeout: budget(this) });
});

/**
 * Assert the error a form of the editorial pages shows under a field (or a
 * group of choices), by the field's label.
 *
 * Example #1: Then the "Title" field should show the error "This field is required."
 * Example #2: Then the "Section" field should show the error "This field is required."
 * Example #3: And the "Privacy Consent" field should show the error "This field is required."
 * Example #4: Then the "Abstract" field should show the error "This field is required."
 * Example #5: And the "Submission Checklist" field should show the error "This field is required."
 */
Then(/^the "([^"]*)" field should show the error "([^"]*)"$/, async function (label, message) {
  const page = this.page;
  const read = () => page.evaluate((label) => {
    const norm = (s) => (s || '').replace(/\s+/g, ' ').replace(/\*\s*Required/g, '').trim();
    const heads = [...document.querySelectorAll('label, legend')].filter((el) => norm(el.textContent) === label);
    const out = [];
    for (const head of heads) {
      const field = head.closest('.pkpFormField, fieldset');
      if (!field) continue;
      field.querySelectorAll('[id$="-error"], .pkpFormField__error').forEach((e) => out.push(e.textContent.replace(/\s+/g, ' ').trim()));
    }
    return { found: heads.length, errors: out.filter(Boolean) };
  }, label);
  await eventually(this, read, (s) => s && s.errors && s.errors.some((e) => e.includes(message)),
    (s) => friendly({ message: `Expected the "${label}" field to show the error "${message}", but ${s && s.found ? `it shows ${listed(s.errors)}` : 'the page has no such field'} (${page.url()}).`, hint: 'Name the field by its label as the page shows it. The errors show after the form is sent.' }));
});

/**
 * Type into a rich text field (the editor of a title, an abstract, a comment)
 * as a person does, by the field's label.
 *
 * Example #1: When I type "A made-up abstract." in the "Abstract" rich text field
 * Example #2: When we type "Made-up review comments." in the "comments" rich text field
 * Example #3: And I type " (revised)" in the "Title" rich text field
 * Example #4: When I type "Made-up words for the editor." in the "Comments for the Editor" rich text field
 * Example #5: And I type "Another made-up abstract." in the "Abstract" rich text field
 */
When(/^(I |we )*type "([^"]*)" in the "([^"]*)" rich text field$/, async function (pronounCase, text, label) {
  const body = await richTextBody(this, label);
  await body.click();
  await this.page.keyboard.press('End');
  await body.pressSequentially(text);
  // The form saves a field when it loses the focus.
  await this.page.locator('h1').first().click({ position: { x: 1, y: 1 } }).catch(() => {});
});

/**
 * Go on to the next step of the submission wizard ("Continue"), and wait for
 * it.
 *
 * Example #1: When I continue the submission
 * Example #2: When we continue the submission
 * Example #3: And I continue the submission
 * Example #4: Then I continue the submission
 * Example #5: Given I continue the submission
 */
When(/^(I |we )*continue the submission$/, async function (pronounCase) {
  const page = this.page;
  const before = page.url();
  const footer = page.locator('.submissionWizard__footer');
  await footer.getByRole('button', { name: 'Continue' }).click({ timeout: budget(this) });
  await page.waitForURL((url) => url.toString() !== before, { timeout: budget(this) }).catch(async () => {
    const errors = await page.locator('[id$="-error"]').filter({ visible: true }).allInnerTexts();
    throw friendly({ message: `The wizard did not go on from ${before}. Errors: ${listed(errors)}.`, hint: 'Fill in the required fields of the step first (the "Details" step needs an abstract).' });
  });
});

/**
 * Assert the step of the submission wizard the page shows.
 *
 * Example #1: Then the submission should be at the "Details" step
 * Example #2: Then the submission should be at the "Upload Files" step
 * Example #3: And the submission should be at the "Contributors" step
 * Example #4: Then the submission should be at the "For the Editors" step
 * Example #5: And the submission should be at the "Review" step
 */
Then(/^the submission should be at the "([^"]*)" step$/, async function (step) {
  const read = () => this.page.locator('.pkpSteps__step__label--current').first().innerText().then((t) => clean(t).replace(/^\d+\s*/, ''));
  await eventually(this, read, (t) => t === step,
    (t) => friendly({ message: `Expected the wizard at the "${step}" step, but it is at ${typeof t === 'string' && t ? `"${t}"` : 'no step'} (${this.page.url()}).`, hint: 'The steps are Details, Upload Files, Contributors, For the Editors and Review.' }));
});

/**
 * Upload a file to the submission (the "Upload Files" step, or the files of
 * a workflow stage) and say what kind of file it is ("Article Text", or
 * "Other"). The path is the project's.
 *
 * Example #1: When I upload the file "tests/fixtures/manuscript.pdf" as "Article Text"
 * Example #2: When we upload the file "tests/fixtures/manuscript.pdf" as "Article Text"
 * Example #3: And I upload the file "tests/fixtures/manuscript.pdf" as "Other"
 * Example #4: When I upload the file "fixtures/manuscript.pdf" as "Article Text"
 * Example #5: And I upload the file "tests/fixtures/manuscript.pdf" as "Article Text"
 */
When(/^(I |we )*upload the file "([^"]*)" as "([^"]*)"$/, OWN_LENGTH, long(async function (pronounCase, file, kind) {
  const page = this.page;
  const full = path.resolve(process.cwd(), file);
  if (!fs.existsSync(full)) throw friendly({ message: `No file "${file}" (${full}).`, hint: 'The path is relative to the folder cucumber-js runs in. The pack ships tests/fixtures/manuscript.pdf.' });
  const name = path.basename(full);
  const input = page.locator('input[type="file"]').first();
  await input.waitFor({ state: 'attached', timeout: budget(this) });
  const uploaded = page.waitForResponse((r) => /\/submissions\/\d+\/files$/.test(new URL(r.url()).pathname) && r.request().method() === 'POST', { timeout: budget(this) }).catch(() => null);
  await input.setInputFiles(full);
  const response = await uploaded;
  if (!response || !response.ok()) throw friendly({ message: `The upload of "${name}" was ${response ? `refused (${response.status()})` : 'not answered'}.`, hint: 'Check the size and the kind of the file; the journal accepts documents such as PDF.' });
  const item = page.locator('.listPanel__item').filter({ hasText: name }).last();
  await item.getByText('What kind of file is this?').waitFor({ timeout: budget(this) });
  const choice = item.getByRole('button', { name: kind, exact: true });
  if (await choice.count()) {
    await choice.click();
  } else {
    await item.getByRole('button', { name: 'Other', exact: true }).click();
    await page.locator('.pkpFormField--options__optionLabel').filter({ hasText: kind }).first().click();
    await topDialog(this).getByRole('button', { name: 'Save' }).click();
  }
  await item.locator('.pkpBadge').filter({ hasText: kind }).waitFor({ timeout: budget(this) });
}));

/**
 * Assert that the files of the submission (the wizard's "Upload Files" step
 * or its review page) list a file, with its kind.
 *
 * Example #1: Then the submission files should list "manuscript.pdf" as "Article Text"
 * Example #2: And the submission files should list "manuscript.pdf" as "Article Text"
 * Example #3: Then the submission files should list "manuscript.pdf" as "Other"
 * Example #4: Then the submission files should list "manuscript.pdf" as "Article Text"
 * Example #5: And the submission files should list "manuscript.pdf" as "Article Text"
 */
Then(/^the submission files should list "([^"]*)" as "([^"]*)"$/, async function (name, kind) {
  const items = await this.page.locator('.listPanel__item, .submissionWizard__reviewPanel__item').filter({ visible: true }).allInnerTexts().then((all) => all.map(clean));
  if (!items.some((t) => t.includes(name) && t.includes(kind))) {
    throw friendly({ message: `Expected the files to list "${name}" as "${kind}", but they list ${listed(items)} (${this.page.url()}).`, hint: 'Upload the file first (When I upload the file "..." as "...").' });
  }
});

/**
 * Submit the submission from the wizard's review page: "Submit", then confirm.
 * Ends on the "Submission complete" page.
 *
 * Example #1: When I submit the submission
 * Example #2: When we submit the submission
 * Example #3: And I submit the submission
 * Example #4: Then I submit the submission
 * Example #5: Given I submit the submission
 */
When(/^(I |we )*submit the submission$/, OWN_LENGTH, long(async function (pronounCase) {
  const page = this.page;
  await page.locator('.submissionWizard__footer').getByRole('button', { name: 'Submit' }).click({ timeout: budget(this) });
  const dialog = topDialog(this);
  await dialog.waitFor({ state: 'visible', timeout: budget(this) }).catch(async () => {
    const errors = await page.locator('.submissionWizard__reviewPanel .pkpNotification, [id$="-error"]').filter({ visible: true }).allInnerTexts();
    throw friendly({ message: `The wizard did not ask to confirm the submission. Problems on the page: ${listed(errors)}.`, hint: 'The review page lists what is missing (a file, an abstract); fix it before submitting.' });
  });
  await dialog.getByRole('button', { name: 'Submit' }).click();
  await page.getByRole('heading', { name: 'Submission complete' }).waitFor({ timeout: pageBudget(this) });
}));

/**
 * Assert that the submission was submitted: the "Submission complete" page.
 *
 * Example #1: Then the submission should be complete
 * Example #2: And the submission should be complete
 * Example #3: Then the submission should be complete
 * Example #4: And the submission should be complete
 * Example #5: Then the submission should be complete
 */
Then(/^the submission should be complete$/, async function () {
  const heading = await this.page.locator('h1').first().innerText().then(clean).catch(() => '');
  if (heading !== 'Submission complete') throw friendly({ message: `Expected the "Submission complete" page, but the page shows "${heading}" (${this.page.url()}).`, hint: 'Submit the submission first (When I submit the submission).' });
});

// ---------------------------------------------------------------------------
// A submission's workflow and the decisions
// ---------------------------------------------------------------------------

/**
 * Open a submission from a list of the dashboard (or the list on the page),
 * by its title: its workflow opens in a dialog.
 *
 * Example #1: When I open the submission "Webship test: A Study of Waiting" from the "Active submissions" list
 * Example #2: When I open the submission "Webship test: A Study of Waiting" from the dashboard
 * Example #3: And we open the submission "Webship test: A Study of Waiting" from the "All in review stage" list
 * Example #4: When I open the submission "Role-Based Access in Editorial Systems" from the "Published" list
 * Example #5: And I open the submission "Webship test: A Study of Waiting" from the "My Assignments as Reviewer" list
 */
When(/^(I |we )*open the submission "([^"]*)" from the (?:"([^"]*)" list|dashboard)$/, OWN_LENGTH, long(async function (pronounCase, title, view) {
  await openSubmission(this, title, view);
}));

/**
 * Assert the stage of the submission open in the workflow dialog.
 *
 * Example #1: Then the submission should be in the "Submission" stage
 * Example #2: Then the submission should be in the "Review" stage
 * Example #3: And the submission should be in the "Copyediting" stage
 * Example #4: Then the submission should be in the "Production" stage
 * Example #5: And the submission should be in the "Review" stage
 */
Then(/^the submission should be in the "([^"]*)" stage$/, async function (stage) {
  await eventually(this, () => workflowStage(this), (s) => typeof s === 'string' && s.toLowerCase() === stage.toLowerCase(),
    (s) => friendly({ message: `Expected the submission in the "${stage}" stage, but ${typeof s === 'string' && s ? `it is in "${s}"` : 'no workflow is open'} (${this.page.url()}).`, hint: 'Open the submission first (When I open the submission "..." from the "..." list).' }));
});

/**
 * Assert the decisions the workflow dialog offers (or not) at the submission's
 * stage, as a comma-separated list of the buttons' names.
 *
 * Example #1: Then I should be offered the decisions "Send for Review, Accept and Skip Review, Decline Submission"
 * Example #2: Then I should not be offered the decisions "Accept Submission"
 * Example #3: And I should be offered the decisions "Request Revisions, Accept Submission"
 * Example #4: Then we should be offered the decisions "Send for Review"
 * Example #5: And I should not be offered the decisions "Send for Review"
 */
Then(/^(I |we )*should( not)* be offered the decisions "([^"]*)"$/, async function (pronounCase, notCase, list) {
  const wanted = list.split(/\s*,\s*/).filter(Boolean);
  const dialog = dialogs(this).first();
  await dialog.waitFor({ state: 'visible', timeout: budget(this) }).catch(() => { throw friendly({ message: 'No workflow is open.', hint: 'Open the submission first (When I open the submission "..." from the "..." list).' }); });
  const read = () => buttonNames(dialog);
  const names = await eventually(this, read, (all) => Array.isArray(all) && (notCase ? true : wanted.every((w) => all.includes(w))),
    (all) => friendly({ message: `Expected the decisions ${listed(wanted)}, but the workflow offers ${listed(Array.isArray(all) ? all : [])}.`, hint: 'The decisions depend on the stage and on the role of the signed-in account (a journal editor or manager decides).' }));
  if (notCase) {
    const offered = wanted.filter((w) => names.includes(w));
    if (offered.length) throw friendly({ message: `Expected the workflow not to offer ${listed(offered)}, but it does.`, hint: 'The decisions depend on the stage of the submission.' });
  }
});

/**
 * Record a decision from the workflow dialog ("Send for Review", "Accept
 * Submission", "Accept and Skip Review", "Decline Submission", "Request
 * Revisions"): the decision's pages (the mails to the author and the
 * reviewers, then the files), "Record Decision", and its confirmation, which
 * the step keeps for "the decision should be recorded with ...". Ends back on
 * the submission's workflow.
 *
 * Example #1: When I record the decision "Send for Review"
 * Example #2: When we record the decision "Accept Submission"
 * Example #3: And I record the decision "Decline Submission"
 * Example #4: When I record the decision "Accept and Skip Review"
 * Example #5: And I record the decision "Send for Review"
 */
When(/^(I |we )*record the decision "([^"]*)"$/, OWN_LENGTH, long(async function (pronounCase, decision) {
  const page = this.page;
  const dialog = dialogs(this).first();
  const button = dialog.getByRole('button', { name: decision, exact: true });
  if (!(await button.count())) {
    throw friendly({ message: `The workflow offers no decision "${decision}". It offers ${listed(await buttonNames(dialog))}.`, hint: 'Open the submission first, at the stage where the decision is offered.' });
  }
  await Promise.all([page.waitForURL(/\/decision\/record\/\d+/, { timeout: budget(this) }), button.click()]);
  const footer = page.locator('.decision__footer');
  await footer.waitFor({ timeout: budget(this) });
  for (let i = 0; i < 6; i += 1) {
    const record = page.getByRole('button', { name: 'Record Decision' });
    if (await record.isVisible()) break;
    const heading = await page.locator('h1').first().innerText().catch(() => '');
    // A step that mails someone loads its message first: wait for the message (its subject) to be there.
    await page.waitForFunction(() => {
      const steps = [...document.querySelectorAll('.pkpStep')].filter((el) => el.offsetParent);
      return steps.every((step) => !step.querySelector('.composer') || (!step.querySelector('.composer__loadingTemplateMask')
        && [...step.querySelectorAll('input')].some((input) => /subject/i.test(input.id || input.name || '') && input.value.trim())));
    }, null, { timeout: budget(this) }).catch(() => {});
    await footer.getByRole('button', { name: 'Continue' }).click({ timeout: budget(this) });
    await page.locator('h1').first().filter({ hasNotText: heading }).waitFor({ timeout: budget(this) }).catch(() => {});
  }
  await page.waitForFunction(() => ![...document.querySelectorAll('.composer__loadingTemplateMask')].some((el) => el.offsetParent), null, { timeout: budget(this) }).catch(() => {});
  // The button records the decision through the site's API; a click while the step's page is still settling is lost,
  // so the page settles first (webship-js's smartSettle, within the lookup length), then one click.
  const record = page.getByRole('button', { name: 'Record Decision' });
  await smartSettle(page, waitBudget(this, 'lookup'));
  const sent = page.waitForResponse((r) => /\/decisions$/.test(new URL(r.url()).pathname) && r.request().method() === 'POST', { timeout: budget(this) }).catch(() => null);
  await record.click({ timeout: budget(this) });
  const answer = await sent;
  if (!answer || !answer.ok()) {
    let detail = '';
    try { detail = answer ? clean(await answer.text()).slice(0, 300) : ''; } catch (e) { /* no body */ }
    throw friendly({ message: `The decision "${decision}" was ${answer ? `refused (${answer.status()}): ${detail}` : 'not sent'} (${page.url()}).`, hint: 'The decision\'s pages must be filled in as the site asks (the mails and the files); try it in the browser.' });
  }
  const done = topDialog(this);
  await done.getByRole('link', { name: 'View Submission' }).or(done.getByRole('button', { name: 'View Submission' })).waitFor({ timeout: pageBudget(this) }).catch(async () => {
    throw friendly({ message: `The decision "${decision}" was not confirmed. The page shows: ${await dialogText(this)} (${page.url()}).`, hint: 'A decision needs the mails of its pages to be ready; check the site\'s log.' });
  });
  this.__ojsDecision = clean(await done.innerText());
  await done.getByRole('link', { name: 'View Submission' }).or(done.getByRole('button', { name: 'View Submission' })).click();
  await page.waitForURL(/workflowSubmissionId=\d+/, { timeout: budget(this) }).catch(() => {});
  await dialogs(this).first().waitFor({ timeout: budget(this) }).catch(() => {});
}));

/**
 * Assert the confirmation of the last decision recorded.
 *
 * Example #1: Then the decision should be recorded with "has been sent to the review stage"
 * Example #2: Then the decision should be recorded with "has been accepted for publication and sent to the copyediting stage"
 * Example #3: And the decision should be recorded with "has been declined and sent to the archives"
 * Example #4: Then the decision should be recorded with "Sent for Review"
 * Example #5: And the decision should be recorded with "Submission Accepted"
 */
Then(/^the decision should be recorded with "([^"]*)"$/, async function (expected) {
  if (!this.__ojsDecision) throw friendly({ message: 'No decision was recorded in this scenario.', hint: 'Record one first (When I record the decision "...").' });
  if (!this.__ojsDecision.includes(expected)) throw friendly({ message: `Expected the decision's confirmation to say "${expected}", but it said "${this.__ojsDecision}".`, hint: 'The confirmation names the submission and the stage it was sent to.' });
});

/**
 * Assign a reviewer to the submission open in its review stage, by the
 * reviewer's name: "Add Reviewer", the reviewer chosen from the list, the
 * request sent with its default dates and review type. Waits for the notice
 * "... was assigned to review this submission".
 *
 * Example #1: When I assign "Rae Reviewer" as a reviewer
 * Example #2: When we assign "Rae Reviewer" as a reviewer
 * Example #3: And I assign "Rae Reviewer" as a reviewer
 * Example #4: Then I assign "Rae Reviewer" as a reviewer
 * Example #5: Given I assign "Rae Reviewer" as a reviewer
 */
When(/^(I |we )*assign "([^"]*)" as a reviewer$/, OWN_LENGTH, long(async function (pronounCase, name) {
  const page = this.page;
  const workflow = dialogs(this).first();
  const add = workflow.getByRole('button', { name: 'Add Reviewer' });
  if (!(await add.count())) throw friendly({ message: `The workflow offers no "Add Reviewer" (stage: "${await workflowStage(this)}").`, hint: 'Send the submission for review first (When I record the decision "Send for Review").' });
  await add.click();
  const picker = topDialog(this);
  await picker.locator('.pkpSearch__input').fill(name.split(' ')[0], { timeout: budget(this) });
  const select = picker.getByRole('button', { name: `Select ${name}` });
  await select.waitFor({ timeout: budget(this) }).catch(async () => {
    throw friendly({ message: `The reviewer list has no "${name}". It shows: ${await dialogText(this)}.`, hint: 'A reviewer is an account with the Reviewer role in the journal (the build makes "Rae Reviewer").' });
  });
  await select.click();
  await topDialog(this).getByRole('button', { name: 'Add Reviewer' }).click({ timeout: budget(this) });
  await eventually(this, () => notices(this), (all) => Array.isArray(all) && all.some((n) => n.includes(`${name} was assigned to review`)),
    (all) => friendly({ message: `"${name}" was not assigned. Notices: ${listed(Array.isArray(all) ? all : [])}.`, hint: 'Check the request form of the reviewer (its dates) in the browser.' }), pageBudget(this));
}));

/**
 * Assert that the reviewers of the submission open in its review stage list a
 * reviewer, optionally with a status of the review ("Review Submitted").
 *
 * Example #1: Then the reviewers should list "Rae Reviewer"
 * Example #2: Then the reviewers should list "Rae Reviewer" with "Review Submitted"
 * Example #3: And the reviewers should list "Rae Reviewer" with "Recommendation: Accept Submission"
 * Example #4: Then the reviewers should not list "Rae Reviewer"
 * Example #5: And the reviewers should list "Rae Reviewer" with "Read Review"
 */
Then(/^the reviewers should( not)* list "([^"]*)"(?: with "([^"]*)")*$/, async function (notCase, name, status) {
  const read = () => dialogs(this).first().locator('tr').filter({ hasText: name }).allInnerTexts().then((all) => all.map(clean));
  if (notCase) {
    const rows = await read();
    if (rows.length) throw friendly({ message: `Expected no reviewer "${name}", but the reviewers list ${listed(rows)}.`, hint: 'A reviewer stays listed until the assignment is removed.' });
    return;
  }
  await eventually(this, read, (rows) => Array.isArray(rows) && rows.some((r) => !status || r.includes(status)),
    (rows) => friendly({ message: `Expected the reviewers to list "${name}"${status ? ` with "${status}"` : ''}, but found ${listed(Array.isArray(rows) ? rows : [])}.`, hint: 'Open the submission in its review stage (from the "All in review stage" list); the status follows the reviewer\'s answer.' }));
});

// ---------------------------------------------------------------------------
// The reviewer
// ---------------------------------------------------------------------------

/**
 * Open a review request of the signed-in reviewer from the dashboard's list,
 * by the submission's title, and wait for the review's first page.
 *
 * Example #1: When I open the review request for "Webship test: A Study of Waiting"
 * Example #2: When we open the review request for "Webship test: A Study of Waiting"
 * Example #3: And I open the review request for "Webship test: A Study of Waiting"
 * Example #4: Then I open the review request for "Webship test: A Study of Waiting"
 * Example #5: Given I open the review request for "Webship test: A Study of Waiting"
 */
When(/^(I |we )*open the review request for "([^"]*)"$/, OWN_LENGTH, long(async function (pronounCase, title) {
  const page = this.page;
  await openDashboard(this);
  const row = page.locator('table tbody tr').filter({ hasText: title }).first();
  await row.waitFor({ timeout: budget(this) }).catch(async () => {
    throw friendly({ message: `The reviewer's list has no request for "${title}". Rows: ${listed(await listRows(this))}.`, hint: 'Log in as the reviewer the editor assigned (When I am a logged in user with the "reviewer" user).' });
  });
  await Promise.all([page.waitForURL(/\/reviewer\/submission\/\d+/, { timeout: budget(this) }), row.getByRole('button').last().click()]);
  await page.getByRole('heading', { name: `Review: ${title}` }).waitFor({ timeout: budget(this) });
}));

/**
 * Accept the review request open on the page: the privacy statement, "Accept
 * Review, Continue to Step #2", then "Continue to Step #3", where the review
 * form waits.
 *
 * Example #1: When I accept the review request
 * Example #2: When we accept the review request
 * Example #3: And I accept the review request
 * Example #4: Then I accept the review request
 * Example #5: Given I accept the review request
 */
When(/^(I |we )*accept the review request$/, OWN_LENGTH, long(async function (pronounCase) {
  const page = this.page;
  const accept = page.getByRole('button', { name: 'Accept Review, Continue to Step #2' });
  await accept.waitFor({ timeout: budget(this) }).catch(() => { throw friendly({ message: `No review request to accept on ${page.url()}.`, hint: 'Open the request first (When I open the review request for "...").' }); });
  const consent = page.getByLabel(/I agree to have my data collected/i);
  if (await consent.count()) await consent.check();
  await accept.click();
  const next = page.getByRole('button', { name: 'Continue to Step #3' });
  await next.waitFor({ timeout: budget(this) });
  await next.click();
  await page.getByRole('button', { name: 'Submit Review' }).waitFor({ timeout: budget(this) });
}));

/**
 * Write the review on the review form, choose a recommendation, submit it and
 * confirm. Ends on "Review Submitted".
 *
 * Example #1: When I submit the review "Made-up comments: the study is clear." with the recommendation "Accept Submission"
 * Example #2: When we submit the review "Made-up comments." with the recommendation "Revisions Required"
 * Example #3: And I submit the review "Made-up comments: please shorten it." with the recommendation "Decline Submission"
 * Example #4: When I submit the review "Made-up comments." with the recommendation "See Comments"
 * Example #5: And I submit the review "Made-up comments." with the recommendation "Accept Submission"
 */
When(/^(I |we )*submit the review "([^"]*)" with the recommendation "([^"]*)"$/, OWN_LENGTH, long(async function (pronounCase, comments, recommendation) {
  const page = this.page;
  const body = await richTextBody(this, 'comments');
  await body.click();
  await body.pressSequentially(comments);
  const select = page.locator('select#recommendation');
  const options = await select.locator('option').allInnerTexts().catch(() => []);
  if (!options.map(clean).includes(recommendation)) throw friendly({ message: `The review form offers no recommendation "${recommendation}". It offers ${listed(options)}.`, hint: 'Choose one of the journal\'s recommendations.' });
  await select.selectOption({ label: recommendation });
  await page.getByRole('button', { name: 'Submit Review' }).click();
  await page.getByRole('button', { name: 'OK' }).click({ timeout: budget(this) });
  await page.getByRole('heading', { name: 'Review Submitted' }).waitFor({ timeout: pageBudget(this) });
}));

/**
 * Assert that the review was submitted: the reviewer's page says "Review
 * Submitted".
 *
 * Example #1: Then the review should be submitted
 * Example #2: And the review should be submitted
 * Example #3: Then the review should be submitted
 * Example #4: And the review should be submitted
 * Example #5: Then the review should be submitted
 */
Then(/^the review should be submitted$/, async function () {
  const shown = await this.page.getByRole('heading', { name: 'Review Submitted' }).isVisible();
  if (!shown) throw friendly({ message: `Expected "Review Submitted", but the page does not say so (${this.page.url()}).`, hint: 'Submit the review first (When I submit the review "..." with the recommendation "...").' });
});

// ---------------------------------------------------------------------------
// Removing what a scenario made
// ---------------------------------------------------------------------------

/** The submissions of the journal whose title is exactly a title, through the site's API, as the signed-in account. */
async function submissionsTitled(world, title) {
  await open(world, journalUrl(world, 'dashboard'));
  const api = journalUrl(world, 'api/v1/submissions');
  return world.page.evaluate(async ({ title, api }) => {
    const token = window.pkp && window.pkp.currentUser && window.pkp.currentUser.csrfToken;
    if (!token) return { error: `no signed-in account on ${location.href}` };
    const res = await fetch(`${api}?searchPhrase=${encodeURIComponent(title)}&count=100&status=1,3,4,5`, { headers: { 'X-Csrf-Token': token || '' } });
    if (!res.ok) return { error: res.status };
    const json = await res.json();
    const items = (json.items || []).filter((s) => (s.publications || []).some((p) => String((p.fullTitle && (p.fullTitle.en || Object.values(p.fullTitle)[0])) || (p.title && (p.title.en || Object.values(p.title)[0])) || '').replace(/<[^>]*>/g, '').trim() === title));
    return { ids: items.map((s) => s.id), api };
  }, { title, api });
}

/** Remove submissions by id through the site's API, as the signed-in account. */
async function removeSubmissions(world, ids) {
  const api = journalUrl(world, 'api/v1/submissions');
  return world.page.evaluate(async ({ ids, api }) => {
    const token = window.pkp.currentUser.csrfToken;
    const out = [];
    for (const id of ids) {
      const res = await fetch(`${api}/${id}`, { method: 'DELETE', headers: { 'X-Csrf-Token': token } });
      out.push(res.status);
    }
    return out;
  }, { ids, api });
}

/**
 * Remove the submission a scenario made, by its exact title, as the
 * signed-in journal editor or manager (the site's own removal, as the
 * submission's "Delete" does). The step fails when there is none.
 *
 * Example #1: When I remove the submission "Webship test: A Study of Waiting"
 * Example #2: When we remove the submission "Webship test: A Study of Waiting"
 * Example #3: And I remove the submission "Webship test: Roles"
 * Example #4: Then I remove the submission "Webship test: Clean Data"
 * Example #5: And I remove the submission "Webship test: Draft"
 */
When(/^(I |we )*remove the submission "([^"]*)"$/, async function (pronounCase, title) {
  const found = await submissionsTitled(this, title);
  if (found.error) throw friendly({ message: `The site refused to list the submissions (${found.error}).`, hint: 'Log in as a journal editor or manager first (When I am a logged in user with the "editor" user).' });
  if (!found.ids.length) throw friendly({ message: `There is no submission "${title}" to remove.`, hint: 'Check the title; the step removes a submission whose title is exactly this one.' });
  const statuses = await removeSubmissions(this, found.ids);
  if (statuses.some((s) => s !== 200)) throw friendly({ message: `The site refused to remove "${title}" (${statuses.join(', ')}).`, hint: 'Only a journal editor, a journal manager or the site administrator removes a submission.' });
});

/**
 * Make sure no submission has a title (one a stopped run left behind is
 * removed), as the signed-in journal editor or manager; or, as a "Then",
 * assert that none has.
 *
 * Example #1: Given there is no submission titled "Webship test: A Study of Waiting"
 * Example #2: Then there should be no submission titled "Webship test: A Study of Waiting"
 * Example #3: And there is no submission titled "Webship test: Roles"
 * Example #4: Then there should be no submission titled "Webship test: Roles"
 * Example #5: Given there is no submission titled "Webship test: Draft"
 */
Given(/^there (is|should be) no submission titled "([^"]*)"$/, async function (mode, title) {
  const found = await submissionsTitled(this, title);
  if (found.error) throw friendly({ message: `The site refused to list the submissions (${found.error}).`, hint: 'Log in as a journal editor or manager first (When I am a logged in user with the "editor" user).' });
  if (!found.ids.length) return;
  if (mode === 'should be') throw friendly({ message: `Expected no submission "${title}", but the journal holds ${found.ids.length} (id ${found.ids.join(', ')}).`, hint: 'Remove it in the scenario that made it (When I remove the submission "...").' });
  await removeSubmissions(this, found.ids);
});

// ---------------------------------------------------------------------------
// Mail
// ---------------------------------------------------------------------------

/**
 * Assert that a mail whose subject contains a text reached an address (or an
 * account of the users registry, by its handle) in the mail catcher of the
 * site, in this scenario. Mail leaves the site through its job queue, so the
 * step waits for it.
 *
 * Example #1: Then a mail "Thank you for your submission" should reach "author"
 * Example #2: Then a mail "Invitation to review" should reach "reviewer@example.com"
 * Example #3: And a mail "Thank you for your review" should reach "reviewer"
 * Example #4: Then a mail "Your submission has been sent for review" should reach "author"
 * Example #5: And a mail "Invitation to review" should reach "reviewer"
 */
Then(/^a mail "([^"]*)" should reach "([^"]*)"$/, OWN_LENGTH, long(async function (subject, who) {
  const users = (this.parameters && this.parameters.users) || {};
  const address = users[who] ? users[who].email : who;
  const since = this.__ojsScenarioStart || 0;
  const seen = await eventually(this, () => mailsTo(this, address, subject), (all) => Array.isArray(all) && all.some((m) => m.created >= since - 5000),
    (all) => friendly({ message: `No mail "${subject}" reached ${address} in this scenario${Array.isArray(all) && all.length ? ` (${all.length} older one(s))` : ''}.`, hint: 'Mail goes to the mail catcher of the site (worldParameters.mailUrl, by default the site on port 8026); it leaves through the job queue, which runs with the site\'s requests.' }), mailBudget(this));
  return seen;
}));

/** Note the start of each scenario, for the mail steps. */
Before(function () {
  this.__ojsScenarioStart = Date.now();
});

