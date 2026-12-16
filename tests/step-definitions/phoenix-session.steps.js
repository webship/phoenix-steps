'use strict';

// The session of an app with the generated authentication: logging in by a
// handle of the users registry (a session taken over when the account
// already has one), through the login form, or with an email and a password;
// filling in the form without sending it; a login link asked for by email and
// followed from the mailbox; a login remembered on the device; logging out;
// whether a session is open and for whom; the login form; the pages that need
// a login and those only for visitors; and the session cookie.
//
// Accounts are configuration, not test data: they are listed in cucumber.js
// (`worldParameters.users`) and created once by the build of the app. A
// feature never creates or deletes users.

const { Before, Given, Then, When } = require('@cucumber/cucumber');
const {
  budget,
  failure,
  pathOf,
  currentPath,
  siteUrl,
  pageReady,
  afterAction,
  clickControl,
  open,
  resolveUser,
  loginPath,
  homePath,
  sessionCookie,
  loginForm,
  LOGIN_HINT,
  logoutControl,
  sessionState,
  namesAccount,
  openLoginForm,
  fillLogin,
  submitLogin,
  logInAs,
  forgetSession,
  eventually,
  linkForm,
  mailTo,
  mailLinks,
  pageMessages,
  documentId,
  listed,
  clean,
} = require('./phoenix-helpers');

// The mail of a scenario is the mail that arrived since it began.
Before(function () {
  this.__mailSince = Date.now();
});

/**
 * Log in as an account of the users registry (`worldParameters.users` in
 * cucumber.js), by its handle. An account that logged in earlier in the run
 * takes its session over; otherwise the step logs in through the login form.
 *
 * Example #1: Given I am a logged in user with the "administrator" user
 * Example #2: Given we are a logged in user with the "editor" user
 * Example #3: Given I am a logged in user with "administrator"
 * Example #4: And I am a logged in user with the "editor" user
 * Example #5: Given we are a logged in user with the "administrator" user
 */
Given(/^(I am |we are )*a logged in user with( the)* "([^"]*)"( user)*$/, { timeout: 120000 }, async function (pronounCase, theCase, handle, userCase) {
  await logInAs(this, handle);
});

/**
 * Log in through the login form as an account of the users registry, always
 * through the form (no session taken over), and check the app let it in.
 *
 * Example #1: When I log in as "administrator" with the login form
 * Example #2: And I log in as "editor" with the login form
 * Example #3: When we log in as "administrator" with the login form
 * Example #4: Then I log in as "editor" with the login form
 * Example #5: And we log in as "administrator" with the login form
 */
When(/^(I |we )*log in as "([^"]+)" with the login form$/, { timeout: 120000 }, async function (pronounCase, handle) {
  const user = resolveUser(this, handle);
  const error = await submitLogin(this, user.login, user.password);
  if (error) {
    throw failure(this, `Could not log in as "${handle}" (${user.login}) with the login form: ${error}`, 'Check the email and the password of the account in worldParameters.users, and that the build of the app created the account.');
  }
  forgetSession(this);
});

/**
 * Log in with an email (or a user name) and a password as written: for the
 * refusals of the login form (a wrong password, an unknown account). The
 * browser ends where the app sends it: the login page with its message, or
 * the page after a login.
 *
 * Example #1: When I log in with the email "editor@example.com" and the password "wrong-password"
 * Example #2: And I log in with the email "nobody@example.com" and the password "wrong-password"
 * Example #3: When we log in with the email "editor@example.com" and the password "not-the-password"
 * Example #4: When I log in with the user name "editor@example.com" and the password "wrong-password"
 * Example #5: And we log in with the username "nobody@example.com" and the password "nothing"
 */
When(/^(I |we )*log in with the (?:email|user ?name) "([^"]*)" and the password "([^"]*)"$/, { timeout: 120000 }, async function (pronounCase, login, password) {
  await submitLogin(this, login, password);
  forgetSession(this);
});

/**
 * Fill in the login form as an account of the users registry and do not send
 * it: a scenario then presses the button itself, or looks at the form.
 *
 * Example #1: When I fill in the login form as "administrator"
 * Example #2: And I fill in the login form as "editor"
 * Example #3: When we fill in the login form as "administrator"
 * Example #4: Given I fill in the login form as "editor"
 * Example #5: And we fill in the login form as "editor"
 */
When(/^(I |we )*fill in the login form as "([^"]+)"$/, { timeout: 60000 }, async function (pronounCase, handle) {
  const user = resolveUser(this, handle);
  if (!(await loginForm(this).count())) await openLoginForm(this);
  await fillLogin(this, user.login, user.password);
});

