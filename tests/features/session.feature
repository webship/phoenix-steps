@session
Feature: The login and the session
  The accounts come from the build of the app; a scenario never creates or deletes one.

  @critical
  Scenario: An account logs in with the login form and out again
    When I log in as "administrator" with the login form
    Then I should see the message "Welcome back!"
    And I should be logged in as "administrator"
    When I log out
    Then I should see the message "Logged out successfully."
    And I should not be logged in

  Scenario: A login with "stay logged in" is remembered on the device, one "only this time" is not
    When I fill in the login form as "editor"
    And I send the form with "Log in and stay logged in"
    Then I should be logged in as "editor"
    And the login should be remembered on this device
    When I log out
    And I fill in the login form as "editor"
    And I send the form with "Log in only this time"
    Then I should be logged in as "editor"
    And the login should not be remembered on this device

  Scenario: A login link sent by email logs the account in
    When I ask for a login link for "editor"
    Then I should see the message "If your email is in our system, you will receive instructions for logging in shortly."
    And an email with the subject "Log in instructions" should be sent to "editor"
    When I follow the link of the latest email to "editor"
    Then I should see "Welcome editor@example.com"
    When I send the form with "Log me in only this time"
    Then I should be logged in as "editor"

  Scenario: An address with no account gets the same answer and no mail
    When I ask for a login link for "nobody@example.com"
    Then I should see the message "If your email is in our system, you will receive instructions for logging in shortly."
    And no email should be sent to "nobody@example.com"

  Scenario: The pages of signed-in accounts ask a visitor for a login
    Given I open "/"
    Then the page "/products" should ask for a login
    And I should see the message "You must log in to access this page."
    And the page "/users/settings" should ask for a login
    And the page "/users/register" should not ask for a login
    And I should not be logged in

  Scenario: The registration page sends a signed-in account away, and its session is taken over
    Given I am a logged in user with the "administrator" user
    Then the page "/users/register" should send me to "/"
    Given I am a logged in user with the "administrator" user
    Then I should be logged in as "administrator"
