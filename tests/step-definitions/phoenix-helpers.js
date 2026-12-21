'use strict';

// Helpers of the step definitions of this pack: apps built with Phoenix, with
// live pages (the page is rendered on the server, then joins the server over
// a socket, and every event of the page goes over it) and pages rendered on
// each request.
//
// Not a step file: it registers no step definitions and no hooks.
//
// Every wait reads the app's own signals, never the clock, through
// webship-js's helpers (pollPage, eventually, waitFor), and every wait length
// comes from the configuration (webship-js's waitBudget:
// worldParameters.timeouts.lookup, .step and .page, or WEBSHIP_WAIT_LOOKUP,
// _STEP and _PAGE):
//
// - A live page carries its main view (`[data-phx-main]`). It is ready when
//   the view has joined the server (the class `phx-connected`), no element
//   waits for the answer to an event it sent (the classes `phx-click-loading`,
//   `phx-submit-loading`, `phx-change-loading` and the others), and no
//   navigation is in flight: the page announces each one on the window
//   (`phx:page-loading-start`, then `phx:page-loading-stop`), which the
//   script every document carries counts.
// - A page rendered on each request is ready when it has loaded.
//
// Every failure goes through webship-js's failure(): what was looked for,
// what was found, the page, and a hint.

const {
  waitBudget,
  eventually,
  pollPage,
  clickLocator,
  fillLocator,
  typeLocator,
  ifShown,
  oneVisible,
  readRows,
  resolveUser: registryUser,
  gotoUrl,
  resolveUrl,
  failure: pageFailure,
  isTimeout,
} = require('webship-js/tests/step-definitions/webship');

/** White space collapsed and trimmed. */
function clean(text) {
  return String(text === null || text === undefined ? '' : text).replace(/\s+/g, ' ').trim();
}

/** Letter case and white space ignored. */
function same(a, b) {
  return clean(a).toLowerCase() === clean(b).toLowerCase();
}

/** A list for an error message: `"a", "b", "c"` or `(none)`. */
function listed(values) {
  const items = [...new Set((values || []).map(clean).filter(Boolean))];
  return items.length ? items.map((item) => `"${item}"`).join(', ') : '(none)';
}

