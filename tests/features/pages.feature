@pages
Feature: Live pages
  A live page is rendered on the server, then joins the server over a socket; every step waits until it
  has joined and no event waits for an answer.

  @critical @live
  Scenario: The login page is a live page, connected to the server, as a production build
    Given I open "/users/log-in"
    Then the page should be a live page
    And the page should be connected to the server
    And the app should be served as a production build
    And the development tools should not be served

  @controller
  Scenario: The login page is rendered on each request
    Given I open "/users/log-in"
    Then the page should not be a live page
    And the app should be served as a production build

  Scenario: The home page is rendered on each request
    Given I open "/"
    Then the page should not be a live page
    And I should see "Peace of mind from prototype to production."

  @live
  Scenario: A link of the live list is followed without a full page reload, a plain link with one
    Given I am a logged in user with the "administrator" user
    When I open "/products"
    And I follow the link "New Product" without a full page reload
    Then I should be on "/products/new"
    And the page should be connected to the server
    When I follow the link "Settings" with a full page reload
    Then I should be on "/users/settings"

  @live
  Scenario: A page that loses its connection says so, and joins the server again
    Given I am a logged in user with the "editor" user
    When I open "/products"
    And the page loses its connection to the server
    Then the page should not be connected to the server
    And the page should say that it lost its connection
    When the page connects to the server again
    Then the page should be connected to the server again
    And the page should no longer say that it lost its connection
