@session
Feature: The session
  The login form of the journal signs an account in with its user name (or email address) and its password, and
  refuses anything else above the form. The page header names the signed-in account in its account menu, which
  also holds "Logout".

  Scenario: An author logs in and out
    Given I am an anonymous user
    When I log in as "author" with the login form
    Then I should be logged in
    And I should be logged in as "author"
    When I log out
    Then I should not be logged in

  Scenario: A wrong password is refused
    When I log in with the username "reviewer" and the password "Not-the-password-1"
    Then the login should be refused with "Invalid username/email or password. Please try again."
    And I should see the login form
    And I should not be logged in

  Scenario: An email address signs in too
    When I log in as "editor" with its email address
    Then I should not see the login form
    And I should be logged in as "editor"
    When I log out

  Scenario Outline: Each account of the build signs in
    Given I am a logged in user with the "<account>" user
    Then I should be logged in as "<account>"

    Examples:
      | account       |
      | administrator |
      | manager       |
      | editor        |
      | reviewer      |
      | author        |
