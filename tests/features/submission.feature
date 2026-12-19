@submission
Feature: The submission wizard
  An author starts a submission (title, section, checklist, privacy statement), adds its details and its manuscript,
  and submits it; the journal mails a confirmation. The submission is removed at the end of the scenario.

  Scenario: The start form says what it needs
    Given I am a logged in user with the "author" user
    When I begin a submission without filling in the form
    Then the "Title" field should show the error "This field is required."
    And the "Section" field should show the error "This field is required."
    And the "Submission Checklist" field should show the error "This field is required."
    And the "Privacy Consent" field should show the error "This field is required."

  Scenario: An author submits a manuscript
    Given I am a logged in user with the "editor" user
    And there is no submission titled "Webship test: A Study of Waiting"
    Given I am a logged in user with the "author" user
    When I start a new submission titled "Webship test: A Study of Waiting" in the "Articles" section
    Then the submission should be at the "Details" step
    When I type "A made-up abstract about waiting in browser tests." in the "Abstract" rich text field
    And I continue the submission
    Then the submission should be at the "Upload Files" step
    When I upload the file "tests/fixtures/manuscript.pdf" as "Article Text"
    Then the submission files should list "manuscript.pdf" as "Article Text"
    When I continue the submission
    Then the submission should be at the "Contributors" step
    When I continue the submission
    Then the submission should be at the "For the Editors" step
    When I continue the submission
    Then the submission should be at the "Review" step
    And I should see "A made-up abstract about waiting in browser tests."
    When I submit the submission
    Then the submission should be complete
    And a mail "Thank you for your submission" should reach "author"
    When I open the "Active submissions" list of the dashboard
    Then the list should hold the submission "Webship test: A Study of Waiting"
    Given I am a logged in user with the "editor" user
    When I remove the submission "Webship test: A Study of Waiting"
    Then there should be no submission titled "Webship test: A Study of Waiting"
