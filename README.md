<p align="center"><img src="https://raw.githubusercontent.com/webship/phoenix-steps/2.0.x/assets/logo.svg" alt="Phoenix logo" width="160"></p>

# phoenix-steps

[![Test](https://github.com/webship/phoenix-steps/actions/workflows/test.yml/badge.svg)](https://github.com/webship/phoenix-steps/actions/workflows/test.yml)

<!-- links:start -->
**Links:** [npm](https://www.npmjs.com/package/@webship-js/phoenix-steps) · [GitHub](https://github.com/webship/phoenix-steps) · [Issues](https://github.com/webship/phoenix-steps/issues) · [Changelog](https://github.com/webship/phoenix-steps/blob/2.0.x/CHANGELOG.md) · [Docs](https://webship.co/docs/webship-js/2.0.x/phoenix-step-definitions) · [Webship-js](https://webship.co/docs/webship-js/2.0.x)
<!-- links:end -->

Cucumber step definitions for testing apps built with [Phoenix](https://www.phoenixframework.org) with
[webship-js](https://webship.co/docs/webship-js/2.0.x), a BDD browser automation harness built on Playwright and
Cucumber-js. A framework ships no fixed screens, so the pack covers what the official generators give a new app
(the authentication, and a list of records) and the framework pieces under them, on live pages (rendered on the
server, then joined to the server over a socket) and on pages rendered on each request:

- **the page**: opened and ready (loaded, its live view joined to the server, no event and no navigation waiting
  for an answer), a live page or not, its connection to the server lost and found again, served as a production
  build or by the development server, the tools of the development server, and a link followed with or without a
  full page load;
- **forms**: a field checked as it is typed in, a form sent with its button and its answer waited for (the answer
  over the socket, then the form the browser sends itself when the page asks it to), the error beside each field
  (or a table of them), the fields kept after a refusal and a password never given back, and the flash messages
  (shown once, closed on a click);
- **the records of a list**: a record shown or not, opened, a link or a button of its row pressed (with the
  confirmation the browser asks for, accepted or refused), and a record made in a second page shown on the live
  list without a reload;
- **the protections**: every form and every link that changes data carries a security token, one with an expired
  token is refused, and the session cookie is kept from scripts and sent over HTTPS only;
- **the session**: an account of the users registry by its handle, the login form, a wrong password refused, a
  login link sent by email and followed from the mailbox, a login remembered on the device or not, logging out,
  whether a session is open and for whom, the pages that need a login, and the pages only for visitors;
- **the error pages**: a 404, an error page with its status, and the details of an error (the development
  server's debug page), never shown in production.

The rest is webship-js's own: a text on the page (`I should see "Listing Products"`), a field (`I fill in "Name"
with "..."`), the address (`I should be on "/products"`) and the response headers (`the response header
"content-security-policy" should contain the value "frame-ancestors 'self'"`). The features of this repository use
them.

Every step waits on the app itself, never on the clock: a live page is ready when its view has joined the server
(the class `phx-connected` on its main view), no element waits for the answer to an event it sent (the loading
classes the page's client sets), and no navigation is in flight (the page announces each one on the window). No
step phrase names the platform.

CI builds the app in a [DDEV](https://ddev.com) project on the runner, with the official installer and
generators, as live pages and as pages rendered on each request, on Node.js 24 and 26, runs the whole suite
against it twice on every push and pull request, checks after each run that the app holds the accounts it held
before, runs the assertions that must fail, and runs the development server's scenarios. See
[The test app](#the-test-app) and [`.github/workflows/test.yml`](.github/workflows/test.yml).

## Logging in first

Many scenarios start by logging in, so these are the steps to know first:

| Step | What it does |
| --- | --- |
| `Given I am a logged in user with the "editor" user` | Logs in as an account of the users registry, by its handle. The first time in a run through the login form, then its session is taken over |
| `When I log in as "editor" with the login form` | Logs in through the login form as a person does; fails when the app refuses the login |
| `When I log in with the email "editor@example.com" and the password "wrong-password"` | The login form, as typed: for scenarios about a refused login |
| `When I fill in the login form as "editor"` | Fills in the form and does not send it (then `I send the form with "Log in and stay logged in"`) |
| `When I ask for a login link for "editor"` | The form that sends a login link by email, filled in and sent |
| `When I follow the link of the latest email to "editor"` | Opens the link to the app of the newest e-mail to the account since the scenario began |
| `When I log out` | Uses the logout link (or button) of the page, or of the page only a signed-in account may open |
| `Then I should be logged in` / `should not be` / `should be logged in as "editor"` | Whether the page only a signed-in account may open (`/products`) opens; with an account, whether it names it |
| `Then the login should be remembered on this device` / `should not be` | Whether the browser keeps the cookie that outlives the session (a login with "stay logged in") |
| `Then the page "/products" should ask for a login` / `should not ask` | A page that needs a login sends a visitor to the login page |
| `Then the page "/users/register" should send me to "/"` | A page only for visitors sends a signed-in account away |

```gherkin
Scenario: A login link sent by email logs the account in
  When I ask for a login link for "editor"
  Then an email with the subject "Log in instructions" should be sent to "editor"
  When I follow the link of the latest email to "editor"
  And I send the form with "Log me in only this time"
  Then I should be logged in as "editor"
```

## From nothing to a green run

What the machine needs: Docker, [DDEV](https://ddev.com), git, python3, and Node.js 24 or later with npm. The app,
Elixir and its database run in DDEV's containers.

**1. The app.** Either way makes the same app: a new app made with the official installer and generators,
compiled for production, with the pack's one page (`/failing`) and two accounts (see [The test app](#the-test-app)).
The first build takes a while: the web image is built with Elixir, and the app's packages are fetched and compiled.

The pack's own build script (the one CI runs) makes it in a DDEV project; `VIEWS=controller` makes pages rendered
on each request instead of live pages:

```bash
git clone https://github.com/webship/phoenix-steps.git
SITE_DIR="$PWD/phoenix-site" phoenix-steps/.github/scripts/build-ddev-site.sh
```

The app answers at `https://phoenixsteps.ddev.site`, its mail catcher at `https://phoenixsteps.ddev.site:8026`. Its
accounts: `administrator@example.com` and `editor@example.com`, with the password `dD.123123ddd`; the generated
authentication has no roles, so both have the same rights.

In the [Webship Workspace](https://github.com/webship/workspace) (container-based, DDEV by default), its Phoenix
plugin builds the same app in a sites folder and wires this pack into the testing setup of the app:

```bash
bash core/scripts/plugins.sh --require phoenix --with-needs
bash core/scripts/plugins.sh --activate phoenix --with-needs
bash core/scripts/plugins.sh --install phoenix
bash dev/cmd-phoenix-project.sh phxsite --install --add-users
bash dev/cmd-tools-testing.sh phxsite          # once: webship-js, this pack, the tags, the users registry, the mailbox, a first feature
bash dev/cmd-tools-testing.sh phxsite --run
```

That app answers at `https://phxsite.ddev.site`. `--add-users` writes the two accounts of the Workspace
(`administrator@example.com` and `editor@example.com`, with the Workspace's shared password; the build prints it),
and `--views controller` makes pages rendered on each request. A new workspace has the `dev/` sites folder; `test/`
comes with its own plugin.

**2. A test project.**

```bash
mkdir app-tests && cd app-tests
npm init -y
npm install --save-dev webship-js @webship-js/phoenix-steps
npx init-webship-js
```

**3. `cucumber.js`.** Add the pack's step definitions after webship-js's own, and give the world its parameters:

```javascript
requireModule: ['tsx/cjs'],
require: [
  'node_modules/webship-js/tests/step-definitions/**/*.js',
  'node_modules/@webship-js/phoenix-steps/tests/step-definitions/**/*.js',
],
// Pages rendered on each request (VIEWS=controller): leave out @live instead.
tags: process.env.CUCUMBER_TAGS || 'not @wip and not @must-fail and not @development and not @controller',
worldParameters: {
  launchUrl: process.env.LAUNCH_URL || 'https://phoenixsteps.ddev.site',
  // The mail catcher of the app, where the login links it sends are read: port 8026 of the app's address.
  mailUrl: process.env.MAIL_URL || `${(process.env.LAUNCH_URL || 'https://phoenixsteps.ddev.site').replace(/\/+$/, '')}:8026`,
  // The login page, the address the logout link sends to, a page only a signed-in account may open, and the session cookie.
  session: { loginPath: '/users/log-in', logoutPath: '/users/log-out', homePath: '/products', cookieName: '_site_key' },
  users: {
    // The accounts of the test app (step 1), by handle: the app logs in by email.
    administrator: { username: 'administrator@example.com', password: 'dD.123123ddd' },
    editor: { username: 'editor@example.com', password: 'dD.123123ddd' },
  },
  // An error page (404, 403, 500) makes the browser log "Failed to load resource": the scenarios that open one
  // carry @js-off.
  javascript: { mode: 'warn', levels: ['error'], beforeScenario: false, afterScenario: true },
  // The lengths of the waits, in milliseconds (webship-js's waitBudget): a control about to be used, what a step
  // waits to see, a page to get ready. WEBSHIP_WAIT_LOOKUP, WEBSHIP_WAIT_STEP and WEBSHIP_WAIT_PAGE change them.
  timeouts: { lookup: 5000, step: 10000, page: 30000 },
  // … webship-js's own parameters (screenshot …)
},
```

The session cookie is named after the app (`_<app>_key`; the test app is called `site`). This repository's own
[`cucumber.js`](cucumber.js) is a whole example.

**4. A feature.** Copy one of the pack's features (they ship in
`node_modules/@webship-js/phoenix-steps/tests/features/`; a scenario that holds only for live pages carries
`@live`, one only for pages rendered on each request `@controller`) into `tests/features/`, or write one:

```gherkin
Feature: The list of products
  Scenario: A live form checks a field as it is typed in
    Given I am a logged in user with the "administrator" user
    When I open "/products/new"
    And I change the field "Name" to ""
    Then the field "Name" should show the error "can't be blank"
```

**5. Run.** Set `LAUNCH_URL` to the app's address (the default is the build script's), `MAIL_URL` to its mail
catcher when it is not at port 8026 of that address, and run:

```bash
LAUNCH_URL=https://phoenixsteps.ddev.site npx cucumber-js
LAUNCH_URL=https://phxsite.ddev.site npx cucumber-js           # the Workspace's app
npx cucumber-js tests/features/forms.feature                   # one feature
CUCUMBER_TAGS=@critical npx cucumber-js                        # one tag
```

## Install

```bash
npm install --save-dev webship-js @webship-js/phoenix-steps
```

Then add its steps to `cucumber.js`, after those of webship-js, as in [From nothing to a green run](#from-nothing-to-a-green-run).

In the [Webship Workspace](https://webship.co/docs/webship-workspace/1.0.x) (container-based, DDEV by default), the [`@webship.co/workspace-phoenix`](https://webship.co/docs/webship-workspace/1.0.x/plugins/phoenix) plugin builds a site and wires this pack into its tests: see [its Install section](https://github.com/webship/workspace-phoenix#install).

## Steps

Each step's JSDoc in [`tests/step-definitions/`](tests/step-definitions) gives five ways to write it and what it
says when it fails.

### The page

| Step | What it does |
| --- | --- |
| `When I open "/users/log-in"` | Opens an address of the app and waits until the page is ready |
| `When I wait for the page to be ready` | Loaded, its live view joined, no event and no navigation waiting; fails with what the page was still doing |
| `Then the page should be a live page` / `should not be a live page` | Whether the page has a live view (`data-phx-main`) |
| `Then the page should be connected to the server` / `should not be` | Whether its live view joined the server, or lost its connection |
| `When the page loses its connection to the server` / `connects to the server again` | Cuts the socket of the page, or connects it again, with the page's own client |
| `Then the page should say that it lost its connection` / `should no longer say` | The message the page shows while its connection is lost |
| `Then the app should be served as a production build` / `by the development server` | The development server's code reloader, the debug annotations of its templates or its debug page are on the page, or not |
| `Then the development tools should not be served` / `should be served` | The dashboard and the mailbox of the development server (`/dev/dashboard`, `/dev/mailbox`) |
| `When I follow the link "New Product" without a full page reload` / `with a full page reload` | Follows a link and checks how its page came: a live navigation (the document stays) or a new document |
| `Then every form of the page should carry a security token` | A hidden `_csrf_token` field in each form the browser sends, `data-csrf` on each link that sends a DELETE, the `csrf-token` meta tag for the forms of a live page |

### Forms

| Step | What it does |
| --- | --- |
| `When I change the field "Name" to ""` | Types into a field and waits for the live page to check it |
| `When I send the form with "Save Product"` | Presses the button and waits for every answer: a new page, the same page with its errors, the answer over the socket, and the form the browser sends itself when the page asks it to |
| `When I use the link "Log out" with an expired security token` / `send the form with "…" and an expired security token` | The link's `data-csrf`, or the form's `_csrf_token`, is changed first |
| `Then the form should have been sent back to me` | The server refused the form: the browser is still on its page |
| `Then the form should have been sent without a full page reload` / `with` | Over the socket of the live page (the document stays), or by the browser itself |
| `Then the field "Name" should show the error "can't be blank"` | The error its `aria-describedby` names, or the error beside it in its own block; the field marked as invalid |
| `Then the field "Name" should show no error` | Neither an error nor a mark |
| `Then the fields should show these errors:` / `these errors only:` | A table of fields and their errors; `only` also checks no other field shows one |
| `Then the field "Email" should still hold "editor@example.com"` / `the field "Password" should be empty again` | What a refused form keeps (never a password) |
| `Then I should see the message "Product created successfully"` / `should not see` | A flash message, an alert, a status message or a live region; one that was closed still counts |
| `Then the message "Invalid email or password" should be shown only once` | Shown now, gone when the page is opened again |
| `When I close the message "Invalid email or password"` | Closes a flash message, as a person does |

### The records of a list

| Step | What it does |
| --- | --- |
| `Then the list should show the record "Webship test product"` / `should not show` | A row of the table of the page with a cell of these words; a record deleted from a live list is waited out |
| `When I open the record "Webship test product"` | A click on its row, which leads to the page of the record |
| `When I press "Edit" in the record "Webship test product"` | A link or a button of the record's row |
| `When I press "Delete" in the record "Webship test product" and confirm` / `and cancel` | The same, answering the confirmation the browser asks for |
| `Given I open "/products/new" in a second page` / `When I switch to the second page` / `When I switch back to the first page` | A second page of the same browser (the same account), and the steps that follow in it or back in the first |
| `When I note the page as it is now` / `Then the page should not have been loaded again` | What changed on the page came without a reload |

### The session, the mail and the cookie

The steps of [Logging in first](#logging-in-first), and:

| Step | What it does |
| --- | --- |
| `Then an email with the subject "Log in instructions" should be sent to "editor"` | An e-mail to the account (a handle, or an address) arrived in the mail catcher since the scenario began |
| `Then no email should be sent to "nobody@example.com"` | None arrived |
| `Then I should see the login form` / `should not see` | A visible form with a password field |
| `Then the session cookie should be kept from scripts and sent over HTTPS only` / `kept from scripts` / `sent over HTTPS only` | HttpOnly, Secure, and SameSite Lax or Strict |
| `Given the session cookie of the app is called "app-session"` | Another name than `worldParameters.session.cookieName`, for this scenario |

### The error pages

| Step | What it does |
| --- | --- |
| `Then I should be on a 404 page` | The server answered the page's address with 404 |
| `Then I should be on an error page with the status 500` | An error page with that status |
| `Then the page should not show the details of the error` / `should show` | The debug page, a stack trace or the name of an exception: only the development server shows them |
| `Then the debug page should name the error "The test app failed on purpose"` | The exception and its message on the development server's debug page |

## Rules of a suite

- **Accounts are configuration.** The build makes them; a scenario never creates or deletes an account. The
  registration form is tested through its refusals only (an address already taken, an address without the @ sign).
  A login link is asked for an account that exists, or for an address with none (it gets no mail). CI checks after
  each run that the app holds the accounts it held before.
- **Records a scenario makes, it deletes.** The list scenarios make a product, change it and delete it.
- **An error page logs a browser error** ("Failed to load resource" for a 404, a 403 or a 500): the scenarios that
  open one carry `@js-off`.
- **One kind of page per run.** A scenario that holds only for live pages carries `@live`, one only for pages
  rendered on each request `@controller`; leave out the other kind's tag.
- **No step waits on the clock.** Each wait reads the app's own signals through webship-js's helpers (`pollPage`,
  `eventually`, `ifShown`, `clickLocator`, `typeLocator`), and its length comes from `worldParameters.timeouts`
  (`lookup`, `step`, `page`). On a slow machine, raise those; no step has a length of its own.

## What the app does that a suite meets

- A live page joins the server over a socket after it loads; until then its main view has no `phx-connected`
  class. Every event it sends (a change, a submit, a click) marks the element with a loading class until the server
  answers.
- A live form checks its fields as they are typed in and shows the error of a field only once the field was used
  (or the form sent). A form the server refuses stays on the page with its errors.
- The login form is live: its fields go over the socket first, then the page asks the browser to post the form
  (`phx-trigger-action`); the browser loads the next page.
- A refused login comes back to the login page with the flash message "Invalid email or password". On live pages
  the email is kept and the password is not; the login page rendered on each request (`--no-live`) is rendered
  again with what was typed, the password too, so the scenario that checks the password field carries `@live`.
- The browser itself refuses to send an address without the @ sign (the email field), so the check a person meets
  for it is the live page's, as it is typed.
- The flash messages are toasts in the top corner of the page: a message shown after a login lies over the logout
  link of the navigation until it is closed (a click closes it). The steps close the messages over a control before
  they click it, as a person does.
- The login page also sends a login link by email, to every address it is given, with the same words ("If your
  email is in our system…"); only an address with an account gets mail. The link opens a page that logs the account
  in ("Keep me logged in on this device" or "Log me in only this time").
- A page that needs a login sends a visitor to `/users/log-in` with "You must log in to access this page.";
  `/users/register` sends a signed-in account to `/`. The settings page asks for a recent login (sudo mode).
- A form and a link with method="delete" carry the security token; a wrong one is answered with 403 "Forbidden",
  and the session stays open. Every answer carries `content-security-policy: … frame-ancestors 'self'` and
  `x-content-type-options: nosniff`; the session cookie is HttpOnly, Secure (in production, behind HTTPS) and
  SameSite Lax.
- In production the 404 and 500 pages are the app's own ("Not Found", "Internal Server Error"), with no details, and
  the dashboard and mailbox of the development server are not routed. The development server answers an error with
  its debug page: the exception, its message and its stack trace.

## Test users

| Handle | Email | Used for |
| --- | --- | --- |
| `administrator` | `administrator@example.com` | the login form, the list of records, the security tokens, the session cookie, the pages only for visitors |
| `editor` | `editor@example.com` | the wrong password, the login link, the remembered login, the expired security token, the second page |

## The test app

[`.github/scripts/build-ddev-site.sh`](.github/scripts/build-ddev-site.sh) makes it in a DDEV project of type
`generic` with a PostgreSQL database (the installer's default), whose web container runs the app's server as a
daemon behind the project's address. The web and database containers are each capped at 1 GB (`MEMORY_LIMIT`):

1. Elixir and Erlang/OTP, copied into the web image from the official Elixir image (`ELIXIR_IMAGE`, default
   `elixir:1.20.5-otp-29-slim`), with Hex, rebar and the installer (`PHX_NEW_VERSION`, default 1.8.19);
2. the official installer (`mix phx.new site`); the development server listens on every address of its container,
   its database is the project's, and both modes send mail through SMTP to the mail catcher of the project;
3. the official generators: the authentication (`mix phx.gen.auth Accounts User users --live`) and a list of
   products (`mix phx.gen.live Catalog Product products name:string description:text price:decimal`), its routes
   in the block of the signed-in pages; `VIEWS=controller` runs `--no-live` and `mix phx.gen.html` instead;
4. one page of the pack's own, `/failing`, which raises, for the 500 page
   ([`site/webship_failing_controller.ex`](site/webship_failing_controller.ex));
5. compiled for production (`MIX_ENV=prod`, `mix assets.deploy`), the database migrated, and served by
   `mix phx.server`; `SERVER_MODE=development` serves the development server instead;
6. the accounts, written by a script of the pack's own ([`site/webship_accounts.exs`](site/webship_accounts.exs)),
   each confirmed with its password.

`COUNTS_ONLY=1` prints the accounts the app holds and the number of products; CI compares them before and after
each run. `ACCOUNTS_ONLY=1`
writes the accounts again; `SERVE_ONLY=1` compiles and serves the app again.

## The assertions that must fail

[`tests/must-fail/`](tests/must-fail) asserts what the app is not (the wrong error beside a field, a field the table
leaves out, a live page taken for a page rendered on each request, a 404 page taken for a 500 page, an address with
no account taken for one that gets mail …). `npm run test:must-fail` runs them and checks that each one fails at its
last step with the message its description announces and a hint, so a step that would pass anywhere is caught.

## Logo

The logo is the Phoenix Framework icon of [Simple Icons](https://simpleicons.org) 16.37.0 (CC0-1.0), filled with the
brand colour the set lists (`#FD4F00`).

## Sponsor

Webship-js, its step packs, Webship Workspace and its plugins are free and open source. If they help your team, please [sponsor Webship](https://webship.co/sponsor). Sponsorship keeps them working with every new release of the platforms they test.

## License

MIT, see [LICENSE](LICENSE). The pack only tests apps built with the framework: it holds none of its code (the two
files of `site/` are the pack's own, added to the generated app).
