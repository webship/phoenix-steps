'use strict';

// The records of a list (the table a generated list page shows, one row per
// record): a record shown or not, a record opened, a link or a button of a
// record's row pressed (with the confirmation the browser asks for, accepted
// or refused), a record gone from a live list without a reload, and a record
// another page of the same account changed, shown on a live list without a
// reload.

const { Then, When } = require('@cucumber/cucumber');
const {
  eventually,
  failure,
  listed,
  pageReady,
  afterAction,
  clickControl,
  documentId,
  controlByName,
  shownControl,
  open,
  documentScript,
  documents,
  siteUrl,
  recordRows,
  rowHolds,
  rowSummaries,
  recordRow,
} = require('./phoenix-helpers');

/** Wait until the list holds (or no longer holds) a record; fails with the records it lists. */
async function waitForRecord(world, name, present) {
  await pageReady(world);
  await eventually(world, () => recordRows(world), (rows) => rows.some((row) => rowHolds(row, name)) === present, {
    message: present ? `Expected the record "${name}" in the list, but the list does not show it.` : `Expected no record "${name}" in the list, but the list still shows it.`,
    found: (rows) => `the records ${listed(rowSummaries(rows || []))}`,
    hint: present
      ? 'a record is found by the words of one of the cells of its row in the table of the page.'
      : 'a record deleted from a live list leaves the list when the server answers the event (its row is removed from the stream).',
  });
}

/** The row of a record, once the list shows it. */
async function existingRow(world, name) {
  await waitForRecord(world, name, true);
  return recordRow(world, name);
}

/**
 * The list of the page shows a record (a row of its table with a cell of
 * these words), or does not. A live list that drops a record drops its row
 * without a reload: "not" waits until it is gone.
 *
 * Example #1: Then the list should show the record "Webship test product"
 * Example #2: Then the list should not show the record "Webship test product"
 * Example #3: And the list should show the record "Webship renamed product"
 * Example #4: But the list should not show the record "Webship renamed product"
 * Example #5: Then the list should show the record "19.99"
 */
Then(/^the list should( not)* show the record "([^"]+)"$/, async function (not, name) {
  await waitForRecord(this, name, !not);
});

/**
 * Open a record from the list: a click on its row, as a person does (the row
 * leads to the page of the record), and wait for that page.
 *
 * Example #1: When I open the record "Webship test product"
 * Example #2: And I open the record "Webship renamed product"
 * Example #3: When we open the record "Webship test product"
 * Example #4: Given I open the record "Webship test product"
 * Example #5: And we open the record "Webship renamed product"
 */
When(/^(?:I |we )*open the record "([^"]+)"$/, async function (name) {
  const row = await existingRow(this, name);
  const cell = row.locator('td').filter({ hasText: name }).first();
  await afterAction(this, () => clickControl(this, cell, `the record "${name}"`));
});

/**
 * Press a link or a button in the row of a record (Edit, Show, Delete …) and
 * wait for the answer. With "and confirm" (or "and cancel") the browser asks
 * to confirm first, and the step accepts (or refuses) it; a control that asks
 * and a step that does not say what to answer fails, and so does the other
 * way round.
 *
 * Example #1: When I press "Edit" in the record "Webship test product"
 * Example #2: When I press "Delete" in the record "Webship test product" and confirm
 * Example #3: And I press "Delete" in the record "Webship test product" and cancel
 * Example #4: When we press "Show" in the record "Webship renamed product"
 * Example #5: And we press "Delete" in the record "Webship renamed product" and confirm
 */
