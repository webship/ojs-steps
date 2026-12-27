// A feature file, a scenario (file:line), a folder or a rerun file named on
// the command line of cucumber-js runs alone: `npx cucumber-js
// tests/features/friends.feature`. cucumber-js 12 adds the paths of the command
// line to the `paths` of this file instead of using them alone, so `paths` is
// left empty when the command line names any, as in webship-js.
const OPTIONS_WITH_A_VALUE = new Set([
  '-c', '--config', '-f', '--format', '--format-options', '--i18n-keywords',
  '-i', '--import', '-l', '--loader', '--language', '--name', '--order',
  '-p', '--profile', '--parallel', '--plugin', '--plugin-options',
  '-r', '--require', '--require-module', '--retry', '--retry-tag-filter',
  '--shard', '-t', '--tags', '--world-parameters',
]);

function commandLinePaths() {
  // Only when cucumber-js itself runs, not when another script reads this file.
  if (!/cucumber(-js|\.js)?$/.test(String(process.argv[1] || ''))) return [];
  const args = process.argv.slice(2);
  const paths = [];
  for (let i = 0; i < args.length; i += 1) {
    if (args[i].startsWith('-')) {
      if (OPTIONS_WITH_A_VALUE.has(args[i])) i += 1;
    } else {
      paths.push(args[i]);
    }
  }
  return paths;
}

// The default is the local DDEV site that .github/scripts/build-ddev-site.sh
// builds (project "ojssteps"), never a site of somebody else: the suite signs
// in with the accounts below, makes a submission named "Webship test ..." and
// takes it through review (removed at the end of its scenario, and one an
// earlier run left behind is removed before), sends the registration form only
// with what the site refuses, and reads the rest. LAUNCH_URL points it at
// another site; JOURNAL_PATH at another journal of it.
const launchUrl = (process.env.LAUNCH_URL || 'https://ojssteps.ddev.site').replace(/\/+$/, '');

/**
 * An account of the users registry: the CMS_<HANDLE>_USERNAME, _EMAIL and _PASSWORD variables replace its values. An
 * account signs in with its user name; the page header names it; `name` is how the editorial pages name it.
 */
function account(handle, name) {
  const env = `CMS_${handle.toUpperCase()}`;
  return {
    username: process.env[`${env}_USERNAME`] || handle,
    email: process.env[`${env}_EMAIL`] || `${handle}@example.com`,
    password: process.env[`${env}_PASSWORD`] || 'dD.123123ddd',
    name,
  };
}

