<?php

/**
 * The test data of the step pack, made with the application's own classes
 * (copied into tools/ of the application by the build, run from its folder):
 *
 *   php tools/webshipTestSetup.php setup    the journal, its sections, its issues and published articles, the accounts
 *   php tools/webshipTestSetup.php users    the accounts only (made again, enabled, with their roles)
 *   php tools/webshipTestSetup.php cancel   the accounts other than the site administrator disabled (the core's "Cancel the test users")
 *   php tools/webshipTestSetup.php counts   what the site holds, to compare two runs
 *   php tools/webshipTestSetup.php tidy     submissions left behind by a stopped run (titles starting "Webship test") removed
 *
 * The password of the accounts is read from the file WEBSHIP_TEST_PASSWORD_FILE
 * names (never from the command line); without it, the workspace's shared test
 * password. All content is made up.
 */

require(dirname(__FILE__) . '/bootstrap.php');

use APP\core\Application;
use APP\facades\Repo;
use APP\submission\Submission;
use PKP\core\Core;
use PKP\core\Registry;
use PKP\security\Role;
use PKP\security\Validation;
use PKP\userGroup\UserGroup;
use PKP\userGroup\relationships\UserUserGroup;

const WEBSHIP_JOURNAL_PATH = 'testjournal';

/** The accounts: user name => [given name, family name, the default group's name in English]. */
function webship_accounts(): array
{
    return [
        'administrator' => ['Ada', 'Admin', 'Journal manager'],
        'manager' => ['Mina', 'Manager', 'Journal manager'],
        'editor' => ['Eli', 'Editor', 'Journal editor'],
        'reviewer' => ['Rae', 'Reviewer', 'Reviewer'],
        'author' => ['Ari', 'Author', 'Author'],
    ];
}

function webship_password(): string
{
    $file = getenv('WEBSHIP_TEST_PASSWORD_FILE');
    if ($file && is_readable($file)) {
        return trim((string) file_get_contents($file));
    }
    return 'dD.123123ddd';
}

function webship_journal()
{
    return Application::getContextDAO()->getByPath(WEBSHIP_JOURNAL_PATH);
}

function webship_group(int $contextId, string $name): UserGroup
{
    foreach (UserGroup::withContextIds([$contextId])->get() as $group) {
        if (($group->name['en'] ?? null) === $name) {
            return $group;
        }
    }
    throw new Exception("No user group \"$name\" in the journal.");
}

function webship_users(bool $withJournal = true): void
{
    $password = webship_password();
    $journal = $withJournal ? webship_journal() : null;
    foreach (webship_accounts() as $username => [$given, $family, $groupName]) {
        $user = Repo::user()->getByUsername($username, true);
        if (!$user) {
            $user = Repo::user()->newDataObject();
            $user->setUsername($username);
            $user->setEmail("$username@example.com");
            $user->setGivenName($given, 'en');
            $user->setFamilyName($family, 'en');
            $user->setCountry('JO');
            $user->setAffiliation('Webship Test University', 'en');
            $user->setLocales(['en']);
            $user->setInlineHelp(0);
            $user->setDateRegistered(Core::getCurrentDate());
            $user->setDateValidated(Core::getCurrentDate());
            $user->setPassword(Validation::encryptCredentials($username, $password));
            $user->setMustChangePassword(0);
            Repo::user()->add($user);
            $user = Repo::user()->getByUsername($username, true);
        } else {
            $user->setPassword(Validation::encryptCredentials($username, $password));
            $user->setDisabled(false);
            $user->setDisabledReason(null);
            $user->setMustChangePassword(0);
            if (!$user->getDateValidated()) {
                $user->setDateValidated(Core::getCurrentDate());
            }
            Repo::user()->edit($user);
        }
        if ($journal) {
            $group = webship_group($journal->getId(), $groupName);
            $active = UserUserGroup::query()->withUserId($user->getId())->withUserGroupIds([$group->id])->withActive()->exists();
            if (!$active) {
                Repo::userGroup()->assignUserToGroup($user->getId(), $group->id);
            }
        }
        echo "Account $username ($groupName) ready.\n";
    }
    // Reviewers are chosen by their interests in the reviewer list; give ours one.
    $reviewer = Repo::user()->getByUsername('reviewer', true);
    Repo::userInterest()->setInterestsForUser($reviewer, ['software testing']);
}

