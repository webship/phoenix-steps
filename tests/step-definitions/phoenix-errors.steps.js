'use strict';

// The error pages: a 404, an error page with its status, the details of an
// error (the development server's debug page, never in production).

const { Then } = require('@cucumber/cucumber');
const {
  failure,
  pageReady,
  appInfo,
  lastDocument,
  eventually,
  clean,
} = require('./phoenix-helpers');

/** The status of the page the browser shows (its last document), or 0. */
async function documentStatus(world) {
  await pageReady(world);
  const doc = lastDocument(world.page);
  return doc ? doc.status : 0;
}

/** Does the page show the details of an error: the debug page, a stack trace, an exception's name. */
async function errorDetails(world) {
  return world.page.evaluate(() => {
    const found = [];
    if (document.querySelector('.exception-info, .top-details, #plug-debugger')) found.push('the debug page of the development server');
    const text = document.body ? document.body.innerText : '';
    const frames = text.match(/^\s*(?:\(\w+[\w.]*\)\s+)?(?:lib|deps)\/[\w./-]+\.exs?:\d+/gm);
    if (frames && frames.length) found.push(`a stack trace (${frames.length} line(s))`);
    const struct = text.match(/\b(?:[A-Z]\w+\.)+[A-Z]\w*(?:Error|Exception)\b|\b(?:RuntimeError|ArgumentError|KeyError|MatchError|FunctionClauseError|UndefinedFunctionError)\b/);
    if (struct) found.push(`the name of an exception (${struct[0]})`);
    if (/Stack ?trace/i.test(text)) found.push('the words "Stack trace"');
    return found;
  }).catch(() => []);
}

/**
 * The page is a 404 page: the server answered the address with the status 404
 * (no route for it).
 *
 * Example #1: Then I should be on a 404 page
 * Example #2: And I should be on a 404 page
 * Example #3: Then we should be on a 404 page
 * Example #4: But I should be on a 404 page
 * Example #5: Then I should be on a "404" page
 */
Then(/^(I |we )*should be on a "?404"? page$/, async function (pronounCase) {
  const status = await documentStatus(this);
  if (status !== 404) {
    throw failure(this, `Expected a 404 page, but ${this.page.url()} has the status ${status || '(unknown)'}.`, 'A 404 comes from an address no route matches, or from a record the app did not find (Ecto.NoResultsError, from a get! of the context).');
  }
});

/**
 * The page is an error page with a status: the status the server answered
 * the page's address with.
 *
 * Example #1: Then I should be on an error page with the status 500
 * Example #2: And I should be on an error page with the status 404
 * Example #3: Then we should be on an error page with the status 500
 * Example #4: But I should be on an error page with the status 403
 * Example #5: Then I should be on an error page with the status code 500
 */
Then(/^(I |we )*should be on an error page with the status( code)* (\d{3})$/, async function (pronounCase, code, expected) {
  const status = await documentStatus(this);
  if (status < 400) {
    throw failure(this, `Expected an error page with the status ${expected}, but ${this.page.url()} is not an error page (status ${status || '(unknown)'}).`, 'Open the address that fails, then check its page.');
  }
  if (status !== Number(expected)) {
    throw failure(this, `Expected an error page with the status ${expected}, but ${this.page.url()} has the status ${status}.`, 'The status is the one the server answered the page\'s address with.');
  }
});

/**
 * The error page shows the details of the error (the development server's
 * debug page, with the exception and its stack trace), or does not: a
 * production build shows the app's own error page and never the details.
 *
 * Example #1: Then the page should not show the details of the error
 * Example #2: Then the page should show the details of the error
 * Example #3: And the page should not show the details of the error
 * Example #4: But the page should not show the details of the error
 * Example #5: And the page should show the details of the error
 */
Then(/^the page should( not)* show the details of the error$/, async function (not) {
  await pageReady(this);
  const found = await eventually(this, () => errorDetails(this), (f) => (not ? f.length === 0 : f.length > 0), not ? 300 : undefined);
  if (not && found.length) {
    const info = await appInfo(this);
    throw failure(this, `Expected no details of the error, but ${this.page.url()} shows ${found.join(', ')}${info.development ? ' (the development server serves it)' : ''}.`, 'A production build (MIX_ENV=prod, debug_errors off) shows the app\'s own error pages (ErrorHTML); the debug page is for the development server only.');
  }
  if (!not && !found.length) {
    throw failure(this, `Expected the details of the error (the debug page, a stack trace), but ${this.page.url()} shows none.`, 'Only the development server (MIX_ENV=dev, debug_errors: true) shows the details of an error.');
  }
});

/**
 * The debug page of the development server names the error: its exception
 * and its message.
 *
 * Example #1: Then the debug page should name the error "The test app failed on purpose"
 * Example #2: And the debug page should name the error "failed on purpose"
 * Example #3: Then the debug page should name the error "RuntimeError"
 * Example #4: And the debug page should name the error "ArgumentError"
 * Example #5: Then the debug page should name the error "The test app failed"
 */
Then(/^the debug page should name the error "([^"]+)"$/, async function (expected) {
  await pageReady(this);
  const read = () => this.page.evaluate(() => {
    const info = document.querySelector('.exception-info');
    return info ? info.textContent.replace(/\s+/g, ' ').trim() : null;
  }).catch(() => null);
  const text = await eventually(this, read, (t) => !!t && t.includes(clean(expected)));
  if (text === null) {
    throw failure(this, `Expected the debug page of the development server, but ${this.page.url()} is not one.`, 'Only the development server (MIX_ENV=dev, debug_errors: true) shows its debug page for an error.');
  }
  if (!text.includes(clean(expected))) {
    throw failure(this, `Expected the debug page to name the error "${expected}", but it names "${text}".`, 'The debug page shows the name and the message of the exception the page raised.');
  }
});
