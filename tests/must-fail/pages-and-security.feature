@must-fail
Feature: Assertions that must fail: the pages and their protections
  Each scenario asserts something that is not true on the test app. Its steps before the last one
  pass; the last one must fail, with the message its description announces and a hint.

  Scenario: A production build taken for the development server
    Fails with: Expected the development server, but
    Given I open "/"
    Then the app should be served by the development server

  Scenario: The tools of the development server, which production does not serve
    Fails with: Expected the tools of the development server (/dev/dashboard, /dev/mailbox), but none answers.
    Given I open "/"
    Then the development tools should be served

  Scenario: A page rendered on each request taken for a live page
    Fails with: Expected a live page, but
    Given I open "/"
    Then the page should be a live page

  Scenario: A link the page does not have
    Fails with: Expected a link "Contacts", but
    Given I open "/users/log-in"
    When I follow the link "Contacts" without a full page reload

  Scenario: A button the page does not have
    Fails with: Expected a button "Save", but
    Given I open "/users/log-in"
    When I send the form with "Save"

  Scenario: A page that needs no login taken for one that does
    Fails with: Expected "/users/register" to send the browser to the login page, but
    Given I open "/"
    Then the page "/users/register" should ask for a login