function webship_cancel(): void
{
    foreach (array_keys(webship_accounts()) as $username) {
        if ($username === 'administrator') {
            continue; // The site administrator signs in to everything; it stays.
        }
        $user = Repo::user()->getByUsername($username, true);
        if ($user) {
            $user->setDisabled(true);
            $user->setDisabledReason('Test account cancelled.');
            Repo::user()->edit($user);
            echo "Account $username disabled.\n";
        }
    }
}

function webship_setup(): void
{
    // The accounts first: the journal is made by the site administrator.
    webship_users(false);
    $admin = Repo::user()->getByUsername('administrator', true);
    Registry::set('user', $admin);
    $request = Application::get()->getRequest();
    $contextService = app()->get('context');

    $journal = webship_journal();
    if (!$journal) {
        $journal = Application::getContextDAO()->newDataObject();
        $journal->setData('urlPath', WEBSHIP_JOURNAL_PATH);
        $journal->setData('name', ['en' => 'Journal of Webship Testing']);
        $journal->setData('acronym', ['en' => 'JWT']);
        $journal->setData('abbreviation', ['en' => 'J. Webship Test.']);
        $journal->setData('description', ['en' => '<p>A made-up journal for testing: every article in it is invented.</p>']);
        $journal->setData('contactName', 'Mina Manager');
        $journal->setData('contactEmail', 'manager@example.com');
        $journal->setData('supportedLocales', ['en']);
        $journal->setData('primaryLocale', 'en');
        $journal->setData('enabled', true);
        $journal->setData('country', 'JO');
        $journal->setData('publisherInstitution', 'Webship Test University');
        $contextService->add($journal, $request);
        $journal = webship_journal();
        echo 'Journal "' . WEBSHIP_JOURNAL_PATH . "\" made.\n";
    }
    $contextId = $journal->getId();

    // Sections: the default "Articles", and "Reviews".
    $sections = Repo::section()->getCollector()->filterByContextIds([$contextId])->getMany();
    $byAbbrev = [];
    foreach ($sections as $section) {
        $byAbbrev[$section->getLocalizedData('abbrev', 'en')] = $section;
    }
    if (!isset($byAbbrev['REV'])) {
        $section = Repo::section()->newDataObject([
            'contextId' => $contextId,
            'title' => ['en' => 'Reviews'],
            'abbrev' => ['en' => 'REV'],
            'policy' => ['en' => '<p>Book and software reviews.</p>'],
            'metaIndexed' => true,
            'metaReviewed' => true,
            'abstractsNotRequired' => false,
            'wordCount' => 0,
            'sequence' => 2,
            'editorRestricted' => false,
            'hideTitle' => false,
            'hideAuthor' => false,
            'isInactive' => false,
        ]);
        $byAbbrev['REV'] = Repo::section()->get(Repo::section()->add($section));
        echo "Section Reviews made.\n";
    }

    webship_users(true);

    // Two published issues; the second is the current one.
    $issues = [
        [1, 1, 2025, 'Testing in Practice', [
            ['ART', 'Readable Failure Messages in Browser Tests', 'Ari', 'Author', 'Short failure messages that name what was expected and what was found shorten the time to a fix. This made-up study compares two styles of messages in a small suite.', ['test automation', 'failure messages']],
            ['REV', 'A Review of Waiting Strategies for Web Pages', 'Ari', 'Author', 'Fixed sleeps make suites slow and flaky. This made-up review looks at waiting on the signals a page gives instead.', ['waiting', 'flaky tests']],
        ]],
        [1, 2, 2026, 'Accounts and Roles', [
            ['ART', 'Role-Based Access in Editorial Systems', 'Ari', 'Author', 'Editorial systems give each person a role: author, reviewer, editor or manager. This made-up article checks that each role sees only its own pages.', ['roles', 'access control']],
            ['ART', 'Test Data That Cleans Up After Itself', 'Ari', 'Author', 'A suite that removes what it makes can run again and again. This made-up article describes a few patterns for it.', ['test data', 'repeatable runs']],
        ]],
    ];
    $existing = Repo::issue()->getCollector()->filterByContextIds([$contextId])->getMany();
    if ($existing->count() === 0) {
        $last = null;
        foreach ($issues as $i => [$volume, $number, $year, $title, $articles]) {
            $published = sprintf('%d-%02d-15 10:00:00', $year, $i === 0 ? 6 : 1);
            $issue = Repo::issue()->newDataObject([
                'journalId' => $contextId,
                'volume' => $volume,
                'number' => $number,
                'year' => $year,
                'title' => ['en' => $title],
                'showVolume' => true,
                'showNumber' => true,
                'showYear' => true,
                'showTitle' => true,
                'published' => true,
                'datePublished' => $published,
                'accessStatus' => 1,
            ]);
            $issue = Repo::issue()->get(Repo::issue()->add($issue));
            foreach ($articles as $seq => [$abbrev, $articleTitle, $given, $family, $abstract, $keywords]) {
                webship_article($journal, $issue, $byAbbrev[$abbrev] ?? reset($byAbbrev), $articleTitle, $given, $family, $abstract, $keywords, $seq, $published);
            }
            $last = $issue;
            echo "Issue Vol. $volume No. $number ($year) published.\n";
        }
        Repo::issue()->updateCurrent($contextId, $last);
    }
}

