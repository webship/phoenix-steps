'use strict';

// The page as a whole: opened and ready (loaded, its live view joined, no
// event and no navigation waiting for the server), a live page or a page
// rendered on each request, its connection to the server (lost and found
// again), served as a production build or by the development server, a link
// followed with or without a full page load, and the security token of its
// forms and links.

const { Then, When } = require('@cucumber/cucumber');
const { onNewPage } = require('webship-js/tests/step-definitions/webship');
const {
  waitBudget,
  eventually,
  failure,
  listed,
  documents,
  documentScript,
  documentId,
  navigations,
  appInfo,
  readPage,
  pageReady,
  afterAction,
  clickControl,
  open,
  linkByName,
  shownControl,
  pageMessages,
  siteUrl,
} = require('./phoenix-helpers');

onNewPage(async (world, page) => {
  await page.addInitScript(documentScript);
  // The main documents of a page are kept from the moment it opens.
  documents(page);
});

/**
 * Open an address of the app (a path, or a full address) and wait until the
 * page is ready: loaded, its live view joined the server, and no event and no
 * navigation waiting for the server.
 *
 * Example #1: When I open "/users/log-in"
 * Example #2: Given I open "/"
 * Example #3: When we open "/users/register"
 * Example #4: And I open "/products"
 * Example #5: Given we open "/nowhere"
 */
When(/^(?:I |we )*open "([^"]*)"$/, async function (url) {
  await open(this, url);
});

/**
 * Wait until the page is ready: loaded, its live view joined the server (a
 * live page), and no event and no navigation waiting for the server. Fails
 * with what the page was still doing.
 *
 * Example #1: When I wait for the page to be ready
 * Example #2: And I wait for the page to be ready
 * Example #3: When we wait for the page to be ready
 * Example #4: Then I wait for the page to be ready
 * Example #5: Given we wait for the page to be ready
 */
When(/^(?:I |we )*wait for the page to be ready$/, async function () {
  await pageReady(this, { strict: true });
});

/**
 * Whether the page is a live page (rendered on the server, then joined to the
 * server over a socket, its events sent over it), or a page rendered on each
 * request.
 *
 * Example #1: Then the page should be a live page
 * Example #2: Then the page should not be a live page
 * Example #3: And the page should be a live page
 * Example #4: But the page should not be a live page
 * Example #5: Then the page should be rendered on each request
 */
Then(/^the page should (be a live page|not be a live page|be rendered on each request)$/, async function (what) {
  await pageReady(this);
  const info = await appInfo(this);
  if (what === 'be a live page' && !info.live) {
    throw failure(this, 'Expected a live page, but the page has no live view: it was rendered for this request only.', {
      hint: 'a live page carries its main view (an element with data-phx-main), which joins the server over a socket. A controller\'s page has none.',
    });
  }
  if (what !== 'be a live page' && info.live) {
    throw failure(this, `Expected a page rendered on each request, but it is a live page (its view ${info.connected ? 'joined' : 'has not joined'} the server).`, {
      hint: 'the route of this page is a live route: Then the page should be a live page',
    });
  }
});

/**
 * The live page is connected to the server (its view joined over the socket)
 * or not (the connection was lost, and the page says so). A page that is not
 * live has no connection to check.
 *
 * Example #1: Then the page should be connected to the server
 * Example #2: Then the page should not be connected to the server
 * Example #3: And the page should be connected to the server
 * Example #4: But the page should not be connected to the server
 * Example #5: Then the page should be connected to the server again
 */
Then(/^the page should( not)* be connected to the server(?: again)*$/, async function (not) {
  await pageReady(this, { connected: false });
  if (!(await appInfo(this)).live) {
    throw failure(this, 'Expected a live page, but the page has no live view.', { hint: 'only a live page keeps a connection to the server.' });
  }
  const wanted = !not;
  await eventually(this, () => appInfo(this), (info) => info.connected === wanted, {
    timeout: waitBudget(this, 'page'),
    message: wanted
      ? 'Expected the page to be connected to the server, but its view is not joined.'
      : 'Expected the page to have lost its connection to the server, but its view is still joined.',
    found: (info) => (info.connected ? 'the view joined the server (phx-connected)' : info.lostConnection ? 'the view lost its connection (phx-client-error or phx-server-error)' : 'the view has not joined the server yet'),
    hint: wanted
      ? 'the socket of the page connects to /live at the address of the app. A refused connection is often the check of the origin: the address the app is told it has (PHX_HOST) must be the one the browser uses.'
      : 'cut the connection first: When the page loses its connection to the server',
  });
});

