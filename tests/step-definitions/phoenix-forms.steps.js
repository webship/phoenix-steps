'use strict';

// Forms: a form sent with its button and its answer waited for (a new page,
// the same page with the errors of its checks, or the answer of a live page
// over its socket, then the form the browser sends itself when the live page
// asks it to), a field changed and checked as it is typed in, the errors
// beside each field, a field kept or emptied after a refusal, the flash
// messages and closing one, and a form or a link sent with a security token
// the server no longer accepts.

const { Then, When } = require('@cucumber/cucumber');
const {
  budget,
  clean,
  failure,
  listed,
  pathOf,
  pageReady,
  afterAction,
  clickControl,
  appInfo,
  documentId,
  buttonByName,
  controlByName,
  visibleNames,
  fieldByLabel,
  visibleFields,
  fieldError,
  pageMessages,
  shownMessages,
  eventually,
  open,
} = require('./phoenix-helpers');

/** The visible button a person reads this name on, or a failure that lists the buttons there are. */
async function button(world, name) {
  const locator = await buttonByName(world, name);
  if (!(await locator.count())) {
    throw failure(world, `Expected a button "${name}", but ${world.page.url()} has none. Visible buttons: ${listed(await visibleNames(world, 'button'))}.`, 'A button is found by the words a person reads on it (its text, label or accessible name).');
  }
  return locator;
}

/** The visible field with this label, or a failure that lists the fields there are. */
async function field(world, label) {
  const locator = await fieldByLabel(world, label);
  if (!(await locator.count())) {
    throw failure(world, `Expected a field "${label}", but ${world.page.url()} has none. Visible fields: ${listed(await visibleFields(world))}.`, 'A field is found by its label, then its placeholder, then its name.');
  }
  return locator;
}

/** What the scenario knows before it sends a form: the document and the address. */
async function before(world) {
  return { doc: await documentId(world), url: world.page.url() };
}

/**
 * Press a control and wait for every answer it brings: the page the server
 * sends next, or the answer of the live page; and when the live page then
 * asks the browser to send the form itself (a login form does: its fields are
 * checked over the socket, then posted), the new page.
 */
async function pressAndWait(world, locator) {
  const doc = await documentId(world);
  await afterAction(world, () => clickControl(world, locator));
  const triggered = await world.page.evaluate(() => !!document.querySelector('form[phx-trigger-action]')).catch(() => false);
  if (triggered && (await documentId(world)) === doc) {
    await world.page.waitForFunction((d) => !window.__webshipPhoenix || window.__webshipPhoenix.document !== d, doc, { timeout: budget(world), polling: 100 }).catch(() => {});
    await world.page.waitForLoadState('load', { timeout: budget(world) }).catch(() => {});
    await pageReady(world);
  }
}

/**
 * Press the button of a form and wait for the answer: the page the server
 * sends next (after the form was taken, or the same page with the errors of
 * its checks), or the answer of the live page, and the page ready.
 *
 * Example #1: When I send the form with "Save Product"
 * Example #2: And I send the form with "Log in and stay logged in"
 * Example #3: When we send the form with "Create an account"
 * Example #4: When I send the form with "Log in with email"
 * Example #5: And we send the form with "Log me in only this time"
 */
When(/^(I |we )*send the form with "([^"]+)"$/, { timeout: 60000 }, async function (pronounCase, name) {
  await pageReady(this);
  this.__formBefore = await before(this);
  const locator = await button(this, name);
  // A form sent by the browser to its action and refused there is rendered again at that address.
  this.__formBefore.action = await locator.evaluate((el) => {
    const form = el.form || el.closest('form');
    return form && form.getAttribute('action') ? new URL(form.getAttribute('action'), document.baseURI).href : '';
  }).catch(() => '');
  this.__formBefore.button = name;
  await pressAndWait(this, locator);
});

