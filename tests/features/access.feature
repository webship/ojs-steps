@access
Feature: Roles and access
  Each role reaches its own pages: an author the author's dashboard, a reviewer the review assignments, an editor
  the editorial lists, a manager the journal's settings, the site administrator the site's administration. A
  visitor is sent to the login form; a role that may not open a page gets the site's refusal.

  Scenario: A visitor is sent to the login form
    Given I am an anonymous user
    When I go to "/index.php/testjournal/dashboard/editorial"
    Then I should see the login form

  Scenario: An author sees only the author's lists
    Given I am a logged in user with the "author" user
    Then the dashboard should offer the "Active submissions" list
    And the dashboard should not offer the "Needs editor" list
    When I go to "/index.php/testjournal/management/settings/context"
    Then I should be refused access to the page

  Scenario: A reviewer sees the review assignments
    Given I am a logged in user with the "reviewer" user
    Then the dashboard should offer the "All assignments" list
    And the dashboard should not offer the "Active submissions" list
    When I go to "/index.php/testjournal/management/settings/context"
    Then I should be refused access to the page

  Scenario: An editor sees the editorial lists and the published articles
    Given I am a logged in user with the "editor" user
    Then the dashboard should offer the "Needs editor" list
    And the dashboard should offer the "Published" list with 4 items
    When I open the "Published" list of the dashboard
    Then the list should hold the submission "Role-Based Access in Editorial Systems"

  Scenario: A manager opens the journal's settings, an author does not reach the site's administration
    Given I am a logged in user with the "manager" user
    When I go to "/index.php/testjournal/management/settings/context"
    Then I should not be refused access to the page
    Given I am a logged in user with the "author" user
    When I go to "/index.php/index/admin"
    Then I should be refused access to the page

  Scenario: The site administrator opens the site's administration
    Given I am a logged in user with the "administrator" user
    When I go to "/index.php/index/admin"
    Then I should not be refused access to the page
    And I should see "Hosted Journals"