/**
 * Cut the connection of the live page to the server, as a network that drops
 * would, or connect it again; the page's own client does both.
 *
 * Example #1: When the page loses its connection to the server
 * Example #2: When the page connects to the server again
 * Example #3: And the page loses its connection to the server
 * Example #4: And the page connects to the server again
 * Example #5: Given the page loses its connection to the server
 */
When(/^the page (loses its connection to|connects to) the server(?: again)*$/, async function (what) {
  const cut = what === 'loses its connection to';
  await pageReady(this, { connected: cut });
  const done = await readPage(this, (disconnect) => {
    const socket = window.liveSocket;
    if (!socket || typeof socket.disconnect !== 'function') return false;
    if (disconnect) socket.disconnect(); else socket.connect();
    return true;
  }, cut, false);
  if (!done) {
    throw failure(this, 'Expected the client of a live page (window.liveSocket), but the page has none.', {
      hint: 'the app\'s script makes the client of its live pages and keeps it in window.liveSocket (assets/js/app.js).',
    });
  }
  if (!cut) await pageReady(this);
});

/**
 * How the app is served: as a production build (no code reloader, no debug
 * annotations, no debug page), or by the development server (its code
 * reloader or its debug annotations are on the page, or the page is its
 * debug page).
 *
 * Example #1: Then the app should be served as a production build
 * Example #2: Then the app should be served by the development server
 * Example #3: And the app should be served as a production build
 * Example #4: But the app should be served as a production build
 * Example #5: And the app should be served by the development server
 */
Then(/^the app should be served (as a production build|by the development server)$/, async function (how) {
  await pageReady(this);
  const info = await appInfo(this);
  if (how === 'as a production build' && info.development) {
    throw failure(this, 'Expected a production build, but the development server serves the page.', {
      found: info.debugPage ? 'its debug page' : 'its code reloader or the debug annotations of its templates',
      hint: 'start the app with MIX_ENV=prod, its assets built and digested (mix assets.deploy).',
    });
  }
  if (how !== 'as a production build' && !info.development) {
    throw failure(this, 'Expected the development server, but the page has neither its code reloader nor the debug annotations of its templates: it is a production build.', {
      hint: 'start the app with MIX_ENV=dev (mix phx.server).',
    });
  }
});

/**
 * The tools of the development server (its dashboard and its mailbox) answer,
 * or do not: in production they are not routed.
 *
 * Example #1: Then the development tools should not be served
 * Example #2: Then the development tools should be served
 * Example #3: And the development tools should not be served
 * Example #4: But the development tools should not be served
 * Example #5: And the development tools should be served
 */
Then(/^the development tools should( not)* be served$/, async function (not) {
  const request = this.page.context().request;
  const found = [];
  for (const path of ['/dev/dashboard', '/dev/mailbox']) {
    const response = await request.get(siteUrl(this, path), { failOnStatusCode: false, ignoreHTTPSErrors: true, maxRedirects: 5 });
    if (response.status() < 400) found.push(`${path} (${response.status()})`);
  }
  if (not && found.length) {
    throw failure(this, 'Expected no tools of the development server, but some answer.', {
      found: found.join(', '),
      hint: 'the dashboard and the mailbox of the development server are routed only when dev_routes is on (config/dev.exs); a production build must not serve them.',
    });
  }
  if (!not && !found.length) {
    throw failure(this, 'Expected the tools of the development server (/dev/dashboard, /dev/mailbox), but none answers.', {
      hint: 'they are routed only by the development server (MIX_ENV=dev, dev_routes: true).',
    });
  }
});

/**
 * Follow a link and wait for the next page, then check how it came: a live
 * navigation (the document stays, the live view is swapped or patched) or a
 * new document.
 *
 * Example #1: When I follow the link "New Product" without a full page reload
 * Example #2: When I follow the link "Settings" with a full page reload
 * Example #3: And we follow the link "Back to products" without a full page reload
 * Example #4: When I follow the link "Register" with a full page reload
 * Example #5: And I follow the link "Log in" with a full page reload
 */
When(/^(?:I |we )*follow the link "([^"]+)" (without|with) a full page reload$/, async function (name, how) {
  await pageReady(this);
  const link = await shownControl(this, linkByName(this, name), { kind: 'link', name });
  const before = await documentId(this);
  const seen = (await navigations(this)).length;
  await afterAction(this, () => clickControl(this, link, name));
  const after = await documentId(this);
  if (how === 'without' && before !== after) {
    throw failure(this, `Expected the link "${name}" to be followed on the live page, but the browser loaded a new document.`, {
      hint: 'a link is followed without a reload when it navigates or patches (the navigate or patch attribute of the link component) to a live page of the same live session; a plain href loads a new document.',
    });
  }
  if (how === 'with' && before === after) {
    const kinds = (await navigations(this)).slice(seen);
    throw failure(this, `Expected the link "${name}" to load a new document, but the live page followed it itself.`, {
      found: `a live navigation (${kinds.join(', ') || 'patch'})`,
      hint: `a link loads a new document when it is a plain href, or when it leads out of the live session of the page: When I follow the link "${name}" without a full page reload`,
    });
  }
});