/**
 * Log out with the logout button of the page (the form that posts to
 * `worldParameters.session.logoutPath`, /logout); on a page without one, the
 * page only a signed-in account may open is opened first. Then the session
 * must be over.
 *
 * Example #1: When I log out
 * Example #2: And I log out
 * Example #3: When we log out
 * Example #4: Then I log out
 * Example #5: Given I log out
 */
When(/^(I |we )*log out$/, { timeout: 60000 }, async function (pronounCase) {
  await pageReady(this);
  if (!(await logoutControl(this).count())) await open(this, homePath(this));
  const control = logoutControl(this);
  if (!(await control.count())) {
    throw failure(this, `Expected a logout button, but ${this.page.url()} has none: no session is open.`, 'Log in first: "Given I am a logged in user with the "administrator" user".');
  }
  await afterAction(this, () => clickControl(this, control));
  forgetSession(this);
  const state = await sessionState(this);
  if (state.signedIn) {
    throw failure(this, `Expected to be logged out, but ${homePath(this)} still opens for the account.`, 'The logout action must delete the session token and the cookies, and redirect (log_out_user in the authentication plug of the app).');
  }
});

/**
 * Whether a session is open, as the app answers it: a page only a signed-in
 * account may open (`worldParameters.session.homePath`, /products) opens
 * with a logout button, read in a page of its own with the same cookies. With
 * an account, the page names it (its email, in the navigation of the app).
 *
 * Example #1: Then I should be logged in
 * Example #2: Then I should not be logged in
 * Example #3: Then I should be logged in as "administrator"
 * Example #4: And we should be logged in as "editor"
 * Example #5: But I should not be logged in
 */
Then(/^(I |we )*should( not)* be logged in(?: as "([^"]+)")?$/, { timeout: 60000 }, async function (pronounCase, not, handle) {
  await pageReady(this);
  const state = await sessionState(this);
  if (not) {
    if (state.signedIn) throw failure(this, `Expected no one to be logged in, but ${homePath(this)} opens with a logout button.`, 'Log out first: "When I log out".');
    return;
  }
  if (!state.signedIn) {
    throw failure(this, `Expected to be logged in, but ${siteUrl(this, homePath(this))} sends the browser to the login page.`, `${LOGIN_HINT} worldParameters.session.homePath is a page only a signed-in account may open.`);
  }
  if (handle) {
    const user = resolveUser(this, handle);
    if (!namesAccount(state, user)) {
      throw failure(this, `Expected to be logged in as "${handle}" (${user.login}), but the page only a signed-in account may open does not name it.`, 'A signed-in page names the account: its email in the navigation of the root layout.');
    }
  }
});

/**
 * The login form is on the page: a visible form with a password field.
 *
 * Example #1: Then I should see the login form
 * Example #2: And I should see the login form
 * Example #3: Then we should see the login form
 * Example #4: But I should see the login form
 * Example #5: Then I should not see the login form
 */
Then(/^(I |we )*should( not)* see the login form$/, async function (pronounCase, not) {
  await pageReady(this);
  const read = () => loginForm(this).count();
  const count = await eventually(this, read, (c) => (not ? c === 0 : c > 0), not ? 300 : budget(this));
  if (!not && !count) throw failure(this, `Expected the login form, but ${this.page.url()} has none.`, LOGIN_HINT);
  if (not && count) throw failure(this, `Expected no login form, but ${this.page.url()} shows one.`, 'A page that asks for a login shows its form to a visitor only.');
});

/**
 * A page that needs a login sends a visitor to the login page.
 *
 * Example #1: Then the page "/products" should ask for a login
 * Example #2: And the page "/users/settings" should ask for a login
 * Example #3: Then the page "/products" should not ask for a login
 * Example #4: But the page "/" should not ask for a login
 * Example #5: Then the page "/users/register" should not ask for a login
 */
Then(/^the page "([^"]+)" should( not)* ask for a login$/, { timeout: 60000 }, async function (path, not) {
  await open(this, path);
  const asked = currentPath(this) === pathOf(loginPath(this)) && (await loginForm(this).count()) > 0;
  if (!not && !asked) {
    throw failure(this, `Expected "${path}" to send the browser to the login page, but it shows ${this.page.url()}.`, 'A page that needs a login is behind the plug or the on_mount hook that requires an account (require_authenticated_user, :require_authenticated), which redirects a visitor to the login page.');
  }
  if (not && asked) {
    throw failure(this, `Expected "${path}" to open, but it sent the browser to the login page (${this.page.url()}).`, 'This page requires an account (its route is in the block of the signed-in pages).');
  }
});