function webship_article($journal, $issue, $section, string $title, string $given, string $family, string $abstract, array $keywords, int $seq, string $published): void
{
    $submission = Repo::submission()->newDataObject([
        'contextId' => $journal->getId(),
        'locale' => 'en',
        'stageId' => WORKFLOW_STAGE_ID_PRODUCTION,
        'status' => Submission::STATUS_QUEUED,
        'submissionProgress' => '',
        'dateSubmitted' => $published,
    ]);
    $publication = Repo::publication()->newDataObject([
        'title' => ['en' => $title],
        'abstract' => ['en' => "<p>$abstract</p>"],
        'keywords' => ['en' => $keywords],
        'sectionId' => $section->getId(),
        'issueId' => $issue->getId(),
        'locale' => 'en',
        'seq' => $seq,
        'pages' => (string) (1 + $seq * 10) . '-' . (string) (9 + $seq * 10),
        'copyrightHolder' => ['en' => 'The authors'],
        'copyrightYear' => (int) substr($published, 0, 4),
        'licenseUrl' => 'https://creativecommons.org/licenses/by/4.0/',
    ]);
    $submissionId = Repo::submission()->add($submission, $publication, $journal);
    $submission = Repo::submission()->get($submissionId);
    $publication = $submission->getCurrentPublication();
    $authorGroup = webship_group($journal->getId(), 'Author');
    $author = Repo::author()->newDataObject([
        'publicationId' => $publication->getId(),
        'givenName' => ['en' => $given],
        'familyName' => ['en' => $family],
        'email' => 'author@example.com',
        'country' => 'JO',
        'includeInBrowse' => true,
        'userGroupId' => $authorGroup->id,
        'seq' => 0,
    ]);
    $authorId = Repo::author()->add($author);
    Repo::publication()->edit($publication, ['primaryContactId' => $authorId, 'datePublished' => substr($published, 0, 10)]);
    $publication = Repo::publication()->get($publication->getId());
    Repo::publication()->publish($publication);
}

function webship_counts(): void
{
    $journal = webship_journal();
    $users = 0;
    foreach (array_keys(webship_accounts()) as $username) {
        $user = Repo::user()->getByUsername($username);
        $users += $user ? 1 : 0;
    }
    $submissions = Repo::submission()->getCollector()->filterByContextIds([$journal->getId()])->getMany();
    $published = 0;
    foreach ($submissions as $submission) {
        $published += $submission->getData('status') === Submission::STATUS_PUBLISHED ? 1 : 0;
    }
    $issues = Repo::issue()->getCollector()->filterByContextIds([$journal->getId()])->getMany()->count();
    $sections = Repo::section()->getCollector()->filterByContextIds([$journal->getId()])->getMany()->count();
    printf("accounts %d\nissues %d\nsections %d\nsubmissions %d\npublished %d\n", $users, $issues, $sections, $submissions->count(), $published);
}

function webship_tidy(): void
{
    $journal = webship_journal();
    foreach (Repo::submission()->getCollector()->filterByContextIds([$journal->getId()])->getMany() as $submission) {
        $title = (string) $submission->getCurrentPublication()?->getLocalizedTitle('en');
        if (str_starts_with(strip_tags($title), 'Webship test')) {
            Repo::submission()->delete($submission);
            echo "Removed the submission \"$title\".\n";
        }
    }
}

// The command-line tool base sets up the request (a page router) and loads the generic plugins.
$tool = new class ($argv ?? []) extends \PKP\cliTool\CommandLineTool {
    public function execute(): void
    {
    }
};
$command = $argv[1] ?? '';
switch ($command) {
    case 'setup': webship_setup(); break;
    case 'users': webship_users(true); break;
    case 'cancel': webship_cancel(); break;
    case 'counts': webship_counts(); break;
    case 'tidy': webship_tidy(); break;
    default:
        fwrite(STDERR, "Usage: php tools/webshipTestSetup.php setup|users|cancel|counts|tidy\n");
        exit(1);
}
