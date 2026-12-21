'use strict';

// The error pages: a 404, an error page with its status, the details of an
// error (the development server's debug page, never in production).

const { Then } = require('@cucumber/cucumber');
const {
  failure,
  pageReady,
  appInfo,
  readPage,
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
function errorDetails(world) {
  return readPage(world, () => {
    const found = [];
    if (document.querySelector('.exception-info, .top-details, #plug-debugger')) found.push('the debug page of the development server');
    const text = document.body ? document.body.innerText : '';
    const frames = text.match(/^\s*(?:\(\w+[\w.]*\)\s+)?(?:lib|deps)\/[\w./-]+\.exs?:\d+/gm);
    if (frames && frames.length) found.push(`a stack trace (${frames.length} line(s))`);
    const struct = text.match(/\b(?:[A-Z]\w+\.)+[A-Z]\w*(?:Error|Exception)\b|\b(?:RuntimeError|ArgumentError|KeyError|MatchError|FunctionClauseError|UndefinedFunctionError)\b/);
    if (struct) found.push(`the name of an exception (${struct[0]})`);
    if (/Stack ?trace/i.test(text)) found.push('the words "Stack trace"');
    return found;
  }, undefined, []);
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
Then(/^(?:I |we )*should be on a "?404"? page$/, async function () {
  const status = await documentStatus(this);
  if (status !== 404) {
    throw failure(this, 'Expected a 404 page, but the page has another status.', {
      found: `the status ${status || '(unknown)'}`,
      hint: 'a 404 comes from an address no route matches, or from a record the app did not find (Ecto.NoResultsError, from a get! of the context).',
    });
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
Then(/^(?:I |we )*should be on an error page with the status(?: code)* (\d{3})$/, async function (expected) {
  const status = await documentStatus(this);
  if (status < 400) {
    throw failure(this, `Expected an error page with the status ${expected}, but the page is not an error page.`, {
      found: `the status ${status || '(unknown)'}`,
      hint: 'open the address that fails, then check its page: When I open "/nowhere"',
    });
  }
  if (status !== Number(expected)) {
    throw failure(this, `Expected an error page with the status ${expected}, but the page has another status.`, {
      found: `the status ${status}`,
      hint: 'the status is the one the server answered the page\'s address with.',
    });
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
  const development = (await appInfo(this)).development;
  await eventually(this, () => errorDetails(this), (found) => (not ? found.length === 0 : found.length > 0), {
    message: not
      ? 'Expected no details of the error, but the page shows them.'
      : 'Expected the details of the error (the debug page, a stack trace), but the page shows none.',
    found: (found) => (found && found.length ? `${found.join(', ')}${development ? ' (the development server serves it)' : ''}` : 'the app\'s own error page'),
    hint: not
      ? 'a production build (MIX_ENV=prod, debug_errors off) shows the app\'s own error pages (ErrorHTML); the debug page is for the development server only.'
      : 'only the development server (MIX_ENV=dev, debug_errors: true) shows the details of an error: Then the app should be served by the development server',
  });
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
  const read = () => readPage(this, () => {
    const info = document.querySelector('.exception-info');
    return info ? info.textContent.replace(/\s+/g, ' ').trim() : null;
  }, undefined, null);
  await eventually(this, read, (text) => !!text && text.includes(clean(expected)), {
    message: `Expected the debug page to name the error "${expected}".`,
    found: (text) => (text === null || text === undefined ? 'no debug page: the page is the app\'s own error page' : `the error "${text}"`),
    hint: 'only the development server (MIX_ENV=dev, debug_errors: true) shows its debug page, with the name and the message of the exception the page raised.',
  });
});