When(/^(?:I |we )*press "([^"]+)" in the record "([^"]+)"(?: and (confirm|cancel))?$/, async function (control, name, answer) {
  const row = await existingRow(this, name);
  const locator = await shownControl(this, controlByName(this, control, row), {
    kind: 'link or button', name: control, where: `in the row of the record "${name}"`, scope: row,
    hint: 'the controls of a row are its links and buttons, found by the whole words a person reads.',
  });
  // The answer to the browser's question is set before the click, as webship-js's dialog steps do.
  const asked = [];
  const onDialog = async (dialog) => {
    asked.push(dialog.message());
    if (answer === 'confirm') await dialog.accept();
    else await dialog.dismiss();
  };
  this.page.on('dialog', onDialog);
  try {
    await afterAction(this, () => clickControl(this, locator, control));
  } finally {
    this.page.off('dialog', onDialog);
  }
  if (answer && !asked.length) {
    throw failure(this, `Expected "${control}" in the record "${name}" to ask for a confirmation, but the browser asked nothing.`, {
      hint: `a control that asks first carries data-confirm with the question: When I press "${control}" in the record "${name}"`,
    });
  }
  if (!answer && asked.length) {
    throw failure(this, `"${control}" in the record "${name}" asked for a confirmation, and the step did not say what to answer: it was refused.`, {
      found: `the question "${asked[0]}"`,
      hint: `say it: When I press "${control}" in the record "${name}" and confirm`,
    });
  }
});

/**
 * Open the same address in a second page of the same browser (the same
 * account), and go on in the first; then a step in the second page changes
 * a record, and the first page shows it without a reload.
 *
 * Example #1: Given I open "/products" in a second page
 * Example #2: And I open "/products/new" in a second page
 * Example #3: Given we open "/products" in a second page
 * Example #4: When I open "/products/new" in a second page
 * Example #5: And we open "/products" in a second page
 */
When(/^(?:I |we )*open "([^"]+)" in a second page$/, async function (url) {
  if (this.__secondPage) await this.__secondPage.close();
  const page = await this.page.context().newPage();
  await page.addInitScript(documentScript);
  documents(page);
  this.__secondPage = page;
  this.__firstPage = this.page;
  this.page = page;
  try {
    await open(this, siteUrl(this, url));
  } finally {
    this.page = this.__firstPage;
  }
  await this.page.bringToFront();
});

/**
 * Run the steps that follow in the second page (opened with "I open ... in a
 * second page"), or back in the first one. The second page is closed when
 * the scenario goes back to the first one.
 *
 * Example #1: When I switch to the second page
 * Example #2: When I switch back to the first page
 * Example #3: And we switch to the second page
 * Example #4: And we switch back to the first page
 * Example #5: Then I switch back to the first page
 */
When(/^(?:I |we )*switch (to the second|back to the first) page$/, async function (which) {
  if (which === 'to the second') {
    if (!this.__secondPage) throw failure(this, 'Expected a second page, but the scenario opened none.', { hint: 'open one first: Given I open "/products" in a second page' });
    this.__firstPage = this.__firstPage || this.page;
    this.page = this.__secondPage;
    await this.page.bringToFront();
    await pageReady(this);
    return;
  }
  if (!this.__firstPage) throw failure(this, 'Expected a first page to go back to, but the scenario never switched pages.', { hint: 'switch to the second page first: When I switch to the second page' });
  const second = this.__secondPage;
  this.page = this.__firstPage;
  this.__secondPage = null;
  this.__firstPage = null;
  if (second && second !== this.page) await second.close();
  await this.page.bringToFront();
  await pageReady(this);
});

/**
 * The page is still the same document: what changed on it came without a
 * reload (a live page changed by the server, an event, a live navigation).
 *
 * Example #1: Then the page should not have been loaded again
 * Example #2: And the page should not have been loaded again
 * Example #3: Then the page should not have been reloaded
 * Example #4: But the page should not have been loaded again
 * Example #5: And the page should not have been reloaded
 */
Then(/^the page should not have been (?:loaded again|reloaded)$/, async function () {
  await pageReady(this);
  const known = this.__documentAtStart;
  if (!known) {
    throw failure(this, 'Expected the scenario to have noted the page to compare with, but it noted none.', { hint: 'note the page first: When I note the page as it is now' });
  }
  if (known.page === this.page && known.doc !== (await documentId(this))) {
    throw failure(this, 'Expected the page to change without a reload, but the browser loaded a new document.', {
      hint: 'a live page changes in place: the server sends what changed over the socket.',
    });
  }
});

/**
 * Remember the document of the page as it is now, to check later that the
 * page was not loaded again.
 *
 * Example #1: Given I note the page as it is now
 * Example #2: And I note the page as it is now
 * Example #3: Given we note the page as it is now
 * Example #4: When I note the page as it is now
 * Example #5: And we note the page as it is now
 */
When(/^(?:I |we )*note the page as it is now$/, async function () {
  await pageReady(this);
  this.__documentAtStart = { doc: await documentId(this), page: this.page };
});
