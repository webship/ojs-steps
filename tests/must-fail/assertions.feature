@must-fail
Feature: Assertions that must fail
  Each scenario asserts what the test site is not, at its last step. tests/check-must-fail.js runs them and checks that
  each one fails with the message of its description and a hint, so that a step that would pass anywhere is caught.
  They only read the site.

  Scenario: An account is not another
    Fails with: Expected "editor" (editor) to be signed in, but the page header names "reviewer".
    Given I am a logged in user with the "reviewer" user
    Then I should be logged in as "editor"

  Scenario: A signed-in account is logged in
    Fails with: Expected nobody to be signed in, but the page header names "author".
    Given I am a logged in user with the "author" user
    Then I should not be logged in

  Scenario: A visitor is not logged in
    Fails with: Expected an account to be signed in
    Given I am an anonymous user
    Then I should be logged in

  Scenario: A wrong password is not refused with another message
    Fails with: Expected the login page to refuse the login with "Your account is locked", found "Invalid username/email or password. Please try again."
    When I log in with the username "reviewer" and the password "Not-the-password-1"
    Then the login should be refused with "Your account is locked"

  Scenario: A page an author may not open is refused
    Fails with: Expected the page to open, but the site refused it: "The current role does not have access to this operation."
    Given I am a logged in user with the "author" user
    When I go to "/index.php/testjournal/management/settings/context"
    Then I should not be refused access to the page

  Scenario: A manager is not refused the settings
    Fails with: Expected the site to refuse the page to this role
    Given I am a logged in user with the "manager" user
    When I go to "/index.php/testjournal/management/settings/context"
    Then I should be refused access to the page

  Scenario: The current issue is not the first one
    Fails with: Expected another issue than "Vol. 1 No. 2 (2026)", but the page shows it
    Given I am an anonymous user
    When I open the journal's home page
    Then I should not see the issue "Vol. 1 No. 2 (2026)"

  Scenario: The current issue does not list an article of the first one
    Fails with: Expected the page to list the article "Readable Failure Messages in Browser Tests", but it lists "Role-Based Access in Editorial Systems", "Test Data That Cleans Up After Itself"
    Given I am an anonymous user
    When I open the journal's home page
    Then the page should list the article "Readable Failure Messages in Browser Tests"

  Scenario: The archives do not list three issues
    Fails with: Expected the archives to list 3 issue(s), but they list 2
    Given I am an anonymous user
    When I open the journal's archives
    Then the archives should list 3 issues

  Scenario: An article does not have every keyword
    Fails with: Expected the article to have the keyword "astronomy", but found "roles", "access control"
    Given I am an anonymous user
    When I open the journal's current issue
    And I open the article "Role-Based Access in Editorial Systems"
    Then the article should have the keyword "astronomy"

  Scenario: An article is in its own section
    Fails with: Expected the article to be published in the section "Reviews", but found "Articles"
    Given I am an anonymous user
    When I open the journal's current issue
    And I open the article "Role-Based Access in Editorial Systems"
    Then the article should be published in the section "Reviews"

  Scenario: A search finds only what matches
    Fails with: Expected the page to list 2 article(s), but it lists 1
    Given I am an anonymous user
    When I search the journal for "waiting"
    Then the page should list 2 articles

  Scenario: A registration with a free user name is not refused for it
    Fails with: Expected the registration to be refused with "The selected username is already in use by another user.", but the form lists "The passwords do not match."
    Given I am an anonymous user
    When I open the journal's registration form
    And I fill in the registration form with:
      | Given Name      | Webship              |
      | Affiliation     | Webship Test College |
      | Country         | Jordan               |
      | Email           | free-address@example.org |
      | Username        | freeusername12345    |
      | Password        | One-password-1A      |
      | Repeat password | Another-password-2B  |
    And I send the registration form
    Then the registration should be refused with "The selected username is already in use by another user."

  Scenario: An author's dashboard has no editorial lists
    Fails with: Expected the dashboard to offer the "Needs editor" list, but it offers "My Submissions as Author"
    Given I am a logged in user with the "author" user
    Then the dashboard should offer the "Needs editor" list

  Scenario: The published list holds four items, not five
    Fails with: Expected the dashboard to offer the "Published" list with 5 item(s)
    Given I am a logged in user with the "editor" user
    Then the dashboard should offer the "Published" list with 5 items

  Scenario: A published article is not in the submission stage
    Fails with: Expected the submission in the "Submission" stage, but it is in "Production"
    Given I am a logged in user with the "editor" user
    When I open the submission "Role-Based Access in Editorial Systems" from the "Published" list
    Then the submission should be in the "Submission" stage

  Scenario: The start form is not at a later step
    Fails with: Expected the "Title" field to show the error "Too long."
    Given I am a logged in user with the "author" user
    When I begin a submission without filling in the form
    Then the "Title" field should show the error "Too long."

  Scenario: A published article still exists
    Fails with: Expected no submission "Role-Based Access in Editorial Systems", but the journal holds 1
    Given I am a logged in user with the "editor" user
    Then there should be no submission titled "Role-Based Access in Editorial Systems"

  Scenario: No mail reaches an address that gets none
    Fails with: No mail "Invitation to review" reached nobody@example.org in this scenario
    Then a mail "Invitation to review" should reach "nobody@example.org"
