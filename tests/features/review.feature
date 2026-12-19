@review
Feature: The editorial workflow and peer review
  An editor sends a new submission for review and assigns a reviewer; the reviewer accepts the request and submits a
  review with a recommendation; the editor reads it and accepts the submission, which moves on to copyediting. The
  submission is removed at the end of the scenario.

  Scenario: From submission to acceptance through one review
    Given I am a logged in user with the "editor" user
    And there is no submission titled "Webship test: A Reviewed Study"
    Given I am a logged in user with the "author" user
    When I start a new submission titled "Webship test: A Reviewed Study" in the "Reviews" section
    And I type "A made-up abstract for a study that is reviewed." in the "Abstract" rich text field
    And I continue the submission
    And I upload the file "tests/fixtures/manuscript.pdf" as "Article Text"
    And I continue the submission
    And I continue the submission
    And I continue the submission
    And I submit the submission
    Then the submission should be complete

    Given I am a logged in user with the "editor" user
    When I open the submission "Webship test: A Reviewed Study" from the "Needs editor" list
    Then the submission should be in the "Submission" stage
    And I should be offered the decisions "Send for Review, Accept and Skip Review, Decline Submission"
    And I should not be offered the decisions "Accept Submission"
    When I record the decision "Send for Review"
    Then the decision should be recorded with "has been sent to the review stage"
    And the submission should be in the "Review" stage
    When I assign "Rae Reviewer" as a reviewer
    Then the reviewers should list "Rae Reviewer"
    And a mail "Invitation to review" should reach "reviewer"

    Given I am a logged in user with the "reviewer" user
    When I open the review request for "Webship test: A Reviewed Study"
    And I accept the review request
    And I submit the review "Made-up comments: the study is clear." with the recommendation "Accept Submission"
    Then the review should be submitted

    Given I am a logged in user with the "editor" user
    When I open the submission "Webship test: A Reviewed Study" from the "All in review stage" list
    Then the reviewers should list "Rae Reviewer" with "Recommendation: Accept Submission"
    When I record the decision "Accept Submission"
    Then the decision should be recorded with "has been accepted for publication and sent to the copyediting stage"
    And the submission should be in the "Copyediting" stage
    When I remove the submission "Webship test: A Reviewed Study"
    Then there should be no submission titled "Webship test: A Reviewed Study"
