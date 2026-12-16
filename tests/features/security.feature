@security
Feature: The protections of the app
  Every form and link that changes data carries a security token; one that is too old is refused; the
  session cookie is kept from scripts and sent over HTTPS only, and no other site may frame a page.

  Scenario: The forms of the login page carry a security token
    Given I open "/users/log-in"
    Then every form of the page should carry a security token

  Scenario: The forms of the list carry a security token, and so does the logout link
    Given I am a logged in user with the "administrator" user
    When I open "/products/new"
    Then every form of the page should carry a security token

  @js-off
  Scenario: A logout with an expired security token is refused, and the session stays open
    Given I am a logged in user with the "editor" user
    When I open "/products"
    And I use the link "Log out" with an expired security token
    Then I should be on an error page with the status 403
    And I should see "Forbidden"
    And I should be logged in as "editor"

  Scenario: The session cookie is kept from scripts and sent over HTTPS only
    Given I am a logged in user with the "administrator" user
    Then the session cookie should be kept from scripts and sent over HTTPS only
    And the response header "content-security-policy" should contain the value "frame-ancestors 'self'"
