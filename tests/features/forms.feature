@forms
Feature: Forms and their errors
  A live form is checked as it is typed in; a form the server refuses is shown again with the error of
  each field; a flash message is shown once.

  @live
  Scenario: A live form checks a field as it is typed in
    Given I am a logged in user with the "administrator" user
    When I open "/products/new"
    And I change the field "Name" to "Webship test product"
    Then the field "Name" should show no error
    When I change the field "Name" to ""
    Then the field "Name" should show the error "can't be blank"
    And the field "Price" should show no error
    And the form should have been sent without a full page reload

  Scenario: An empty form is sent back with the error of each field
    Given I am a logged in user with the "administrator" user
    When I open "/products/new"
    And I send the form with "Save Product"
    Then the form should have been sent back to me
    And the fields should show these errors only:
      | field       | error          |
      | Name        | can't be blank |
      | Description | can't be blank |
      | Price       | can't be blank |

  Scenario: The registration form refuses an address already taken
    Given I open "/users/register"
    When I fill in "Email" with "administrator@example.com"
    And I send the form with "Create an account"
    Then the form should have been sent back to me
    And the field "Email" should show the error "has already been taken"
    And the field "Email" should still hold "administrator@example.com"

  # The browser itself refuses to send an address without the @ sign (an email field), so the live page's
  # check as it is typed is the one a person meets.
  @live
  Scenario: The registration form checks an address without the @ sign as it is typed
    Given I open "/users/register"
    When I change the field "Email" to "not an email"
    Then the field "Email" should show the error "must have the @ sign and no spaces"

  Scenario: A wrong password is refused with a flash message, shown once
    When I log in with the email "editor@example.com" and the password "wrong-password"
    Then I should be on "/users/log-in"
    And I should see the message "Invalid email or password"
    And the message "Invalid email or password" should be shown only once

  @live
  Scenario: A refused login keeps the email and never gives the password back
    When I log in with the email "editor@example.com" and the password "wrong-password"
    Then the field "Email" should still hold "editor@example.com"
    And the field "Password" should be empty again

  @live
  Scenario: A flash message closes on a click
    When I log in with the email "editor@example.com" and the password "wrong-password"
    And I close the message "Invalid email or password"
    Then I should not see the message "Invalid email or password"