/**
 * Every form of the page that changes data carries the security token the
 * server checks: a form sent by the browser (with an action) carries a
 * hidden `_csrf_token` field, a link that sends a DELETE or a POST carries
 * `data-csrf`, and a form sent over the socket of a live page relies on the
 * token the page's socket joined with (the `csrf-token` meta tag).
 *
 * Example #1: Then every form of the page should carry a security token
 * Example #2: And every form of the page should carry a security token
 * Example #3: Then each form of the page should carry a security token
 * Example #4: But every form of the page should carry a security token
 * Example #5: And each form of the page should carry a security token
 */
Then(/^(?:every|each) form of the page should carry a security token$/, async function () {
  await pageReady(this);
  const found = await readPage(this, () => {
    const meta = document.querySelector('meta[name="csrf-token"]');
    const forms = [...document.querySelectorAll('form')].map((f) => {
      const method = (f.getAttribute('method') || 'get').toLowerCase();
      const action = f.getAttribute('action');
      const socket = !action && (f.hasAttribute('phx-submit') || f.hasAttribute('phx-change'));
      return { what: `the form ${action || f.id || '(no action)'}`, changes: method !== 'get' || socket, socket, token: !!f.querySelector('input[type="hidden"][name="_csrf_token"]') };
    }).filter((f) => f.changes);
    const links = [...document.querySelectorAll('a[data-method]')]
      .filter((a) => (a.getAttribute('data-method') || 'get').toLowerCase() !== 'get')
      .map((a) => ({ what: `the link ${a.getAttribute('href') || a.getAttribute('data-to') || ''}`, socket: false, token: !!a.getAttribute('data-csrf') }));
    return { meta: !!(meta && meta.getAttribute('content')), items: [...forms, ...links] };
  }, undefined, { meta: false, items: [] });
  if (!found.items.length) {
    throw failure(this, 'Expected a form or a link that changes data, but the page has none.', {
      hint: 'open a page with a form first: When I open "/users/log-in"',
    });
  }
  const missing = found.items.filter((item) => (item.socket ? !found.meta : !item.token));
  if (missing.length) {
    throw failure(this, `Expected every form that changes data to carry a security token, but ${missing.length} of ${found.items.length} do not.`, {
      found: listed(missing.map((m) => m.what)),
      hint: 'the form component writes a hidden _csrf_token field into a form with an action; a link with method="delete" carries data-csrf; a live page needs the csrf-token meta tag of the root layout for its socket.',
    });
  }
});

/**
 * The message the page shows when its live view lost its connection to the
 * server, shown or gone again.
 *
 * Example #1: Then the page should say that it lost its connection
 * Example #2: Then the page should not say that it lost its connection
 * Example #3: And the page should say that it lost its connection
 * Example #4: But the page should not say that it lost its connection
 * Example #5: Then the page should no longer say that it lost its connection
 */
Then(/^the page should (say|not say|no longer say) that it lost its connection$/, async function (what) {
  const read = () => readPage(this, () => [...document.querySelectorAll('#client-error, #server-error, .phx-client-error [role="alert"], [phx-disconnected]')]
    .filter((n) => !n.hidden && !n.closest('[hidden]') && window.getComputedStyle(n).display !== 'none' && window.getComputedStyle(n).visibility !== 'hidden' && (n.offsetWidth || n.offsetHeight))
    .map((n) => (n.textContent || '').replace(/\s+/g, ' ').trim()).filter(Boolean), undefined, []);
  const want = what === 'say';
  const messages = await pageMessages(this);
  await eventually(this, read, (shown) => (want ? shown.length > 0 : shown.length === 0), {
    timeout: waitBudget(this, 'page'),
    message: want ? 'Expected the page to say that it lost its connection, but it shows no such message.' : 'Expected the page not to say that it lost its connection, but it does.',
    found: (shown) => (shown && shown.length ? listed(shown) : `the messages ${listed(messages)}`),
    hint: want
      ? 'the root layout of the app shows a message when the live view loses its connection (the phx-disconnected binding of its flash group): When the page loses its connection to the server'
      : 'the message goes away when the view joins the server again (the phx-connected binding): When the page connects to the server again',
  });
});
