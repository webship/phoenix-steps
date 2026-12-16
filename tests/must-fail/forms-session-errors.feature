@must-fail
Feature: Assertions that must fail: forms, the session and the error pages
  Each scenario asserts something that is not true on the test app. Its steps before the last one
  pass; the last one must fail, with the message its description announces and a hint.

  Scenario: The wrong error beside a field
    Fails with: Expected the field "Email" to show the error "can't be blank", but it shows "has already been taken"
    Given I open "/users/register"
    When I fill in "Email" with "administrator@example.com"
    And I send the form with "Create an account"
    Then the field "Email" should show the error "can't be blank"

  Scenario: A table of errors that leaves a field out
    Fails with: shows "can't be blank", which the table does not list
    Given I am a logged in user with the "administrator" user
    When I open "/products/new"
    And I send the form with "Save Product"
    Then the fields should show these errors only:
      | field | error          |
      | Name  | can't be blank |

  Scenario: A message the page does not show
    Fails with: Expected the message "Welcome back!", but the page's messages are
    When I log in with the email "editor@example.com" and the password "wrong-password"
    Then I should see the message "Welcome back!"

  Scenario: A refused login taken for a session
    Fails with: Expected to be logged in, but
    When I log in with the email "editor@example.com" and the password "wrong-password"
    Then I should be logged in

  Scenario: A login only this time taken for one remembered on the device
    Fails with: Expected a cookie that remembers the login on this device, but
    When I fill in the login form as "editor"
    And I send the form with "Log in only this time"
    Then the login should be remembered on this device

  Scenario: An address with no account taken for one that gets mail
    Fails with: No e-mail "Log in instructions" to nobody@example.com arrived in the mailbox
    When I ask for a login link for "nobody@example.com"
    Then an email with the subject "Log in instructions" should be sent to "nobody@example.com"

  @js-off
  Scenario: A 404 page taken for a 500 page
    Fails with: Expected an error page with the status 500, but
    Given I open "/nowhere"
    Then I should be on an error page with the status 500

  @js-off
  Scenario: A production error page taken for the debug page
    Fails with: Expected the details of the error (the debug page, a stack trace), but
    Given I open "/failing"
    Then the page should show the details of the error