/** A literal string for a RegExp. */
function escapeRegExp(text) {
  return String(text).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** The app's root without a trailing slash. */
function siteRoot(world) {
  return String(world.launchUrl || (world.parameters && world.parameters.launchUrl) || '').replace(/\/+$/, '');
}

/** An address of the app: a path joined to the app's root; an absolute address as given. */
function siteUrl(world, url) {
  return resolveUrl(siteRoot(world), url || '/');
}

/** The path of an address, without the query, the fragment and a trailing slash. */
function pathOf(url) {
  try {
    return new URL(url, 'https://x.invalid').pathname.replace(/\/+$/, '') || '/';
  } catch {
    return String(url || '');
  }
}

/** The path of the page the browser shows. */
function currentPath(world) {
  return pathOf(world.page.url());
}

/**
 * A failure with what was expected, what was found, the page and a hint
 * (webship-js's failure()). When the browser shows its own error page, the
 * request was cut before the app answered: the failure says so.
 */
function failure(world, message, details) {
  const page = world && world.page;
  let url = '';
  try { url = page ? page.url() : ''; } catch { /* the page is gone */ }
  if (/^chrome-error:/.test(url)) {
    return pageFailure(page, `${message} But the browser shows its own error page: the request was cut before the app answered.`, {
      found: details && details.found,
      hint: 'nothing is wrong with the scenario: the browser cuts every request in flight when the network of the machine changes (a container starting or stopping on it). Run it again.',
    });
  }
  return pageFailure(page, message, details || {});
}

// ---------------------------------------------------------------------------
// The documents of a page
// ---------------------------------------------------------------------------

const TRACKED = new WeakMap();

/**
 * The main documents of a page, kept from the moment it opens: the address,
 * the method, the status and the headers of each, newest last.
 */
function documents(page) {
  let list = TRACKED.get(page);
  if (!list) {
    list = [];
    TRACKED.set(page, list);
    page.on('response', (response) => {
      const request = response.request();
      if (request.resourceType() !== 'document' || request.frame() !== page.mainFrame()) return;
      list.push({ url: response.url(), method: request.method(), status: response.status(), headers: response.headers() });
      if (list.length > 20) list.shift();
    });
  }
  return list;
}

/** The last main document the page loaded that was not a redirect, or null. */
function lastDocument(page) {
  const list = documents(page).filter((d) => d.status < 300 || d.status >= 400);
  return list.length ? list[list.length - 1] : null;
}

// ---------------------------------------------------------------------------
// The script every document of the run carries
// ---------------------------------------------------------------------------

/**
 * Put into every document before the app's own scripts (addInitScript): an
 * identity of the document (a full page load gives a new one, a live
 * navigation keeps it), the navigations in flight (a live page announces each
 * one on the window), the navigations seen and their kinds, and the messages
 * the page showed in its alerts and live regions (a message that went away is
 * still known after it went). It only reads the page.
 */
function documentScript() {
  if (window.__webshipPhoenix) return;
  const state = { document: Math.random().toString(36).slice(2) + Date.now().toString(36), inFlight: 0, navigations: [], messages: [] };
  Object.defineProperty(window, '__webshipPhoenix', { value: state, enumerable: false });
  window.addEventListener('phx:page-loading-start', (event) => {
    state.inFlight += 1;
    state.navigations.push(String((event.detail && event.detail.kind) || ''));
    if (state.navigations.length > 50) state.navigations.shift();
  });
  window.addEventListener('phx:page-loading-stop', () => { state.inFlight = Math.max(0, state.inFlight - 1); });
  const remember = () => {
    for (const el of document.querySelectorAll('[aria-live], [role="alert"], [role="status"]')) {
      if (el.hidden || el.closest('[hidden]')) continue;
      // innerText: the words shown, not those of a hidden part (a message kept for a lost connection).
      const text = (el.innerText || '').replace(/\s+/g, ' ').trim();
      if (text && !state.messages.includes(text)) {
        state.messages.push(text);
        if (state.messages.length > 50) state.messages.shift();
      }
    }
  };
  const start = () => {
    remember();
    new MutationObserver(remember).observe(document.documentElement, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['style', 'class', 'hidden'] });
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
}

/** Run a read in the page; '' / [] / the fallback while a new document loads. */
async function readPage(world, fn, arg, fallback) {
  try {
    return await world.page.evaluate(fn, arg);
  } catch {
    return fallback;
  }
}

/** The identity of the document the page shows (see documentScript). */
function documentId(world) {
  return readPage(world, () => (window.__webshipPhoenix ? window.__webshipPhoenix.document : ''), undefined, '');
}

/** The kinds of the live navigations the document made since it loaded ("initial", "patch", "redirect" …). */
function navigations(world) {
  return readPage(world, () => (window.__webshipPhoenix ? window.__webshipPhoenix.navigations.slice() : []), undefined, []);
}

/** The messages the page showed in its alerts and live regions since it loaded. */
function shownMessages(world) {
  return readPage(world, () => (window.__webshipPhoenix ? window.__webshipPhoenix.messages.slice() : []), undefined, []);
}

// ---------------------------------------------------------------------------
// The app's own signals
// ---------------------------------------------------------------------------

/** The classes an element carries while it waits for the answer to an event it sent. */
const LOADING = ['phx-click-loading', 'phx-submit-loading', 'phx-change-loading', 'phx-keydown-loading', 'phx-keyup-loading', 'phx-blur-loading', 'phx-focus-loading', 'phx-hook-loading'];

const NO_INFO = { live: false, connected: false, lostConnection: false, socket: false, development: false, debugPage: false, busy: 0, inFlight: 0 };

/**
 * What the page says about the app: whether it is a live page, whether its
 * view joined the server, whether it lost its connection, whether the
 * development server serves it, and the navigations in flight.
 */
function appInfo(world) {
  return readPage(world, (loading) => {
    const main = document.querySelector('[data-phx-main]');
    const socket = window.liveSocket;
    const debugPage = !!document.querySelector('.exception-info, #plug-debugger, body > .top-details');
    const development = debugPage
      || !!document.querySelector('script[src*="/phoenix/live_reload/"], iframe[src*="/phoenix/live_reload/"]')
      || !!document.querySelector('[data-phx-loc], [data-phx-id] [data-phx-loc]');
    return {
      live: !!main,
      connected: !!(main && main.classList.contains('phx-connected')),
      lostConnection: !!(main && (main.classList.contains('phx-client-error') || main.classList.contains('phx-server-error') || main.classList.contains('phx-error'))),
      socket: !!(socket && typeof socket.isConnected === 'function' && socket.isConnected()),
      development,
      debugPage,
      busy: document.querySelectorAll(loading.map((c) => `.${c}`).join(',')).length,
      inFlight: window.__webshipPhoenix ? window.__webshipPhoenix.inFlight : 0,
    };
  }, LOADING, NO_INFO);
}

/** What the page still has to do, as the page says it: '' when it is ready. */
function pendingWork(world) {
  return readPage(world, (loading) => {
    const out = [];
    if (document.readyState === 'loading') out.push('the document is still loading');
    const state = window.__webshipPhoenix;
    if (state && state.inFlight > 0) out.push(`${state.inFlight} navigation(s) still waiting for the server`);
    const main = document.querySelector('[data-phx-main]');
    if (main && !main.classList.contains('phx-connected')) {
      if (main.classList.contains('phx-client-error') || main.classList.contains('phx-server-error') || main.classList.contains('phx-error')) {
        out.push('the live page lost its connection to the server');
      } else {
        out.push('the live page has not joined the server yet');
      }
    }
    const busy = document.querySelectorAll(loading.map((c) => `.${c}`).join(',')).length;
    if (busy) out.push(`${busy} element(s) still waiting for the answer to an event`);
    return out.join('; ');
  }, LOADING, 'a new page is loading');
}

/** The probe of a ready page, run in the page by pollPage. */
function readyProbe([loading, needConnection]) {
  if (document.readyState === 'loading') return false;
  const state = window.__webshipPhoenix;
  if (state && state.inFlight > 0) return false;
  const main = document.querySelector('[data-phx-main]');
  if (needConnection && main && !main.classList.contains('phx-connected')) return false;
  return !document.querySelector(loading.map((c) => `.${c}`).join(','));
}

/**
 * Wait until the page is ready: loaded, its live view joined, no event and no
 * navigation waiting for the server (pollPage, the page length of the
 * configuration). Returns '' when it is, else what it was still doing when
 * the length ran out; `strict` makes that a failure. `connected: false`
 * accepts a live page that lost its connection (a scenario about the lost
 * connection).
 */
async function pageReady(world, { strict = false, connected = true } = {}) {
  documents(world.page);
  const timeout = waitBudget(world, 'page');
  if (await pollPage(world.page, readyProbe, [LOADING, connected], timeout)) return '';
  const busy = (await pendingWork(world)).split('; ')
    .filter((part) => connected || !/lost its connection|has not joined/.test(part))
    .join('; ') || 'the page did not answer';
  if (strict) {
    throw failure(world, `The page did not get ready within ${Math.round(timeout / 1000)} seconds.`, {
      found: busy,
      hint: 'a live page is ready when its view joined the server (class phx-connected) and no event waits for an answer. A socket that cannot connect (check_origin and the address of the app, PHX_HOST) or an event the server never answers is a fault of the app: check its server log and the browser console.',
    });
  }
  return busy;
}

/** Wait until the document of the page is no longer `doc` (a full page load): true when it changed. */
async function newDocument(world, doc) {
  return pollPage(world.page, (d) => !!window.__webshipPhoenix && window.__webshipPhoenix.document !== d, doc, waitBudget(world, 'page'));
}

/**
 * Run an action that may make the app work (a click, a key, a form), and wait
 * for that work to finish: a full page load, a live navigation, or the answer
 * to an event the page sent over its socket.
 */
async function afterAction(world, fn) {
  const result = await fn();
  await pageReady(world);
  return result;
}

/** Do two boxes of the screen overlap? */
function overlap(a, b) {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
}

/**
 * Close the flash messages that lie over a control, as a person closes them
 * to reach it: a toast in a corner of the page can cover the navigation.
 */
async function closeCoveringMessages(world, target) {
  const box = await target.boundingBox();
  if (!box) return;
  const messages = world.page.locator('[role="alert"]').filter({ visible: true });
  for (let i = (await messages.count()) - 1; i >= 0; i -= 1) {
    const message = messages.nth(i);
    const area = await message.boundingBox();
    if (!area || !overlap(box, area)) continue;
    const close = message.getByRole('button', { name: /close|dismiss/i });
    const control = (await close.count()) ? close.first() : message;
    await clickLocator(world.page, control, 'the message over the control', { world });
    await message.waitFor({ state: 'hidden', timeout: waitBudget(world, 'lookup') });
  }
}

/**
 * Click a control the way a person does (webship-js's clickLocator: one
 * visible match, Playwright's actionability, a failure that says why), after
 * closing the flash messages that lie over it. The steps wait for the control
 * itself first (ifShown, the lookup length); the click gets the page length,
 * because a click that makes the browser send a form waits until the next
 * page starts to load, and an app that sends mail before it answers the form
 * takes longer than the lookup length.
 */
async function clickControl(world, locator, name) {
  const target = await oneVisible(locator);
  if (await target.count()) await closeCoveringMessages(world, target.first());
  // webship/webship-js#797: clickLocator's default (lookup) length also bounds the navigation the click starts.
  await clickLocator(world.page, target, name, { world, timeout: waitBudget(world, 'page') });
}

/** Open an address of the app and wait for the page to be ready. */
async function open(world, url) {
  documents(world.page);
  await gotoUrl(world.page, siteUrl(world, url));
  await pageReady(world);
}

/** Leave the app (a blank page), so no live page of it reconnects while the cookies change. */
async function leaveApp(world) {
  await gotoUrl(world.page, 'about:blank');
}

// ---------------------------------------------------------------------------
// Elements, found the way a person does
// ---------------------------------------------------------------------------

/** A link by its whole name, as a person reads it. */
function linkByName(world, name, scope) {
  return (scope || world.page).getByRole('link', { name, exact: true });
}

/** A button by its whole name (a button, or an input of type submit or button). */
function buttonByName(world, name, scope) {
  return (scope || world.page).getByRole('button', { name, exact: true });
}

/** A button or a link by its whole name. */
function controlByName(world, name, scope) {
  return buttonByName(world, name, scope).or(linkByName(world, name, scope));
}

/** The names of the visible links or buttons of the page (or of a part of it), for a failure message. */
async function visibleNames(world, role, scope) {
  const root = scope || world.page.locator('body');
  try {
    return await root.evaluate((node, kind) => {
      const selector = kind === 'link' ? 'a[href]' : kind === 'button' ? 'button, input[type="submit"], input[type="button"]' : 'a[href], button, input[type="submit"], input[type="button"]';
      return [...node.querySelectorAll(selector)]
        .filter((el) => el.offsetWidth || el.offsetHeight)
        .map((el) => (el.getAttribute('aria-label') || el.textContent || el.value || '').replace(/\s+/g, ' ').trim())
        .filter(Boolean)
        .slice(0, 20);
    }, role);
  } catch {
    return [];
  }
}

/**
 * A visible control the step names, waited for (the lookup length), or a
 * failure that lists the controls there are.
 */
async function shownControl(world, locator, { kind, name, where, hint, scope }) {
  if (await ifShown(locator, world)) return locator;
  const role = kind === 'link or button' ? 'any' : kind;
  throw failure(world, `Expected a ${kind} "${name}"${where ? ` ${where}` : ''}, but there is none.`, {
    found: `the ${kind === 'link' ? 'links' : kind === 'button' ? 'buttons' : 'links and buttons'} ${listed(await visibleNames(world, role, scope))}`,
    hint: hint || `a ${kind} is found by the whole words a person reads on it (its text, label or accessible name).`,
  });
}

/** A form field by its label, placeholder or name (the order of webship-js's fillField), in the page or a part of it. */
function fieldLocator(world, label, scope) {
  const root = scope || world.page;
  return root.getByLabel(label, { exact: true })
    .or(root.getByPlaceholder(label, { exact: true }))
    .or(root.locator(`[name="${String(label).replace(/"/g, '\\"')}"]`));
}

/** Remember the form a scenario sent last (by its id), so that a field named after it is looked for there first. */
async function noteForm(world, control) {
  try {
    world.__formScope = await control.first().evaluate((el) => {
      const form = el.tagName === 'FORM' ? el : (el.form || el.closest('form'));
      return form && form.id ? `form#${CSS.escape(form.id)}` : null;
    });
  } catch {
    world.__formScope = null;
  }
}

/** The labels of the visible fields of the page, for a failure message. */
function visibleFields(world) {
  return readPage(world, () => [...document.querySelectorAll('input:not([type="hidden"]), select, textarea')]
    .filter((el) => el.offsetWidth || el.offsetHeight)
    .map((el) => (el.labels && el.labels[0] ? el.labels[0].textContent : '') || el.getAttribute('aria-label') || el.name || '')
    .map((t) => t.replace(/\s+/g, ' ').trim())
    .filter(Boolean), undefined, []);
}

/**
 * The visible field with this label, waited for (the lookup length), or a
 * failure that lists the fields there are. When two forms of the page have a
 * field of that label (the login page has an Email field in each of its
 * forms), the one of the form the scenario sent last is meant, as a person
 * means it; two visible fields left are a real ambiguity and fail.
 */
async function field(world, label) {
  const locator = fieldLocator(world, label);
  if (!(await ifShown(locator, world))) {
    throw failure(world, `Expected a field "${label}", but there is none.`, {
      found: `the fields ${listed(await visibleFields(world))}`,
      hint: 'a field is found by its label, then its placeholder, then its name.',
    });
  }
  const visible = locator.filter({ visible: true });
  const count = await visible.count();
  if (count < 2) return oneVisible(locator);
  if (world.__formScope) {
    const scoped = fieldLocator(world, label, world.page.locator(world.__formScope)).filter({ visible: true });
    if ((await scoped.count()) === 1) return scoped;
  }
  throw failure(world, `Expected one field "${label}", but the page shows ${count}.`, {
    found: `the fields ${listed(await visibleFields(world))}`,
    hint: 'name the field after the form it is in: send that form first (When I send the form with "…"), and the field of that form is meant.',
  });
}

/**
 * The error a field shows, as a person and a screen reader find it: the
 * element its `aria-describedby` or `aria-errormessage` names, else the
 * errors of the field's own wrapper (the block that holds its label and the
 * field, and only that field); and whether the field is marked as invalid
 * (`aria-invalid`, or a class that says it has an error).
 */
async function fieldError(locator) {
  try {
    return await locator.first().evaluate((el) => {
      const marked = el.getAttribute('aria-invalid') === 'true' || el.hasAttribute('data-invalid') || /(^|[\s-])(error|invalid)([\s-]|$)/i.test(el.className || '');
      const ids = `${el.getAttribute('aria-errormessage') || ''} ${el.getAttribute('aria-describedby') || ''}`.split(/\s+/).filter(Boolean);
      const named = ids.map((id) => document.getElementById(id)).filter(Boolean).map((n) => n.textContent.replace(/\s+/g, ' ').trim()).filter(Boolean);
      if (named.length) return { invalid: true, text: named.join(' ') };
      const fields = 'input:not([type="hidden"]), select, textarea';
      let wrapper = el.parentElement;
      while (wrapper && wrapper !== document.body && wrapper.querySelectorAll(fields).length === 1 && !wrapper.querySelector('label:not(:scope)') && wrapper.parentElement
        && wrapper.parentElement.querySelectorAll(fields).length === 1) {
        wrapper = wrapper.parentElement;
      }
      if (!wrapper || wrapper.querySelectorAll(fields).length > 1) wrapper = el.parentElement;
      const parts = [];
      for (const node of wrapper ? wrapper.querySelectorAll('[class*="error" i], [role="alert"], [id$="-error"], [phx-feedback-for]') : []) {
        if (node.contains(el) || node === el || node.matches(fields) || node.querySelector(fields)) continue;
        const text = node.textContent.replace(/\s+/g, ' ').trim();
        if (text && !parts.includes(text)) parts.push(text);
      }
      return { invalid: marked || parts.length > 0, text: parts.join(' ') };
    });
  } catch {
    return { invalid: false, text: '' };
  }
}

/** The messages of the page: alerts, status messages and live regions that are shown. */
function pageMessages(world) {
  return readPage(world, () => [...document.querySelectorAll('[aria-live], [role="alert"], [role="status"]')]
    .filter((n) => {
      if (n.hidden || n.closest('[hidden]')) return false;
      const style = window.getComputedStyle(n);
      return style.display !== 'none' && style.visibility !== 'hidden';
    })
    .map((n) => (n.innerText || '').replace(/\s+/g, ' ').trim())
    .filter(Boolean), undefined, []);
}

// ---------------------------------------------------------------------------
// The records of a list
// ---------------------------------------------------------------------------

/** The table of the records of the page (the first visible table). */
function recordTable(world) {
  return world.page.locator('table').filter({ visible: true }).first();
}

/** The records of the page as rows of named cells (webship-js's readRows); [] when there is no table. */
async function recordRows(world) {
  const table = recordTable(world);
  if (!(await table.count())) return [];
  try {
    return await readRows(table);
  } catch {
    return [];
  }
}

/** Does a row hold a record of these words: a cell of exactly these words, or the row holding them. */
function rowHolds(row, name) {
  const want = clean(name).toLowerCase();
  return row.values.some((value) => clean(value).toLowerCase() === want) || clean(row.text).toLowerCase().includes(want);
}

/** The words of each record row, for a failure message. */
function rowSummaries(rows) {
  return rows.slice(0, 15).map((row) => row.values.filter(Boolean).slice(0, 3).join(' | '));
}

/**
 * The row of a record in the table: the body row with a cell of these words
 * exactly, else one that holds them. Call it once the record is known to be
 * there (recordRows with eventually).
 */
async function recordRow(world, name) {
  const rows = recordTable(world).locator('tbody tr').filter({ visible: true });
  const exact = rows.filter({ has: world.page.locator('td', { hasText: new RegExp(`^\\s*${escapeRegExp(name)}\\s*$`, 'i') }) });
  return (await exact.count()) ? exact.first() : rows.filter({ hasText: name }).first();
}

// ---------------------------------------------------------------------------
// Accounts and the session
// ---------------------------------------------------------------------------

/**
 * An account of the users registry in cucumber.js (`worldParameters.users`),
 * by the handle a scenario names it with (webship-js's resolveUser:
 * WEBSHIP_USER_<HANDLE>_USERNAME and _PASSWORD win). The app logs in by email.
 *
 * @returns {{handle: string, login: string, password: string, name: (string|undefined)}}
 */
function resolveUser(world, handle) {
  const user = registryUser(world, handle);
  const login = user.email || user.username;
  if (!login || !user.password) {
    throw failure(world, `The account "${handle}" has no ${login ? 'password' : 'email'} in the users registry.`, {
      hint: `set worldParameters.users.${handle}.username and .password in cucumber.js, or WEBSHIP_USER_${String(handle).toUpperCase()}_PASSWORD.`,
    });
  }
  return { handle: user.handle, login, password: user.password, name: user.name };
}

/** A setting of the session (`worldParameters.session` in cucumber.js). */
function sessionSetting(world, key, fallback) {
  const session = (world.parameters && world.parameters.session) || {};
  return session[key] || fallback;
}

/** The login page (/users/log-in). */
function loginPath(world) {
  return '/' + String(sessionSetting(world, 'loginPath', '/users/log-in')).replace(/^\/+/, '');
}

/** The address the logout link or form sends to (/users/log-out). */
function logoutPath(world) {
  return '/' + String(sessionSetting(world, 'logoutPath', '/users/log-out')).replace(/^\/+/, '');
}

/** A page only a signed-in account may open (/products). */
function homePath(world) {
  return '/' + String(sessionSetting(world, 'homePath', '/products')).replace(/^\/+/, '');
}

/** The name of the session cookie (_site_key). */
function sessionCookie(world) {
  return sessionSetting(world, 'cookieName', '_site_key');
}

/** The login form: the visible form with a password field. */
function loginForm(world) {
  return world.page.locator('form:has(input[type="password"])').filter({ visible: true }).first();
}

/** The form that sends a login link by email: the visible form with an email field and no password field. */
function linkForm(world) {
  return world.page.locator('form:has(input[type="email"]):not(:has(input[type="password"]))').filter({ visible: true }).first();
}

/** The submit button of a form. */
function submitButton(form) {
  return form.locator('button[type="submit"], input[type="submit"], button:not([type])').first();
}

const LOGIN_HINT = 'the login form is the visible form with a password field at worldParameters.session.loginPath (/users/log-in). Check launchUrl in cucumber.js, and that the build of the app created the account and gave it a password.';

/**
 * The logout control of the page: a link that sends a DELETE to the logout
 * address (`data-method="delete"`), or the button of a form that posts there.
 */
function logoutControl(world, page) {
  const path = logoutPath(world);
  return (page || world.page).locator([
    `a[data-method][href$="${path}"]`,
    `a[data-to$="${path}"]`,
    `form[action$="${path}"] button`,
    `form[action$="${path}"] input[type="submit"]`,
  ].join(', ')).filter({ visible: true }).first();
}

/**
 * Whether a session is open, read on a page only a signed-in account may open
 * (worldParameters.session.homePath, /products), in a page of its own with
 * the same cookies: the scenario's page stays where it is. The app sends a
 * visitor to its login page; a signed-in account gets the page with its
 * logout control. Returns the words of that page when it opens.
 */
async function sessionState(world) {
  const page = await world.page.context().newPage();
  const probe = { page, parameters: world.parameters, launchUrl: world.launchUrl };
  try {
    await page.addInitScript(documentScript);
    await gotoUrl(page, siteUrl(world, homePath(world)));
    await pageReady(probe);
    if (pathOf(page.url()) === pathOf(loginPath(world))) return { signedIn: false, text: '' };
    if (!(await ifShown(logoutControl(world, page), world))) return { signedIn: false, text: '' };
    return { signedIn: true, text: clean(await page.locator('body').innerText()) };
  } finally {
    await page.close();
  }
}

/** Does a signed-in page name the account: its email or its name. */
function namesAccount(state, user) {
  if (!state || !state.signedIn) return false;
  const wanted = [user.login, user.name].filter(Boolean).map((v) => String(v).toLowerCase());
  const text = String(state.text || '').toLowerCase();
  return wanted.some((w) => text.includes(w));
}

// The sessions of the accounts that logged in during this run, by app and
// handle: the cookies of the browser after a login through the form. A
// scenario that logs in as an account that already has a session takes it
// over instead of filling in the login form again
// (`worldParameters.reuseSessions: false` turns it off).
const SESSIONS = new Map();

function sessionKey(world, login) {
  return `${siteRoot(world)}|${String(login).toLowerCase()}`;
}

function reuseSessions(world) {
  return !(world.parameters && world.parameters.reuseSessions === false);
}

/** Open the login page as a new visitor (the cookies of the browser cleared first). */
async function openLoginForm(world) {
  await leaveApp(world);
  await world.page.context().clearCookies();
  world.__sessionKey = null;
  await open(world, loginPath(world));
  if (!(await ifShown(loginForm(world), world))) {
    throw failure(world, `The login form did not appear at ${loginPath(world)}.`, { hint: LOGIN_HINT });
  }
}

/** Fill in the login form that is on the page (webship-js's fillLocator). */
async function fillLogin(world, login, password) {
  const form = loginForm(world);
  const email = form.locator('input[type="email"], input[name$="[email]"], input[name="email"], input[name="username"], input[autocomplete="username"], input[type="text"]').first();
  await fillLocator(world.page, email, login, 'Email');
  await fillLocator(world.page, form.locator('input[type="password"]').first(), password, 'Password');
  await pageReady(world);
}

/**
 * Fill in and send the login form, and read its outcome: '' when the app took
 * the browser away from the login page, else the messages of the login page.
 * A live login form sends its fields over the socket first, then the browser
 * posts the form itself: the step waits for the new document.
 */
async function submitLogin(world, login, password) {
  await openLoginForm(world);
  await fillLogin(world, login, password);
  const before = await documentId(world);
  world.__formBefore = { doc: before, url: world.page.url() };
  await noteForm(world, loginForm(world));
  await clickControl(world, submitButton(loginForm(world)), 'Log in');
  await newDocument(world, before);
  await pageReady(world);
  if (currentPath(world) !== pathOf(loginPath(world))) return '';
  const messages = [...await pageMessages(world), ...await shownMessages(world)];
  return [...new Set(messages)].join(' ') || 'the login page came back with no message';
}

/**
 * Log in as an account of the users registry, by its handle: take over its
 * session when it has one from earlier in the run, else log in through the
 * form and keep the session for the next scenario. The browser ends on the
 * page the app shows after a login.
 */
async function logInAs(world, handle) {
  const user = resolveUser(world, handle);
  const key = sessionKey(world, user.login);
  const saved = SESSIONS.get(key);
  if (saved && reuseSessions(world)) {
    await leaveApp(world);
    await world.page.context().clearCookies();
    await world.page.context().addCookies(saved.cookies);
    await open(world, homePath(world));
    if (currentPath(world) !== pathOf(loginPath(world)) && (await ifShown(logoutControl(world), world))) {
      world.__sessionKey = key;
      world.__signedInAs = handle;
      return user;
    }
    SESSIONS.delete(key);
  }
  const error = await submitLogin(world, user.login, user.password);
  if (error) {
    throw failure(world, `Could not log in as "${handle}" (${user.login}).`, {
      found: error,
      hint: 'check the email and the password of the account in worldParameters.users, and that the build of the app created the account.',
    });
  }
  if (reuseSessions(world)) {
    SESSIONS.set(key, { cookies: await world.page.context().cookies() });
    world.__sessionKey = key;
  }
  world.__signedInAs = handle;
  return user;
}

/** Forget the session of the browser in the session cache (a logout). */
function forgetSession(world) {
  if (world.__sessionKey) SESSIONS.delete(world.__sessionKey);
  world.__sessionKey = null;
  world.__signedInAs = null;
}

// ---------------------------------------------------------------------------
// The mailbox of the app
// ---------------------------------------------------------------------------

// The clocks of the browser's machine and of the mail catcher's container may
// differ by a moment: a message stamped this much before the scenario began
// still counts as one of its own. A tolerance of the comparison, not a wait.
const MAIL_CLOCK_SKEW_MS = 2000;

/**
 * The address of the mailbox that catches the mail of the app
 * (`worldParameters.mailUrl` in cucumber.js): a Mailpit, which every DDEV
 * project has at port 8026.
 */
function mailUrl(world) {
  const url = world.parameters && world.parameters.mailUrl;
  if (!url) {
    throw failure(world, 'No mailbox is configured.', { hint: 'set worldParameters.mailUrl in cucumber.js to the mail catcher of the app (Mailpit), for example https://your-app.ddev.site:8026.' });
  }
  return String(url).replace(/\/+$/, '');
}

/** The messages of the mailbox to an address since a moment, newest first, as Mailpit lists them. */
async function mailList(world, address, since) {
  const request = world.page.context().request;
  const response = await request.get(`${mailUrl(world)}/api/v1/search?query=${encodeURIComponent('to:' + address)}`, { failOnStatusCode: false, ignoreHTTPSErrors: true });
  if (!response.ok()) throw new Error(`the mailbox answered HTTP ${response.status()}`);
  return ((await response.json()).messages || []).filter((message) => !since || Date.parse(message.Created) >= since - MAIL_CLOCK_SKEW_MS);
}

/** Does a message have a subject (a part of it is enough)? */
function hasSubject(message, subject) {
  return !subject || clean(message.Subject).toLowerCase().includes(clean(subject).toLowerCase());
}

/**
 * The newest e-mail to an address that arrived since a moment (and, when
 * `subject` is given, with that subject), waited for (webship-js's
 * eventually, the step length of the configuration).
 *
 * @returns {Promise<{id: string, subject: string, text: string, html: string}>}
 */
async function mailTo(world, address, { since = 0, subject = null } = {}) {
  const base = mailUrl(world);
  const messages = await eventually(world, () => mailList(world, address, since), (list) => list.some((m) => hasSubject(m, subject)), {
    message: `No e-mail${subject ? ` "${subject}"` : ''} to ${address} arrived in the mailbox at ${base}.`,
    found: (list) => (list && list.length ? `${list.length} e-mail(s) to that address since the scenario began, with the subjects ${listed(list.map((m) => m.Subject))}` : 'no e-mail to that address since the scenario began'),
    hint: 'the app must send its mail to this mailbox (the SMTP adapter of its mailer, at the mail catcher\'s SMTP port), and the address must be the one of the account. Check worldParameters.mailUrl in cucumber.js.',
  });
  const found = messages.find((m) => hasSubject(m, subject));
  const response = await world.page.context().request.get(`${base}/api/v1/message/${found.ID}`, { ignoreHTTPSErrors: true });
  const message = await response.json();
  return { id: found.ID, subject: message.Subject || '', text: message.Text || '', html: message.HTML || '' };
}

/** The addresses of an e-mail that lead to the app (its links, in the HTML or the text). */
function mailLinks(world, mail) {
  const root = siteRoot(world);
  const fromHtml = [...String(mail.html).matchAll(/href="([^"]+)"/gi)].map((m) => m[1].replace(/&amp;/g, '&'));
  const fromText = [...String(mail.text).matchAll(/https?:\/\/[^\s<>"')\]]+/g)].map((m) => m[0].replace(/[.,]+$/, ''));
  return [...new Set([...fromHtml, ...fromText])].filter((href) => !root || href.startsWith(root));
}

module.exports = {
  waitBudget,
  eventually,
  isTimeout,
  clean,
  same,
  listed,
  escapeRegExp,
  siteRoot,
  siteUrl,
  pathOf,
  currentPath,
  failure,
  documents,
  lastDocument,
  documentScript,
  readPage,
  documentId,
  navigations,
  shownMessages,
  LOADING,
  appInfo,
  pendingWork,
  pageReady,
  newDocument,
  afterAction,
  clickControl,
  open,
  leaveApp,
  linkByName,
  buttonByName,
  controlByName,
  visibleNames,
  shownControl,
  fieldLocator,
  noteForm,
  visibleFields,
  field,
  fieldError,
  pageMessages,
  recordTable,
  recordRows,
  rowHolds,
  rowSummaries,
  recordRow,
  resolveUser,
  loginPath,
  logoutPath,
  homePath,
  sessionCookie,
  loginForm,
  linkForm,
  submitButton,
  LOGIN_HINT,
  logoutControl,
  sessionState,
  namesAccount,
  openLoginForm,
  fillLogin,
  submitLogin,
  logInAs,
  forgetSession,
  mailUrl,
  mailList,
  mailTo,
  mailLinks,
};
