@errors
Feature: The error pages
  In production the app answers an error with its own page and no details.

  @js-off
  Scenario: An address no route matches is a 404 page with no details
    Given I open "/nowhere"
    Then I should be on a 404 page
    And I should see "Not Found"
    And the page should not show the details of the error

  @js-off
  Scenario: A record that is not there is a 404 page
    Given I am a logged in user with the "administrator" user
    When I open "/products/999999"
    Then I should be on a 404 page

  @js-off
  Scenario: A page that fails is a 500 page with no details
    Given I open "/failing"
    Then I should be on an error page with the status 500
    And I should see "Internal Server Error"
    And the page should not show the details of the error

  @development @js-off
  Scenario: The development server shows the debug page of an error
    Given I open "/failing"
    Then I should be on an error page with the status 500
    And the page should show the details of the error
    And the debug page should name the error "The test app failed on purpose"
    And the app should be served by the development server

  @development
  Scenario: The development server serves its tools
    Given I open "/"
    Then the app should be served by the development server
    And the development tools should be served
