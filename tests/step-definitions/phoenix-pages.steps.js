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
  budget,
  failure,
  listed,
  documents,
  documentScript,
  documentId,
  navigations,
  appInfo,
  pageReady,
  afterAction,
  clickControl,
  open,
  linkByName,
  visibleNames,
  pageMessages,
  eventually,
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
When(/^(I |we )*open "([^"]*)"$/, { timeout: 60000 }, async function (pronounCase, url) {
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
When(/^(I |we )*wait for the page to be ready$/, { timeout: 60000 }, async function (pronounCase) {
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
    throw failure(this, `Expected a live page, but ${this.page.url()} has no live view: it was rendered for this request only.`, 'A live page carries its main view (an element with data-phx-main), which joins the server over a socket. A controller\'s page has none.');
  }
  if (what !== 'be a live page' && info.live) {
    throw failure(this, `Expected a page rendered on each request, but ${this.page.url()} is a live page (its view ${info.connected ? 'joined' : 'has not joined'} the server).`, 'The route of this page is a live route.');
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
Then(/^the page should( not)* be connected to the server( again)*$/, { timeout: 60000 }, async function (not, again) {
  const info = await eventually(this, () => appInfo(this), (i) => (not ? !i.connected : i.connected), budget(this) * 2);
  if (!info.live) {
    throw failure(this, `Expected a live page, but ${this.page.url()} has no live view.`, 'Only a live page keeps a connection to the server.');
  }
  if (!not && !info.connected) {
    throw failure(this, `Expected the page to be connected to the server, but its view ${info.lostConnection ? 'lost its connection' : 'has not joined the server'} (${this.page.url()}).`, 'The socket of the page connects to /live at the address of the app. A refused connection is often the check of the origin: the address the app is told it has (PHX_HOST) must be the one the browser uses.');
  }
  if (not && info.connected) {
    throw failure(this, `Expected the page to have lost its connection to the server, but its view is still joined (${this.page.url()}).`, 'Cut the connection first: "When the page loses its connection to the server".');
  }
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
When(/^the page (loses its connection to|connects to) the server( again)*$/, { timeout: 60000 }, async function (what, again) {
  await pageReady(this, { connected: what !== 'connects to' });
  const done = await this.page.evaluate((cut) => {
    const socket = window.liveSocket;
    if (!socket || typeof socket.disconnect !== 'function') return false;
    if (cut) socket.disconnect(); else socket.connect();
    return true;
  }, what === 'loses its connection to').catch(() => false);
  if (!done) {
    throw failure(this, `Expected the client of a live page (window.liveSocket), but ${this.page.url()} has none.`, 'The app\'s script makes the client of its live pages and keeps it in window.liveSocket (assets/js/app.js).');
  }
  if (what === 'connects to') await pageReady(this);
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
    throw failure(this, `Expected a production build, but ${this.page.url()} is served by the development server (${info.debugPage ? 'its debug page' : 'its code reloader or the debug annotations of its templates are on the page'}).`, 'Start the app with MIX_ENV=prod, its assets built and digested (mix assets.deploy).');
  }
  if (how !== 'as a production build' && !info.development) {
    throw failure(this, `Expected the development server, but ${this.page.url()} has neither its code reloader nor the debug annotations of its templates: it is a production build.`, 'Start the app with MIX_ENV=dev (mix phx.server).');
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
Then(/^the development tools should( not)* be served$/, { timeout: 60000 }, async function (not) {
  const request = this.page.context().request;
  const found = [];
  for (const path of ['/dev/dashboard', '/dev/mailbox']) {
    const response = await request.get(siteUrl(this, path), { failOnStatusCode: false, ignoreHTTPSErrors: true, maxRedirects: 5 });
    if (response.status() < 400) found.push(`${path} (${response.status()})`);
  }
  if (not && found.length) {
    throw failure(this, `Expected no tools of the development server, but these answer: ${found.join(', ')}.`, 'The dashboard and the mailbox of the development server are routed only when dev_routes is on (config/dev.exs); a production build must not serve them.');
  }
  if (!not && !found.length) {
    throw failure(this, 'Expected the tools of the development server (/dev/dashboard, /dev/mailbox), but none answers.', 'They are routed only by the development server (MIX_ENV=dev, dev_routes: true).');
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
When(/^(I |we )*follow the link "([^"]+)" (without|with) a full page reload$/, { timeout: 60000 }, async function (pronounCase, name, how) {
  await pageReady(this);
  const link = await linkByName(this, name);
  if (!(await link.count())) {
    throw failure(this, `Expected a link "${name}", but ${this.page.url()} has none. Visible links: ${listed(await visibleNames(this, 'link'))}.`, 'A link is found by the words a person reads.');
  }
  const before = await documentId(this);
  const seen = (await navigations(this)).length;
  await afterAction(this, () => clickControl(this, link));
  const after = await documentId(this);
  if (how === 'without' && before !== after) {
    throw failure(this, `Expected the link "${name}" to be followed on the live page, but the browser loaded a new document (${this.page.url()}).`, 'A link is followed without a reload when it navigates or patches (the navigate or patch attribute of the link component) to a live page of the same live session; a plain href loads a new document.');
  }
  if (how === 'with' && before === after) {
    const kinds = (await navigations(this)).slice(seen);
    throw failure(this, `Expected the link "${name}" to load a new document, but the live page followed it itself (${kinds.join(', ') || 'a navigation'}) (${this.page.url()}).`, 'A link loads a new document when it is a plain href, or when it leads out of the live session of the page.');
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
  const found = await this.page.evaluate(() => {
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
  });
  if (!found.items.length) {
    throw failure(this, `Expected a form or a link that changes data on ${this.page.url()}, but it has none.`, 'Open a page with a form first (the login page, the registration page, a page with the logout link).');
  }
  const missing = found.items.filter((item) => (item.socket ? !found.meta : !item.token));
  if (missing.length) {
    throw failure(this, `Expected every form that changes data to carry a security token, but ${missing.length} of ${found.items.length} do not: ${listed(missing.map((m) => m.what))} (${this.page.url()}).`, 'The form component writes a hidden _csrf_token field into a form with an action; a link with method="delete" carries data-csrf; a live page needs the csrf-token meta tag of the root layout for its socket.');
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
Then(/^the page should (say|not say|no longer say) that it lost its connection$/, { timeout: 60000 }, async function (what) {
  const read = () => this.page.evaluate(() => {
    const main = document.querySelector('[data-phx-main]');
    const lost = !!(main && (main.classList.contains('phx-client-error') || main.classList.contains('phx-server-error') || main.classList.contains('phx-error')));
    const shown = [...document.querySelectorAll('#client-error, #server-error, .phx-client-error [role="alert"], [phx-disconnected]')]
      .filter((n) => !n.hidden && !n.closest('[hidden]') && window.getComputedStyle(n).display !== 'none' && window.getComputedStyle(n).visibility !== 'hidden' && (n.offsetWidth || n.offsetHeight))
      .map((n) => (n.textContent || '').replace(/\s+/g, ' ').trim()).filter(Boolean);
    return { lost, shown };
  }).catch(() => ({ lost: false, shown: [] }));
  const want = what === 'say';
  const state = await eventually(this, read, (s) => (want ? s.shown.length > 0 : s.shown.length === 0), budget(this) * 2);
  if (want && !state.shown.length) {
    throw failure(this, `Expected the page to say that it lost its connection, but it shows no such message (${state.lost ? 'its view lost the connection' : 'its view is still connected'}). Messages: ${listed(await pageMessages(this))}.`, 'The root layout of the app shows a message when the live view loses its connection (the phx-disconnected binding of its flash group).');
  }
  if (!want && state.shown.length) {
    throw failure(this, `Expected the page not to say that it lost its connection, but it shows ${listed(state.shown)}.`, 'The message goes away when the view joins the server again (the phx-connected binding).');
  }
});