/**
 * Send a form, or use a link that sends a DELETE or a POST, with a security
 * token the server no longer accepts, as after a session that ran out in
 * another tab: the form's hidden `_csrf_token` field, or the link's
 * `data-csrf`, is changed first; then the control is pressed.
 *
 * Example #1: When I use the link "Log out" with an expired security token
 * Example #2: When I send the form with "Save Product" and an expired security token
 * Example #3: And we use the link "Log out" with an expired security token
 * Example #4: When I send the form with "Log in and stay logged in" and an expired security token
 * Example #5: And I send the form with "Create an account" and an expired security token
 */
When(/^(I |we )*(?:send the form with "([^"]+)" and|use the link "([^"]+)" with) an expired security token$/, { timeout: 60000 }, async function (pronounCase, formName, linkName) {
  await pageReady(this);
  this.__formBefore = await before(this);
  const name = formName || linkName;
  const locator = formName ? await button(this, name) : await controlByName(this, name);
  if (!(await locator.count())) {
    throw failure(this, `Expected a link "${name}", but ${this.page.url()} has none. Visible links and buttons: ${listed(await visibleNames(this, 'any'))}.`, 'A link is found by the words a person reads.');
  }
  const changed = await locator.evaluate((el) => {
    const expired = 'an-expired-security-token';
    if (el.hasAttribute('data-csrf')) { el.setAttribute('data-csrf', expired); return 'link'; }
    const form = el.form || el.closest('form');
    const token = form && form.querySelector('input[type="hidden"][name="_csrf_token"]');
    if (!token) return '';
    token.value = expired;
    return 'form';
  });
  if (!changed) {
    throw failure(this, `Expected the ${formName ? 'form of the button' : 'link'} "${name}" to carry a security token, but it has neither a hidden _csrf_token field nor data-csrf (${this.page.url()}).`, 'A form sent by the browser carries a hidden _csrf_token field (a form component with an action); a link with method="delete" carries data-csrf. A form a live page sends over its socket has no field of its own to change.');
  }
  await afterAction(this, () => clickControl(this, locator));
});

/**
 * Change a field the way a person types in it, and wait for the live page to
 * check it: the page sends the form's fields to the server on every change,
 * and the server answers with the errors of its checks. On a page that is not
 * live the field is only filled in.
 *
 * Example #1: When I change the field "Name" to ""
 * Example #2: And I change the field "Price" to "-1"
 * Example #3: When we change the field "Email" to "not an email"
 * Example #4: When I change the field "Name" to "Webship test product"
 * Example #5: And we change the field "Password" to "short"
 */