/**
 * A page opened sends the browser to another address (a redirect of the app),
 * as a page only for visitors does to a signed-in account.
 *
 * Example #1: Then the page "/users/register" should send me to "/"
 * Example #2: And the page "/users/register" should send me to "/"
 * Example #3: Then the page "/products" should send me to "/users/log-in"
 * Example #4: Then the page "/users/settings" should send us to "/users/log-in"
 * Example #5: But the page "/users/register" should send us to "/"
 */
Then(/^the page "([^"]+)" should send (?:me|us) to "([^"]+)"$/, { timeout: 60000 }, async function (path, expected) {
  await open(this, path);
  if (currentPath(this) !== pathOf(expected)) {
    throw failure(this, `Expected "${path}" to send the browser to "${expected}", but it shows ${this.page.url()}.`, 'A page only for visitors redirects a signed-in account (redirect_if_user_is_authenticated); a page that needs a login redirects a visitor to the login page.');
  }
});

/**
 * Name the session cookie of the app for the rest of the scenario, when it is
 * not the one cucumber.js names (`worldParameters.session.cookieName`).
 *
 * Example #1: Given the session cookie of the app is called "app-session"
 * Example #2: And the session cookie of the app is called "session"
 * Example #3: Given the session cookie of the app is called "shop-session"
 * Example #4: And the session cookie of the app is called "app-session"
 * Example #5: Given the session cookie of the app is called "my-app-session"
 */
Given(/^the session cookie of the app is called "([^"]+)"$/, async function (name) {
  this.parameters = { ...(this.parameters || {}), session: { ...((this.parameters && this.parameters.session) || {}), cookieName: name } };
});

/**
 * The session cookie (`worldParameters.session.cookieName`, _site_key)
 * is kept from the page's scripts (HttpOnly), sent over HTTPS only (Secure)
 * and not sent with requests from other sites (SameSite Lax or Strict).
 *
 * Example #1: Then the session cookie should be kept from scripts and sent over HTTPS only
 * Example #2: And the session cookie should be kept from scripts and sent over HTTPS only
 * Example #3: Then the session cookie should be kept from scripts
 * Example #4: And the session cookie should be sent over HTTPS only
 * Example #5: But the session cookie should be kept from scripts
 */
Then(/^the session cookie should be (kept from scripts and sent over HTTPS only|kept from scripts|sent over HTTPS only)$/, async function (how) {
  await pageReady(this);
  const name = sessionCookie(this);
  const cookie = (await this.page.context().cookies(this.page.url())).find((c) => c.name === name);
  if (!cookie) {
    throw failure(this, `Expected the session cookie "${name}", but the browser has none for ${this.page.url()}.`, 'The session cookie is set by the first answer of the app; worldParameters.session.cookieName names it (the key of the session options of the endpoint).');
  }
  const problems = [];
  if (how.includes('kept from scripts') && !cookie.httpOnly) problems.push('it is not HttpOnly (a script of the page can read it)');
  if (how.includes('HTTPS only') && !cookie.secure) problems.push('it is not Secure (it is sent over plain HTTP too)');
  if (how.includes('HTTPS only') && !['Lax', 'Strict'].includes(cookie.sameSite)) problems.push(`its SameSite is ${cookie.sameSite}`);
  if (problems.length) {
    throw failure(this, `The session cookie "${name}" is not safe: ${problems.join('; ')}.`, 'The session options of the endpoint (@session_options) set the cookie: http_only is on by default, same_site: "Lax", and secure: true makes it HTTPS only.');
  }
});

/** An address of the users registry by its handle, or the address as written. */
function addressOf(world, who) {
  const users = (world.parameters && world.parameters.users) || {};
  return users[who] ? resolveUser(world, who).login : who;
}

/**
 * Ask for a login link by email, as a person who forgot the password does:
 * the login page's form with an email field and no password field, filled in
 * with the account's email (by its handle, or an address as written) and sent.
 *
 * Example #1: When I ask for a login link for "editor"
 * Example #2: And I ask for a login link for "administrator"
 * Example #3: When we ask for a login link for "editor"
 * Example #4: When I ask for a login link for "nobody@example.com"
 * Example #5: Given I ask for a login link for "editor"
 */
When(/^(I |we )*ask for a login link for "([^"]+)"$/, { timeout: 60000 }, async function (pronounCase, who) {
  const address = addressOf(this, who);
  await this.page.goto('about:blank').catch(() => {});
  await this.page.context().clearCookies();
  forgetSession(this);
  await open(this, loginPath(this));
  const form = linkForm(this);
  if (!(await form.count())) {
    throw failure(this, `Expected a form that sends a login link (an email field and no password field) at ${this.page.url()}, but there is none.`, 'The generated login page has two forms: one sends a login link by email, the other logs in with a password.');
  }
  await form.locator('input[type="email"]').first().fill(address);
  await pageReady(this);
  this.__mailSince = Math.min(this.__mailSince || Date.now(), Date.now());
  await afterAction(this, () => form.locator('button[type="submit"], button:not([type]), input[type="submit"]').first().click({ timeout: budget(this) }));
});

