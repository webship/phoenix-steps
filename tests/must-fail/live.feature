@must-fail @live
Feature: Assertions that must fail: live pages and their records
  Each scenario asserts something that is not true on the test app. Its steps before the last one
  pass; the last one must fail, with the message its description announces and a hint.

  Scenario: A live page taken for a page rendered on each request
    Fails with: Expected a page rendered on each request, but
    Given I open "/users/log-in"
    Then the page should not be a live page

  Scenario: A connected page taken for one that lost its connection
    Fails with: Expected the page to have lost its connection to the server, but its view is still joined
    Given I open "/users/log-in"
    Then the page should not be connected to the server

  Scenario: A live navigation taken for a full page load
    Fails with: Expected the link "New Product" to load a new document, but the live page followed it itself
    Given I am a logged in user with the "administrator" user
    When I open "/products"
    And I follow the link "New Product" with a full page reload

  Scenario: A record the list does not have
    Fails with: Expected the record "No such product" in the list, but
    Given I am a logged in user with the "administrator" user
    When I open "/products"
    Then the list should show the record "No such product"

  Scenario: A field checked as it is typed taken for a field with no error
    Fails with: Found: "can't be blank"
    Given I am a logged in user with the "administrator" user
    When I open "/products/new"
    And I change the field "Name" to "Webship must-fail product"
    And I change the field "Name" to ""
    Then the field "Name" should show no error