When(/^(I |we )*change the field "([^"]+)" to "([^"]*)"$/, { timeout: 60000 }, async function (pronounCase, label, value) {
  await pageReady(this);
  // A live page sends the form's fields to the server on a change: that counts as sending the form.
  this.__formBefore = await before(this);
  const locator = await field(this, label);
  await locator.fill(value, { timeout: budget(this) });
  // A field that held this value already gets no input event from fill(): send one, as typing would.
  await locator.evaluate((el) => {
    el.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await pageReady(this);
});

/**
 * The page the form was sent from is shown again: the server refused the form
 * (the errors of its checks, or a message) and the browser is still where it
 * was.
 *
 * Example #1: Then the form should have been sent back to me
 * Example #2: And the form should have been sent back to me
 * Example #3: Then the form should have been sent back to us
 * Example #4: But the form should have been sent back to me
 * Example #5: And the form should have been sent back to us
 */
Then(/^the form should have been sent back to (?:me|us)$/, async function () {
  const was = this.__formBefore;
  if (!was) throw failure(this, 'Expected a form sent earlier in the scenario, but none was.', 'Send one first: "When I send the form with "Save Product"".');
  await pageReady(this);
  const here = pathOf(this.page.url());
  // Refused, the form is where it was (a live page keeps it), or rendered again at the address it was
  // sent to (a controller renders it again in its answer), with its button still there.
  const again = !!was.action && here === pathOf(was.action) && !!was.button
    && (await (await buttonByName(this, was.button)).count()) > 0;
  if (here !== pathOf(was.url) && !again) {
    throw failure(this, `Expected the server to send the form back to ${was.url}, but the browser is on ${this.page.url()}: the form was taken.`, 'A form the server refuses is shown again with the errors of its checks: a live page keeps it on the page, a controller renders it again in the answer to the address it was sent to.');
  }
});

/**
 * A field shows an error of the server's checks: the text its
 * `aria-describedby` names, or the error beside it in its own wrapper. The
 * field must also be marked as invalid (`aria-invalid`, or the class the
 * app gives a field with an error).
 *
 * Example #1: Then the field "Name" should show the error "can't be blank"
 * Example #2: And the field "Email" should show the error "must have the @ sign and no spaces"
 * Example #3: Then the field "Email" should show the error "has already been taken"
 * Example #4: And the field "Password" should show the error "should be at least 12 character(s)"
 * Example #5: Then the field "Confirm new password" should show the error "does not match password"
 */
Then(/^the field "([^"]+)" should show the error "([^"]+)"$/, async function (label, expected) {
  await pageReady(this);
  const locator = await field(this, label);
  const want = clean(expected).toLowerCase();
  const found = await eventually(this, () => fieldError(locator), (e) => e.invalid && e.text.toLowerCase().includes(want));
  if (!found.text.toLowerCase().includes(want)) {
    throw failure(this, `Expected the field "${label}" to show the error "${expected}", but it shows ${found.text ? `"${found.text}"` : 'no error'} (${this.page.url()}).`, 'The error of a field is the text its aria-describedby names, or the error element beside it in its wrapper; the changeset of the form words it. A live form shows the error of a field only once the field was used (typed in, or the form sent).');
  }
  if (!found.invalid) {
    throw failure(this, `The field "${label}" shows the error "${found.text}", but it is not marked as invalid.`, 'A field with an error is marked: aria-invalid="true", or the error class of the input component.');
  }
});

/**
 * A field shows no error of the server's checks, and is not marked as
 * invalid.
 *
 * Example #1: Then the field "Name" should show no error
 * Example #2: And the field "Email" should show no error
 * Example #3: Then the field "Price" should show no error
 * Example #4: But the field "Description" should show no error
 * Example #5: And the field "Password" should show no error
 */
Then(/^the field "([^"]+)" should show no error$/, async function (label) {
  await pageReady(this);
  const locator = await field(this, label);
  const found = await eventually(this, () => fieldError(locator), (e) => !e.invalid && !e.text, 500);
  if (found.invalid || found.text) {
    throw failure(this, `Expected the field "${label}" to show no error, but it ${found.text ? `shows "${found.text}"` : 'is marked as invalid'} (${this.page.url()}).`, 'Only a field the server\'s checks refused shows an error.');
  }
});

/**
 * The fields of the page show these errors, each with its error (a table
 * with the columns field and error); with "only", no other field shows one.
 *
 * Example #1: Then the fields should show these errors:
 * Example #2: And the fields should show these errors:
 * Example #3: Then the fields should show these errors only:
 * Example #4: But the fields should show these errors:
 * Example #5: Then the fields should show these errors only:
 */
