@registration
Feature: Registration refusals
  The registration form refuses a user name or an email address in use and passwords that differ; the browser keeps
  the form while a required field is empty. These scenarios never complete a registration.

  Background:
    Given I am an anonymous user

  Scenario: A user name and an email address in use, and passwords that differ
    When I open the journal's registration form
    And I fill in the registration form with:
      | Given Name      | Webship              |
      | Affiliation     | Webship Test College |
      | Country         | Jordan               |
      | Email           | author@example.com   |
      | Username        | author               |
      | Password        | One-password-1A      |
      | Repeat password | Another-password-2B  |
    And I send the registration form
    Then the registration should be refused with "The selected username is already in use by another user."
    And the registration should be refused with "The selected email address is already in use by another user."
    And the registration should be refused with "The passwords do not match."

  Scenario: A required field left empty keeps the form in the browser
    When I open the journal's registration form
    And I fill in the registration form with:
      | Given Name | Webship |
    And I send the registration form
    Then the registration form should not be sent because "Username" is required
