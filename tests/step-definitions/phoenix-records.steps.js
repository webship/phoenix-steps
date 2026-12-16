'use strict';

// The records of a list (the table a generated list page shows, one row per
// record): a record shown or not, a record opened, a link or a button of a
// record's row pressed (with the confirmation the browser asks for, accepted
// or refused), a record gone from a live list without a reload, and a record
// another page of the same account changed, shown on a live list without a
// reload.

const { Then, When } = require('@cucumber/cucumber');
const {
  budget,
  failure,
  listed,
  pageReady,
  afterAction,
  clickControl,
  documentId,
  controlByName,
  visibleNames,
  eventually,
  frames,
  open,
  documentScript,
  documents,
  siteUrl,
} = require('./phoenix-helpers');

/** The rows of the records of the page: the rows of the body of its table (or its tables). */
function rows(world) {
  return world.page.locator('table tbody tr').filter({ visible: true });
}

/** The words of each record row of the page, for a failure message. */
async function rowTexts(world) {
  return world.page.evaluate(() => [...document.querySelectorAll('table tbody tr')]
    .filter((tr) => tr.offsetWidth || tr.offsetHeight)
    .map((tr) => [...tr.querySelectorAll('td')].map((td) => td.textContent.replace(/\s+/g, ' ').trim()).filter(Boolean).slice(0, 3).join(' | '))
    .filter(Boolean)
    .slice(0, 15)).catch(() => []);
}

/** The number of record rows that have a cell with these words exactly (or, failing that, that hold them). */
async function countRecord(world, name) {
  return world.page.evaluate((wanted) => {
    const norm = (t) => String(t || '').replace(/\s+/g, ' ').trim().toLowerCase();
    const visible = [...document.querySelectorAll('table tbody tr')].filter((tr) => tr.offsetWidth || tr.offsetHeight);
    const exact = visible.filter((tr) => [...tr.querySelectorAll('td')].some((td) => norm(td.textContent) === norm(wanted)));
    return exact.length || visible.filter((tr) => norm(tr.textContent).includes(norm(wanted))).length;
  }, name).catch(() => 0);
}

/** The row of a record: the first record row with a cell of these words exactly, else one that holds them. */
async function recordRow(world, name) {
  const all = rows(world);
  const exact = all.filter({ has: world.page.locator('td', { hasText: new RegExp(`^\\s*${String(name).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`, 'i') }) });
  if (await exact.count()) return exact.first();
  return all.filter({ hasText: name }).first();
}

/** The row of a record, or a failure that lists the records there are. */
async function existingRow(world, name) {
  await pageReady(world);
  const read = () => countRecord(world, name);
  if (!(await eventually(world, read, (n) => n > 0))) {
    throw failure(world, `Expected a record "${name}" in the list, but ${world.page.url()} lists ${listed(await rowTexts(world))}.`, 'A record is found by the words of one of the cells of its row in the table of the page.');
  }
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
Then(/^the list should( not)* show the record "([^"]+)"$/, { timeout: 60000 }, async function (not, name) {
  await pageReady(this);
  const count = await eventually(this, () => countRecord(this, name), (n) => (not ? n === 0 : n > 0), budget(this));
  if (!not && !count) {
    throw failure(this, `Expected the record "${name}" in the list, but ${this.page.url()} lists ${listed(await rowTexts(this))}.`, 'A record is found by the words of one of the cells of its row in the table of the page.');
  }
  if (not && count) {
    throw failure(this, `Expected no record "${name}" in the list, but ${this.page.url()} still shows ${count} row(s) with it.`, 'A record deleted from a live list leaves the list when the server answers the event (its row is removed from the stream).');
  }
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
When(/^(I |we )*open the record "([^"]+)"$/, { timeout: 60000 }, async function (pronounCase, name) {
  const row = await existingRow(this, name);
  const cell = row.locator('td').filter({ hasText: name }).first();
  const target = (await cell.count()) ? cell : row.locator('td').first();
  await afterAction(this, () => clickControl(this, target));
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
When(/^(I |we )*press "([^"]+)" in the record "([^"]+)"(?: and (confirm|cancel))?$/, { timeout: 60000 }, async function (pronounCase, control, name, answer) {
  const row = await existingRow(this, name);
  const locator = await controlByName(this, control, row);
  if (!(await locator.count())) {
    throw failure(this, `Expected a link or a button "${control}" in the row of the record "${name}", but it has ${listed(await visibleNames(this, 'any', row))}.`, 'The controls of a row are its links and buttons, found by the words a person reads.');
  }
  const asked = [];
  const onDialog = async (dialog) => {
    asked.push(dialog.message());
    if (answer === 'confirm') await dialog.accept().catch(() => {});
    else await dialog.dismiss().catch(() => {});
  };
  this.page.on('dialog', onDialog);
  try {
    await afterAction(this, () => clickControl(this, locator));
    await frames(this);
  } finally {
    this.page.off('dialog', onDialog);
  }
  if (answer && !asked.length) {
    throw failure(this, `Expected "${control}" in the record "${name}" to ask for a confirmation, but the browser asked nothing (${this.page.url()}).`, 'A control that asks first carries data-confirm with the question.');
  }
  if (!answer && asked.length) {
    throw failure(this, `"${control}" in the record "${name}" asked "${asked[0]}", and the step did not say what to answer: it was refused.`, `Say it: When I press "${control}" in the record "${name}" and confirm (or and cancel).`);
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
When(/^(I |we )*open "([^"]+)" in a second page$/, { timeout: 60000 }, async function (pronounCase, url) {
  if (this.__secondPage) await this.__secondPage.close().catch(() => {});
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
  await this.page.bringToFront().catch(() => {});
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
When(/^(I |we )*switch (to the second|back to the first) page$/, { timeout: 60000 }, async function (pronounCase, which) {
  if (which === 'to the second') {
    if (!this.__secondPage) throw failure(this, 'Expected a second page, but the scenario opened none.', 'Open one first: "Given I open "/products" in a second page".');
    this.__firstPage = this.__firstPage || this.page;
    this.page = this.__secondPage;
    await this.page.bringToFront().catch(() => {});
    await pageReady(this);
    return;
  }
  if (!this.__firstPage) throw failure(this, 'Expected a first page to go back to, but the scenario never switched pages.', 'Switch to the second page first.');
  const second = this.__secondPage;
  this.page = this.__firstPage;
  this.__secondPage = null;
  this.__firstPage = null;
  if (second && second !== this.page) await second.close().catch(() => {});
  await this.page.bringToFront().catch(() => {});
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
  const now = await documentId(this);
  if (!known) {
    throw failure(this, 'Expected the scenario to have a page to compare with, but it opened none with "I open".', 'Open a page first: "When I open "/products"".');
  }
  if (known.doc !== now && known.page === this.page) {
    throw failure(this, `Expected the page to change without a reload, but the browser loaded a new document (${this.page.url()}).`, 'A live page changes in place: the server sends what changed over the socket.');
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
When(/^(I |we )*note the page as it is now$/, async function (pronounCase) {
  await pageReady(this);
  this.__documentAtStart = { doc: await documentId(this), page: this.page };
});