Then(/^the fields should show these errors( only)*:$/, async function (only, table) {
  await pageReady(this);
  const rows = table.raw().filter((r) => r.length >= 2 && !(clean(r[0]).toLowerCase() === 'field' && clean(r[1]).toLowerCase() === 'error'));
  const problems = [];
  for (const [label, expected] of rows) {
    const locator = await field(this, label);
    const want = clean(expected).toLowerCase();
    const found = await eventually(this, () => fieldError(locator), (e) => e.invalid && e.text.toLowerCase().includes(want));
    if (!found.invalid || !found.text.toLowerCase().includes(want)) problems.push(`"${label}": expected "${expected}", found ${found.text ? `"${found.text}"` : 'no error'}`);
  }
  if (only) {
    const listedLabels = rows.map((r) => clean(r[0]).toLowerCase());
    const labels = await this.page.evaluate(() => [...document.querySelectorAll('input:not([type="hidden"]), select, textarea')]
      .filter((el) => el.offsetWidth || el.offsetHeight)
      .map((el) => (el.labels && el.labels[0] ? el.labels[0].textContent : el.getAttribute('aria-label') || el.name || '').replace(/\s+/g, ' ').trim())
      .filter(Boolean));
    for (const label of labels) {
      if (listedLabels.includes(clean(label).toLowerCase())) continue;
      const found = await fieldError(await fieldByLabel(this, label));
      if (found.text) problems.push(`"${label}": shows "${found.text}", which the table does not list`);
    }
  }
  if (problems.length) {
    throw failure(this, `The errors of the fields are not the expected ones (${this.page.url()}): ${problems.join('; ')}.`, 'Each row names a field by its label and a part of its error.');
  }
});

/**
 * A message of the page: a flash message, an alert, a status message or a
 * live region. A message that was shown and then closed still counts.
 *
 * Example #1: Then I should see the message "Product created successfully"
 * Example #2: And I should see the message "Invalid email or password"
 * Example #3: Then we should see the message "You must log in to access this page."
 * Example #4: Then I should not see the message "Invalid email or password"
 * Example #5: But we should not see the message "Product updated successfully"
 */
Then(/^(I |we )*should( not)* see the message "([^"]+)"$/, async function (pronounCase, not, expected) {
  await pageReady(this);
  const want = clean(expected);
  // A message that was closed counts as seen; "not" reads only what the page shows now.
  const read = async () => (not ? pageMessages(this) : [...await pageMessages(this), ...await shownMessages(this)]);
  const has = (m) => m.some((x) => x.includes(want));
  const messages = await eventually(this, read, (m) => (not ? !has(m) : has(m)), not ? 500 : budget(this));
  if (!not && !has(messages)) {
    throw failure(this, `Expected the message "${expected}", but the page's messages are ${listed(messages)} (${this.page.url()}).`, 'A message is read from the flash messages, the alerts, the status messages and the live regions of the page (role="alert", role="status", aria-live).');
  }
  if (not && has(messages)) {
    throw failure(this, `Expected no message "${expected}", but the page shows it (${this.page.url()}).`, 'A flash message is shown on the next page only; a reload drops it.');
  }
});

/**
 * A flash message is shown once: it is on the page now, and gone when the
 * same address is opened again.
 *
 * Example #1: Then the message "Product created successfully" should be shown only once
 * Example #2: And the message "Invalid email or password" should be shown only once
 * Example #3: Then the message "Welcome back!" should be shown just once
 * Example #4: But the message "You must log in to access this page." should be shown just once
 * Example #5: And the message "Logged out successfully." should be shown only once
 */
Then(/^the message "([^"]+)" should be shown (?:only|just) once$/, { timeout: 60000 }, async function (expected) {
  await pageReady(this);
  const want = clean(expected);
  const read = async () => [...await pageMessages(this), ...await shownMessages(this)];
  const first = await eventually(this, read, (m) => m.some((x) => x.includes(want)));
  if (!first.some((x) => x.includes(want))) {
    throw failure(this, `Expected the message "${expected}" on the page, but its messages are ${listed(first)} (${this.page.url()}).`, 'Do what sets it first.');
  }
  await open(this, this.page.url());
  const again = await eventually(this, () => pageMessages(this), (m) => !m.some((x) => x.includes(want)), 500);
  if (again.some((x) => x.includes(want))) {
    throw failure(this, `Expected the message "${expected}" to be gone when the page is opened again, but it is still there (${this.page.url()}).`, 'A flash message (put_flash) lives for the next page only.');
  }
});

