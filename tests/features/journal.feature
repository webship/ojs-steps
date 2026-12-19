@journal
Feature: The public journal
  A reader opens the current issue on the home page, goes back through the archives, reads an article's page and
  searches the articles. The build publishes two issues with two made-up articles each; the second is current.

  Background:
    Given I am an anonymous user

  Scenario: The home page shows the current issue and its table of contents
    When I open the journal's home page
    Then I should see the issue "Vol. 1 No. 2 (2026): Accounts and Roles"
    And the page should list 2 articles
    And the page should list the article "Role-Based Access in Editorial Systems"
    And the page should not list the article "Readable Failure Messages in Browser Tests"

  Scenario: The archives list every published issue
    When I open the journal's archives
    Then the archives should list 2 issues
    And the archives should list the issue "Vol. 1 No. 1 (2025)"
    And the archives should list the issue "Accounts and Roles"
    When I open the issue "Testing in Practice"
    Then I should see the issue "Vol. 1 No. 1 (2025)"
    And the page should list the article "A Review of Waiting Strategies for Web Pages"

  Scenario: An article's page
    When I open the journal's current issue
    And I open the article "Role-Based Access in Editorial Systems"
    Then I should see the article "Role-Based Access in Editorial Systems"
    And the article should name the author "Ari Author"
    And the article should have the keyword "access control"
    And the article's abstract should contain "each role sees only its own pages"
    And the article should be published in the issue "Vol. 1 No. 2 (2026): Accounts and Roles"
    And the article should be published in the section "Articles"

  Scenario: The search finds an article by a word of its abstract
    When I search the journal for "waiting"
    Then the page should list 1 article
    And the page should list the article "A Review of Waiting Strategies for Web Pages"
    When I open the article "A Review of Waiting Strategies for Web Pages"
    Then the article should be published in the section "Reviews"

  Scenario: A search with no match lists nothing
    When I search the journal for "nonexistentwordxyz"
    Then the page should list 0 articles

  @js-off
  Scenario: An article that does not exist
    When I go to "/index.php/testjournal/article/view/999999"
    Then the response status code should be 404