module.exports = {
  default: {
    // The step timeout is webship-js's (45 s, set when it loads): WEBSHIP_STEP_TIMEOUT=<milliseconds> changes it; a `timeout` key here is ignored.
    requireModule: ['tsx/cjs'],
    require: [
      'node_modules/webship-js/tests/step-definitions/**/*.js',          // Webship-js core step definitions (auto HTML report on exit; disable: WEBSHIP_REPORT_DISABLE=1).
      'tests/step-definitions/**/*.js',                                  // This pack (a project lists node_modules/@webship-js/ojs-steps/tests/step-definitions/**/*.js instead).
    ],
    // FEATURES=tests/features/session.feature,tests/features/cart.feature runs a subset too.
    paths: process.env.FEATURES ? process.env.FEATURES.split(',') : (commandLinePaths().length ? [] : ['tests/features/**/*.feature']),
    // CUCUMBER_TAGS=@review runs a lane. The default leaves out work in progress and the assertions that
    // must fail (tests/check-must-fail.js runs them).
    tags: process.env.CUCUMBER_TAGS || 'not @wip and not @must-fail',
    format: [
      '@cucumber/pretty-formatter',
      // REPORT_NAME=must-fail keeps the report of another run (tests/check-must-fail.js) apart.
      `json:tests/reports/${process.env.REPORT_NAME || 'cucumber_report'}.json`,
    ],
    formatOptions: {
      // Colours follow the terminal (GitHub Actions counts as one); FORCE_COLOR=1
      // or FORCE_COLOR=0 sets them. cucumber-js 12 deprecated `colorsEnabled`.
      theme: {
        'feature keyword': ['bold', 'blue'],
        'feature name': ['blue', 'underline'],
        'feature description': ['blueBright'],
        'scenario keyword': ['bold', 'magenta'],
        'scenario name': ['magenta', 'underline'],
        'step keyword': ['bold', 'green'],
        'step text': ['greenBright', 'italic'],
      },
    },
    worldParameters: {
      launchUrl,
      // Video of the browser: 'off', 'on', 'on-failure' or 'tag' (scenarios tagged @video; @no-video opts out).
      video: { mode: process.env.WEBSHIP_VIDEO || 'off', dir: './videos', size: { width: 1280, height: 720 }, filenamePattern: '{datetime}.{feature_file}.{scenario}.{status}.{ext}' },
      // JavaScript errors the page raises: 'warn' reports them, 'fail' fails the scenario, 'off' ignores them;
      // @js-fail, @js-warn and @js-off per scenario.
      // Left out: the browser logs "Failed to load resource ... status of N" for every page that answers with an
      // error status (a page that does not exist, 404); the scenarios that open such pages expect it. The editorial
      // pages log a refused request of their own while they load (the tasks count, 403) that is not the fault of a step.
      javascript: { mode: process.env.WEBSHIP_JS_ERROR_MODE || 'warn', levels: ['error'], ignore: 'status of (400|403|404|405|500)', beforeScenario: false, afterScenario: true },
      // The accounts that "I am a logged in user with ..." uses, by handle. They are configuration, not test data: the
      // build of the site creates them (.github/scripts/build-ddev-site.sh, or the Webship Workspace's builder) and a
      // feature never creates or deletes one. administrator is the site administrator (and a journal manager); manager
      // a journal manager; editor a journal editor; reviewer a reviewer; author an author.
      users: {
        administrator: account('administrator', 'Ada Admin'),
        manager: account('manager', 'Mina Manager'),
        editor: account('editor', 'Eli Editor'),
        reviewer: account('reviewer', 'Rae Reviewer'),
        author: account('author', 'Ari Author'),
      },
      // The journal of the site the steps work in (its path in the addresses), and the mail catcher (by default the
      // site's address on port 8026).
      journalPath: process.env.JOURNAL_PATH || 'testjournal',
      mailUrl: process.env.MAIL_URL || null,
      // The wait lengths of webship-js's waitBudget(), in milliseconds: lookup, step (an assertion; the journal's
      // pages are slow, so 15 s) and page (a page that does a lot). WEBSHIP_WAIT_<KIND> changes one.
      timeouts: { lookup: 5000, step: 15000, page: 30000 },
      // The pack's own lengths (milliseconds), past webship-js's 45 s step timeout: long, a step that does a whole
      // flow (a login, a submission, a decision); mail, a mail to reach the mail catcher. OJS_WAIT_<NAME> wins.
      ojs: { waits: { long: 120000, mail: 60000 } },
      minWaitTime: {
        page: 3000,
        before_scenario: 0,
        after_scenario: 0,
        before_step: 0,
        after_step: 0,
      },
      selectors: {
        css: {},
        xpath: {},
        filesPath: './tests/selectors/',
        files: [],
        offset: 60,
        breakpoints: {
          xs:   { width: 375,  height: 667  },
          sm:   { width: 576,  height: 800  },
          md:   { width: 768,  height: 1024 },
          lg:   { width: 992,  height: 768  },
          xl:   { width: 1200, height: 900, default: true },
          xxl:  { width: 1400, height: 900  },
          xxxl: { width: 1920, height: 1080 },
        },
      },
      screenshot: {
        dir: './screenshots',
        purge: false,
        onFailed: true,
        onEveryStep: false,
        alwaysFullscreen: false,
        failedPrefix: 'failed_',
        filenamePattern: '{datetime}.{feature_file}.feature_{step_line}.{ext}',
        filenamePatternFailed: '{failed_prefix}{datetime}.{feature_file}.feature_{step_line}.{ext}',
        infoTypes: '',
      },
    },
  },
};