/**
 * Close a flash message the way a person does (its close button, or the
 * message itself when it closes on a click), and wait until it is gone.
 *
 * Example #1: When I close the message "Product created successfully"
 * Example #2: And I close the message "Welcome back!"
 * Example #3: When we close the message "Product updated successfully"
 * Example #4: And we close the message "Invalid email or password"
 * Example #5: Then I close the message "Logged out successfully."
 */
When(/^(I |we )*close the message "([^"]+)"$/, { timeout: 60000 }, async function (pronounCase, expected) {
  await pageReady(this);
  const message = this.page.locator('[role="alert"], [role="status"]').filter({ hasText: clean(expected) }).filter({ visible: true }).first();
  if (!(await message.count())) {
    throw failure(this, `Expected the message "${expected}" on the page, but its messages are ${listed(await pageMessages(this))} (${this.page.url()}).`, 'Close a message the page shows now.');
  }
  const close = message.getByRole('button', { name: /close|dismiss/i }).first();
  const target = (await close.count()) ? close : message;
  await afterAction(this, () => clickControl(this, target));
  const gone = await eventually(this, () => pageMessages(this), (m) => !m.some((x) => x.includes(clean(expected))));
  if (gone.some((x) => x.includes(clean(expected)))) {
    throw failure(this, `Expected the message "${expected}" to close, but it is still shown (${this.page.url()}).`, 'A flash message closes on a click (it clears the flash on the server and hides itself).');
  }
});

/**
 * A field kept what was typed in it when the server sent the form back, or
 * is empty: a password field is never filled in again by the server.
 *
 * Example #1: Then the field "Email" should still hold "administrator@example.com"
 * Example #2: And the field "Name" should still hold "Webship test product"
 * Example #3: Then the field "Password" should be empty again
 * Example #4: And the field "Confirm new password" should be empty again
 * Example #5: But the field "Email" should still hold "editor@example.com"
 */
Then(/^the field "([^"]+)" should (?:still hold "([^"]*)"|(be empty again))$/, async function (label, expected, empty) {
  await pageReady(this);
  const locator = await field(this, label);
  const want = empty ? '' : expected;
  const value = await eventually(this, () => locator.inputValue().catch(() => ''), (v) => v === want);
  if (value !== want) {
    throw failure(this, `Expected the field "${label}" to ${want ? `still hold "${want}"` : 'be empty'}, but it holds "${value}" (${this.page.url()}).`, want ? 'A form the server sends back keeps what was typed (the params of the changeset), except passwords.' : 'A password field is rendered without its value (the input component of a password field is given no value).');
  }
});

/**
 * The form was sent the way the page sends it: over the socket of the live
 * page (the document stays), or by the browser itself (a new document).
 *
 * Example #1: Then the form should have been sent without a full page reload
 * Example #2: Then the form should have been sent with a full page reload
 * Example #3: And the last form should have been sent without a full page reload
 * Example #4: And the last form should have been sent with a full page reload
 * Example #5: But the form should have been sent with a full page reload
 */
Then(/^the( last)* form should have been sent (without|with) a full page reload$/, async function (last, how) {
  const was = this.__formBefore;
  if (!was) throw failure(this, 'Expected a form sent earlier in the scenario, but none was.', 'Send one first: "When I send the form with "Save Product"".');
  await pageReady(this);
  const same = (await documentId(this)) === was.doc;
  const info = await appInfo(this);
  if (how === 'without' && !same) {
    throw failure(this, `Expected the form to have been sent over the socket of the live page, but the browser loaded a new document (${this.page.url()}).`, 'A form of a live page is sent over its socket when it has phx-submit; a form with an action and no phx-submit, or one the live page asks the browser to send (phx-trigger-action), loads a new document.');
  }
  if (how === 'with' && same) {
    throw failure(this, `Expected the browser to send the form itself (a new document), but the page stayed (${this.page.url()}${info.live ? ': the live page took the form over its socket' : ''}).`, 'This holds for a form with an action and no phx-submit, and for a page that is not live.');
  }
});
