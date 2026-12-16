@records
Feature: The records of a list
  A record is made, shown, changed and deleted through the generated pages; each scenario deletes what
  it made, so a run leaves the list as it found it.

  Scenario: A record is made, opened, changed and deleted
    Given I am a logged in user with the "administrator" user
    When I open "/products/new"
    And I fill in "Name" with "Webship test product"
    And I fill in "Description" with "A product of the test suite"
    And I fill in "Price" with "19.99"
    And I send the form with "Save Product"
    Then I should see the message "Product created successfully"
    When I open "/products"
    Then the list should show the record "Webship test product"
    When I open the record "Webship test product"
    Then I should see "A product of the test suite"
    When I open "/products"
    And I press "Edit" in the record "Webship test product"
    And I fill in "Name" with "Webship renamed product"
    And I send the form with "Save Product"
    Then I should see the message "Product updated successfully"
    When I open "/products"
    Then the list should show the record "Webship renamed product"
    When I press "Delete" in the record "Webship renamed product" and cancel
    Then the list should show the record "Webship renamed product"
    When I press "Delete" in the record "Webship renamed product" and confirm
    Then the list should not show the record "Webship renamed product"

  @live
  Scenario: A record made in a second page shows on the live list without a reload
    Given I am a logged in user with the "editor" user
    When I open "/products"
    And I note the page as it is now
    And I open "/products/new" in a second page
    And I switch to the second page
    And I fill in "Name" with "Webship second page product"
    And I fill in "Description" with "Made in a second page"
    And I fill in "Price" with "5"
    And I send the form with "Save Product"
    And I switch back to the first page
    Then the list should show the record "Webship second page product"
    And the page should not have been loaded again
    When I press "Delete" in the record "Webship second page product" and confirm
    Then the list should not show the record "Webship second page product"
    And the page should not have been loaded again
