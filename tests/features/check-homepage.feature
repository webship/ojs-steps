Feature: The home page
  Scenario: The journal's home page answers
    Given I am an anonymous user
    When I go to "/index.php/testjournal"
    Then I should see "Journal of Webship Testing"