/**
 * An e-mail to an account (by its handle, or an address as written) arrived in
 * the mailbox of the app since the scenario began, with a subject (a part of
 * it is enough).
 *
 * Example #1: Then an email with the subject "Log in instructions" should be sent to "editor"
 * Example #2: And an email with the subject "Log in instructions" should be sent to "administrator"
 * Example #3: Then an e-mail with the subject "Log in instructions" should be sent to "editor@example.com"
 * Example #4: Then an email with the subject "Confirmation instructions" should be sent to "editor"
 * Example #5: And an email with the subject "instructions" should be sent to "editor"
 */
Then(/^an e-?mail with the subject "([^"]+)" should be sent to "([^"]+)"$/, { timeout: 60000 }, async function (subject, who) {
  const mail = await mailTo(this, addressOf(this, who), { since: this.__mailSince, subject });
  this.__lastMail = mail;
});

/**
 * No e-mail to an address arrived in the mailbox of the app since the
 * scenario began: an address with no account gets no mail, though the page
 * says the same words to everyone.
 *
 * Example #1: Then no email should be sent to "nobody@example.com"
 * Example #2: And no email should be sent to "nobody@example.com"
 * Example #3: Then no e-mail should be sent to "nobody@example.org"
 * Example #4: But no email should be sent to "nobody@example.com"
 * Example #5: Then no e-mail should be sent to "nobody@example.com"
 */
Then(/^no e-?mail should be sent to "([^"]+)"$/, { timeout: 60000 }, async function (who) {
  const address = addressOf(this, who);
  let mail = null;
  try {
    mail = await mailTo(this, address, { since: this.__mailSince, timeout: 3000 });
  } catch (err) {
    if (!/No e-mail/.test(String(err && err.message))) throw err;
  }
  if (mail) {
    throw failure(this, `Expected no e-mail to ${address}, but "${mail.subject}" arrived.`, 'An app that sends a login link answers every address with the same words, but sends mail only to an account it has.');
  }
});

/**
 * Follow the link to the app in the newest e-mail to an account since the
 * scenario began (a login link, a confirmation link), in this browser.
 *
 * Example #1: When I follow the link of the latest email to "editor"
 * Example #2: And I follow the link of the latest email to "administrator"
 * Example #3: When we follow the link of the latest e-mail to "editor"
 * Example #4: When I follow the link of the latest email to "editor@example.com"
 * Example #5: And we follow the link of the latest email to "editor"
 */
When(/^(I |we )*follow the link of the latest e-?mail to "([^"]+)"$/, { timeout: 60000 }, async function (pronounCase, who) {
  const address = addressOf(this, who);
  const mail = await mailTo(this, address, { since: this.__mailSince });
  const links = mailLinks(this, mail);
  if (!links.length) {
    throw failure(this, `Expected a link to the app in the e-mail "${mail.subject}" to ${address}, but it has none.`, 'The e-mail must link to the address of the app (the url of the endpoint: PHX_HOST in production).');
  }
  await open(this, links[0]);
});

/**
 * The login is remembered on this device: the browser keeps a cookie of the
 * app that outlives the browser session (the "remember me" cookie), or not.
 *
 * Example #1: Then the login should be remembered on this device
 * Example #2: Then the login should not be remembered on this device
 * Example #3: And the login should be remembered on this device
 * Example #4: But the login should not be remembered on this device
 * Example #5: And the login should not be remembered on this device
 */
Then(/^the login should( not)* be remembered on this device$/, async function (not) {
  await pageReady(this);
  const session = sessionCookie(this);
  const cookies = await this.page.context().cookies(this.page.url());
  const lasting = cookies.filter((c) => c.name !== session && c.expires > Date.now() / 1000 + 24 * 3600 && /remember/i.test(c.name));
  if (!not && !lasting.length) {
    throw failure(this, `Expected a cookie that remembers the login on this device, but the browser has ${listed(cookies.map((c) => `${c.name}${c.expires > 0 ? '' : ' (session)'}`))}.`, 'A login with "stay logged in" (remember_me=true) writes a signed cookie that lasts for days (the remember-me cookie of the authentication plug).');
  }
  if (not && lasting.length) {
    throw failure(this, `Expected the login not to be remembered, but the browser keeps ${listed(lasting.map((c) => c.name))} until ${new Date(lasting[0].expires * 1000).toISOString()}.`, 'A login "only this time" writes no remember-me cookie.');
  }
});
