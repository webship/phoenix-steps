'use strict';

// Helpers of the step definitions of this pack: apps built with Phoenix, with
// live pages (the page is rendered on the server, then joins the server over
// a socket, and every event of the page goes over it) and pages rendered on
// each request.
//
// Every wait reads the app's own signals, never the clock:
//
// - A live page carries its main view (`[data-phx-main]`). It is ready when
//   the view has joined the server (the class `phx-connected`), no element
//   waits for the answer to an event it sent (the classes `phx-click-loading`,
//   `phx-submit-loading`, `phx-change-loading` and the others), and no
//   navigation is in flight: the page announces each one on the window
//   (`phx:page-loading-start`, then `phx:page-loading-stop`), which the
//   script every document carries counts.
// - A page rendered on each request is ready when it has loaded.
// - Two animation frames pass before the page is read, so what the page drew
//   after its last signal is on the screen.

const { gotoUrl, friendly } = require('webship-js/tests/step-definitions/webship');

/**
 * The per-assertion wait budget: `minWaitTime.page` from cucumber.js, at least
 * 10 seconds. Kept below webship-js's 45 second step timeout.
 */
function budget(world) {
  return Math.max((world && world.minWaitTime && world.minWaitTime.page) || 0, 10000);
}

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

/** The app's root without a trailing slash. */
function siteRoot(world) {
  return String(world.launchUrl || (world.parameters && world.parameters.launchUrl) || '').replace(/\/+$/, '');
}

/** Join the app's root and a path with exactly one slash. Absolute URLs pass through. */
function siteUrl(world, url) {
  if (!url) return siteRoot(world) + '/';
  if (/^https?:\/\//i.test(url)) return url;
  return siteRoot(world) + '/' + String(url).replace(/^\/+/, '');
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

/** A failure with what was expected, what was found and where to look. */
function failure(world, message, hint) {
  const url = world && world.page ? world.page.url() : '';
  if (/^chrome-error:/.test(url)) {
    return friendly({ message: `${message} But the browser shows its own error page (${url}): the request was cut before the app answered.`, hint: 'Nothing is wrong with the scenario: the browser cuts every request in flight when the network of the machine changes (a container starting or stopping on it). Run it again.' });
  }
  return friendly({ message, hint });
}

// ---------------------------------------------------------------------------
// The documents of a page
// ---------------------------------------------------------------------------

const TRACKED = new WeakMap();

/**
 * The main documents of a page, kept from the moment it opens: the address,
 * the method, the status, the headers and the body of each, newest last.
 */
function documents(page) {
  let list = TRACKED.get(page);
  if (!list) {
    list = [];
    TRACKED.set(page, list);
    page.on('response', (response) => {
      const request = response.request();
      if (request.resourceType() !== 'document' || request.frame() !== page.mainFrame()) return;
      const entry = { url: response.url(), method: request.method(), status: response.status(), headers: response.headers(), body: null };
      list.push(entry);
      if (list.length > 20) list.shift();
      if (entry.status < 300 || entry.status >= 400) {
        response.text().then((text) => { entry.body = text; }).catch(() => { entry.body = ''; });
      }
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
 * still known after it went).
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

/** The identity of the document the page shows (see documentScript). */
async function documentId(world) {
  return world.page.evaluate(() => (window.__webshipPhoenix ? window.__webshipPhoenix.document : '')).catch(() => '');
}

/** The kinds of the live navigations the document made since it loaded ("initial", "patch", "redirect" …). */
async function navigations(world) {
  return world.page.evaluate(() => (window.__webshipPhoenix ? window.__webshipPhoenix.navigations.slice() : [])).catch(() => []);
}

/** The messages the page showed in its alerts and live regions since it loaded. */
async function shownMessages(world) {
  return world.page.evaluate(() => (window.__webshipPhoenix ? window.__webshipPhoenix.messages.slice() : [])).catch(() => []);
}

// ---------------------------------------------------------------------------
// The app's own signals
// ---------------------------------------------------------------------------

/** The classes an element carries while it waits for the answer to an event it sent. */
const LOADING = ['phx-click-loading', 'phx-submit-loading', 'phx-change-loading', 'phx-keydown-loading', 'phx-keyup-loading', 'phx-blur-loading', 'phx-focus-loading', 'phx-hook-loading'];

/**
 * What the page says about the app: whether it is a live page, whether its
 * view joined the server, whether it lost its connection, whether the
 * development server serves it, and the navigations in flight.
 */
async function appInfo(world) {
  return world.page.evaluate((loading) => {
    const main = document.querySelector('[data-phx-main]');
    const socket = window.liveSocket;
    const development = !!document.querySelector('script[src*="/phoenix/live_reload/"], iframe[src*="/phoenix/live_reload/"]')
      || !!document.querySelector('[data-phx-loc], [data-phx-id] [data-phx-loc]')
      || !!document.querySelector('.exception-info, #plug-debugger, body > .top-details');
    return {
      live: !!main,
      connected: !!(main && main.classList.contains('phx-connected')),
      lostConnection: !!(main && (main.classList.contains('phx-client-error') || main.classList.contains('phx-server-error') || main.classList.contains('phx-error'))),
      socket: !!(socket && typeof socket.isConnected === 'function' && socket.isConnected()),
      development,
      debugPage: !!document.querySelector('.exception-info, #plug-debugger, body > .top-details'),
      busy: [...document.querySelectorAll(loading.map((c) => `.${c}`).join(','))].length,
      inFlight: window.__webshipPhoenix ? window.__webshipPhoenix.inFlight : 0,
    };
  }, LOADING).catch(() => ({ live: false, connected: false, lostConnection: false, socket: false, development: false, debugPage: false, busy: 0, inFlight: 0 }));
}

/** What the page still has to do, as the page says it: '' when it is ready. */
async function pendingWork(world) {
  try {
    return await world.page.evaluate((loading) => {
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
      const busy = [...document.querySelectorAll(loading.map((c) => `.${c}`).join(','))];
      if (busy.length) out.push(`${busy.length} element(s) still waiting for the answer to an event`);
      return out.join('; ');
    }, LOADING);
  } catch (err) {
    return /Execution context was destroyed|navigation|Target closed|has been closed/i.test(String(err && err.message)) ? 'a new page is loading' : '';
  }
}

/** Two animation frames: what the page drew last is then on the screen. */
async function frames(world) {
  await world.page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))).catch(() => {});
}

/**
 * Wait until the page is ready: loaded, its live view joined, no event and no
 * navigation waiting for the server, then two frames. Returns '' when it is,
 * else what it was still doing when the time ran out; `strict` makes that a
 * failure. `connected: false` accepts a live page that lost its connection
 * (a scenario about the lost connection).
 */
async function pageReady(world, { timeout, strict = false, connected = true } = {}) {
  const limit = timeout || budget(world) * 2;
  const deadline = Date.now() + limit;
  documents(world.page);
  const read = async () => {
    const busy = await pendingWork(world);
    return connected ? busy : busy.split('; ').filter((part) => !/lost its connection|has not joined/.test(part)).join('; ');
  };
  let busy = '';
  for (;;) {
    busy = await read();
    if (!busy) {
      await frames(world);
      busy = await read();
      if (!busy) return '';
    }
    if (Date.now() > deadline) break;
    await world.page.waitForFunction(([loading, needConnection]) => {
      if (document.readyState === 'loading') return false;
      const state = window.__webshipPhoenix;
      if (state && state.inFlight > 0) return false;
      const main = document.querySelector('[data-phx-main]');
      if (needConnection && main && !main.classList.contains('phx-connected')) return false;
      return !document.querySelector(loading.map((c) => `.${c}`).join(','));
    }, [LOADING, connected], { timeout: Math.max(100, Math.min(2000, deadline - Date.now())), polling: 'raf' }).catch(() => {});
  }
  if (strict) {
    throw failure(world, `The page did not get ready within ${limit} ms (${world.page.url()}): ${busy}.`, 'A live page is ready when its view joined the server (class phx-connected) and no event waits for an answer. A socket that cannot connect (check_origin and the address of the app, PHX_HOST) or an event the server never answers is a fault of the app: check its server log and the browser console.');
  }
  return busy;
}

/**
 * Run an action that may make the app work (a click, a key, a form), and wait
 * for that work to finish: a full page load, a live navigation, or the answer
 * to an event the page sent over its socket.
 */
async function afterAction(world, fn) {
  const result = await fn();
  await world.page.waitForLoadState('domcontentloaded', { timeout: budget(world) }).catch(() => {});
  await pageReady(world);
  return result;
}

/**
 * Click a control the way a person does: when a flash message lies over it
 * (a toast in a corner of the page can cover the navigation), the messages
 * are closed first, as a person closes them to reach the control.
 */
async function clickControl(world, locator) {
  try {
    await locator.click({ timeout: 2000, trial: true });
  } catch (err) {
    if (!/intercepts pointer events/.test(String(err && err.message))) throw err;
    const shown = world.page.locator('[role="alert"]').filter({ visible: true });
    for (let i = (await shown.count()) - 1; i >= 0; i -= 1) {
      const message = shown.nth(i);
      const close = message.getByRole('button', { name: /close|dismiss/i }).first();
      await ((await close.count()) ? close : message).click({ timeout: 2000 }).catch(() => {});
    }
    await world.page.waitForFunction(() => ![...document.querySelectorAll('[role="alert"]')].some((n) => !n.hidden && (n.offsetWidth || n.offsetHeight)), null, { timeout: budget(world), polling: 'raf' }).catch(() => {});
    await pageReady(world);
  }
  await locator.click({ timeout: budget(world) });
}

/** Open an address of the app and wait for the page to be ready. */
async function open(world, url) {
  documents(world.page);
  await gotoUrl(world.page, siteUrl(world, url));
  await world.page.waitForLoadState('load', { timeout: budget(world) }).catch(() => {});
  await pageReady(world);
}

// ---------------------------------------------------------------------------
// Elements, found the way a person does
// ---------------------------------------------------------------------------

/** The first locator of a list that has a match, else the last one. */
async function firstPresent(locators) {
  for (const locator of locators) {
    if ((await locator.count().catch(() => 0)) > 0) return locator.first();
  }
  return locators[locators.length - 1].first();
}

/** A link by its name: exactly, then containing the words; visible ones only. */
async function linkByName(world, name, scope) {
  const root = scope || world.page;
  return firstPresent([
    root.getByRole('link', { name, exact: true }).filter({ visible: true }),
    root.getByRole('link', { name }).filter({ visible: true }),
  ]);
}

/** A button by its name: exactly, then containing the words; visible ones only. */
async function buttonByName(world, name, scope) {
  const root = scope || world.page;
  return firstPresent([
    root.getByRole('button', { name, exact: true }).filter({ visible: true }),
    root.getByRole('button', { name }).filter({ visible: true }),
    root.locator('input[type="submit"], input[type="button"]').filter({ visible: true }).and(world.page.locator(`[value="${String(name).replace(/"/g, '\\"')}"]`)),
  ]);
}

/** A button or a link by its name, in that order. */
async function controlByName(world, name, scope) {
  const button = await buttonByName(world, name, scope);
  if (await button.count().catch(() => 0)) return button;
  return linkByName(world, name, scope);
}

/** The names of the visible links or buttons of the page (or of a part of it), for a failure message. */
async function visibleNames(world, role, scope) {
  const root = scope || world.page.locator('body');
  return root.evaluate((node, role) => {
    const selector = role === 'link' ? 'a[href]' : role === 'button' ? 'button, input[type="submit"], input[type="button"]' : 'a[href], button, input[type="submit"], input[type="button"]';
    return [...node.querySelectorAll(selector)]
      .filter((el) => el.offsetWidth || el.offsetHeight)
      .map((el) => (el.getAttribute('aria-label') || el.textContent || el.value || '').replace(/\s+/g, ' ').trim())
      .filter(Boolean)
      .slice(0, 20);
  }, role).catch(() => []);
}

/** A form field by its label (or placeholder, or name); visible ones only. */
async function fieldByLabel(world, label) {
  return firstPresent([
    world.page.getByLabel(label, { exact: true }).filter({ visible: true }),
    world.page.getByLabel(label).filter({ visible: true }),
    world.page.getByPlaceholder(label, { exact: true }).filter({ visible: true }),
    world.page.locator(`[name="${String(label).replace(/"/g, '\\"')}"]`).filter({ visible: true }),
  ]);
}

/** The labels of the visible fields of the page, for a failure message. */
async function visibleFields(world) {
  return world.page.evaluate(() => [...document.querySelectorAll('input:not([type="hidden"]), select, textarea')]
    .filter((el) => el.offsetWidth || el.offsetHeight)
    .map((el) => (el.labels && el.labels[0] ? el.labels[0].textContent : '') || el.getAttribute('aria-label') || el.name || '')
    .map((t) => t.replace(/\s+/g, ' ').trim())
    .filter(Boolean)).catch(() => []);
}

/**
 * The error a field shows, as a person and a screen reader find it: the
 * element its `aria-describedby` or `aria-errormessage` names, else the
 * errors of the field's own wrapper (the block that holds its label and the
 * field, and only that field); and whether the field is marked as invalid
 * (`aria-invalid`, or a class that says it has an error).
 */
async function fieldError(locator) {
  return locator.evaluate((el) => {
    const marked = el.getAttribute('aria-invalid') === 'true' || el.hasAttribute('data-invalid') || /(^|[\s-])(error|invalid)([\s-]|$)/i.test(el.className || '');
    const ids = `${el.getAttribute('aria-errormessage') || ''} ${el.getAttribute('aria-describedby') || ''}`.split(/\s+/).filter(Boolean);
    const named = ids.map((id) => document.getElementById(id)).filter(Boolean).map((n) => n.textContent.replace(/\s+/g, ' ').trim()).filter(Boolean);
    if (named.length) return { invalid: marked || true, text: named.join(' ') };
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
  }).catch(() => ({ invalid: false, text: '' }));
}

/** The messages of the page: alerts, status messages and live regions that are shown. */
async function pageMessages(world) {
  return world.page.evaluate(() => [...document.querySelectorAll('[aria-live], [role="alert"], [role="status"]')]
    .filter((n) => {
      if (n.hidden || n.closest('[hidden]')) return false;
      const style = window.getComputedStyle(n);
      return style.display !== 'none' && style.visibility !== 'hidden';
    })
    .map((n) => (n.innerText || '').replace(/\s+/g, ' ').trim())
    .filter(Boolean)).catch(() => []);
}

// ---------------------------------------------------------------------------
// Accounts and the session
// ---------------------------------------------------------------------------

/**
 * An account of the users registry in cucumber.js (`worldParameters.users`),
 * by the handle a scenario names it with.
 *
 * @returns {{handle: string, login: string, password: string, name: (string|undefined)}}
 */
function resolveUser(world, handle) {
  const users = (world.parameters && world.parameters.users) || {};
  const entry = users[handle];
  if (!entry) {
    throw friendly({
      message: `The user "${handle}" is not in the users registry. Known users: ${Object.keys(users).join(', ') || '(none)'}.`,
      hint: `Add it to worldParameters.users in cucumber.js: users: { ${handle}: { username: '${handle}@example.com', password: process.env.${String(handle).toUpperCase()}_PASSWORD } }. The account itself is created once by the build of the app, never by a feature.`,
    });
  }
  const login = entry.username || entry.email;
  if (!login || !entry.password) {
    throw friendly({
      message: `The user "${handle}" has no ${login ? 'password' : 'user name'} in the users registry.`,
      hint: `Set worldParameters.users.${handle}.username and .password in cucumber.js.`,
    });
  }
  return { handle, login, password: entry.password, name: entry.name };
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

const LOGIN_HINT = 'The login form is the visible form with a password field at worldParameters.session.loginPath (/users/log-in). Check launchUrl in cucumber.js, and that the build of the app created the account and gave it a password.';

/**
 * The logout control of the page: a link that sends a DELETE to the logout
 * address (`data-method="delete"`), or the button of a form that posts there.
 */
function logoutControl(world) {
  const path = logoutPath(world);
  return world.page.locator([
    `a[data-method][href$="${path}"]`,
    `a[data-to$="${path}"]`,
    `form[action$="${path}"] button`,
    `form[action$="${path}"] input[type="submit"]`,
  ].join(', ')).filter({ visible: true }).first();
}

/** Is a session open, as the page shows it: a logout control on the page. */
async function signedInHere(world) {
  return (await logoutControl(world).count().catch(() => 0)) > 0;
}

/**
 * Whether a session is open, read on a page only a signed-in account may open
 * (worldParameters.session.homePath, /products), in a page of its own with
 * the same cookies: the scenario's page stays where it is. Returns the words
 * of that page when it opens.
 */
async function sessionState(world) {
  const page = await world.page.context().newPage();
  try {
    await page.addInitScript(documentScript);
    await gotoUrl(page, siteUrl(world, homePath(world)));
    await page.waitForLoadState('load', { timeout: budget(world) }).catch(() => {});
    const probe = { page, parameters: world.parameters, minWaitTime: world.minWaitTime, launchUrl: world.launchUrl };
    await pageReady(probe);
    const signedIn = pathOf(page.url()) !== pathOf(loginPath(world)) && (await signedInHere(probe));
    if (!signedIn) return { signedIn: false, text: '' };
    const text = clean(await page.locator('body').innerText().catch(() => ''));
    return { signedIn: true, text };
  } finally {
    await page.close().catch(() => {});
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
  await world.page.goto('about:blank').catch(() => {});
  await world.page.context().clearCookies();
  world.__sessionKey = null;
  await open(world, loginPath(world));
  try {
    await loginForm(world).waitFor({ state: 'visible', timeout: budget(world) });
  } catch {
    throw failure(world, `The login form did not appear at ${siteUrl(world, loginPath(world))} (${world.page.url()}).`, LOGIN_HINT);
  }
}

/** Fill in the login form that is on the page. */
async function fillLogin(world, login, password) {
  const form = loginForm(world);
  await pageReady(world);
  await form.locator('input[type="email"], input[name$="[email]"], input[name="email"], input[name="username"], input[autocomplete="username"], input[type="text"]').first().fill(login);
  await form.locator('input[type="password"]').first().fill(password);
  await pageReady(world);
}

/** The submit button of the login form (the first, when it has more than one). */
function loginButton(world) {
  return loginForm(world).locator('button[type="submit"], input[type="submit"], button:not([type])').first();
}

/**
 * Fill in and send the login form, and read its outcome: '' when the app took
 * the browser away from the login page, else the messages of the login page.
 */
async function submitLogin(world, login, password) {
  await openLoginForm(world);
  await fillLogin(world, login, password);
  world.__formBefore = { doc: await documentId(world), url: world.page.url() };
  const before = world.__formBefore.doc;
  await afterAction(world, async () => {
    await clickControl(world, loginButton(world));
    // A live login form sends its fields over the socket first, then the browser posts the form
    // itself: wait for the new document.
    await world.page.waitForFunction((doc) => !window.__webshipPhoenix || window.__webshipPhoenix.document !== doc, before, { timeout: budget(world), polling: 100 }).catch(() => {});
  });
  if (currentPath(world) !== pathOf(loginPath(world))) return '';
  const messages = [...await pageMessages(world), ...await shownMessages(world)];
  return [...new Set(messages)].join(' ') || `the login page came back with no message (${world.page.url()})`;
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
    await world.page.goto('about:blank').catch(() => {});
    await world.page.context().clearCookies();
    await world.page.context().addCookies(saved.cookies);
    await open(world, homePath(world));
    if (currentPath(world) !== pathOf(loginPath(world)) && (await signedInHere(world))) {
      world.__sessionKey = key;
      world.__signedInAs = handle;
      return user;
    }
    SESSIONS.delete(key);
  }
  const error = await submitLogin(world, user.login, user.password);
  if (error) {
    throw friendly({
      message: `Could not log in as "${handle}" (${user.login}): ${error}`,
      hint: 'Check the user name and the password of the account in worldParameters.users, and that the build of the app created the account.',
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

/**
 * Read something until it passes a check, as long as the budget lasts; the
 * last reading is returned either way. The page is re-read after each
 * animation frame pair, not on a clock.
 */
async function eventually(world, read, check, timeout) {
  const deadline = Date.now() + (timeout || budget(world));
  let value = await read();
  while (!check(value) && Date.now() < deadline) {
    await frames(world);
    await world.page.waitForTimeout(50);
    value = await read();
  }
  return value;
}

// ---------------------------------------------------------------------------
// The mailbox of the app
// ---------------------------------------------------------------------------

/**
 * The address of the mailbox that catches the mail of the app
 * (`worldParameters.mailUrl` in cucumber.js): a Mailpit, which every DDEV
 * project has at port 8026.
 */
function mailUrl(world) {
  const url = world.parameters && world.parameters.mailUrl;
  if (!url) {
    throw friendly({ message: 'No mailbox is configured.', hint: 'Set worldParameters.mailUrl in cucumber.js to the mail catcher of the app (Mailpit), for example https://your-app.ddev.site:8026.' });
  }
  return String(url).replace(/\/+$/, '');
}

/** The messages of the mailbox to an address, newest first, as Mailpit lists them. */
async function mailList(world, address) {
  const request = world.page.context().request;
  const response = await request.get(`${mailUrl(world)}/api/v1/search?query=${encodeURIComponent('to:' + address)}`, { failOnStatusCode: false, ignoreHTTPSErrors: true });
  if (!response.ok()) throw new Error(`the mailbox answered HTTP ${response.status()}`);
  return (await response.json()).messages || [];
}

/**
 * The newest e-mail to an address that arrived after a moment in time, once it
 * is there (and, when `subject` is given, with that subject).
 *
 * @returns {Promise<{id: string, subject: string, text: string, html: string}>}
 */
async function mailTo(world, address, { since = 0, subject = null, timeout } = {}) {
  const request = world.page.context().request;
  const base = mailUrl(world);
  const deadline = Date.now() + (timeout || budget(world) * 2);
  let found = null;
  let problem = '';
  let subjects = [];
  for (;;) {
    try {
      const messages = (await mailList(world, address)).filter((message) => !since || Date.parse(message.Created) >= since - 2000);
      subjects = messages.map((message) => message.Subject);
      found = messages.find((message) => !subject || clean(message.Subject).toLowerCase().includes(clean(subject).toLowerCase())) || null;
      problem = messages.length ? `it has ${messages.length} for that address since the scenario began, none with the subject "${subject}"` : 'it has none for that address since the scenario began';
      if (found) break;
    } catch (err) {
      problem = clean(err && err.message).split(' Call log')[0];
    }
    if (Date.now() > deadline) break;
    await world.page.waitForTimeout(300);
  }
  if (!found) {
    throw friendly({
      message: `No e-mail${subject ? ` "${subject}"` : ''} to ${address} arrived in the mailbox at ${base} (${problem}).${subjects.length ? ` Subjects: ${listed(subjects)}.` : ''}`,
      hint: 'The app must send its mail to this mailbox (the SMTP adapter of its mailer, at the mail catcher\'s SMTP port), and the address must be the one of the account. Check worldParameters.mailUrl in cucumber.js.',
    });
  }
  const message = await (await request.get(`${base}/api/v1/message/${found.ID}`, { ignoreHTTPSErrors: true })).json();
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
  budget,
  clean,
  same,
  listed,
  siteRoot,
  siteUrl,
  pathOf,
  currentPath,
  failure,
  documents,
  lastDocument,
  documentScript,
  documentId,
  navigations,
  shownMessages,
  LOADING,
  appInfo,
  pendingWork,
  frames,
  pageReady,
  afterAction,
  clickControl,
  open,
  firstPresent,
  linkByName,
  buttonByName,
  controlByName,
  visibleNames,
  fieldByLabel,
  visibleFields,
  fieldError,
  pageMessages,
  resolveUser,
  loginPath,
  logoutPath,
  homePath,
  sessionCookie,
  loginForm,
  linkForm,
  loginButton,
  LOGIN_HINT,
  logoutControl,
  signedInHere,
  sessionState,
  namesAccount,
  openLoginForm,
  fillLogin,
  submitLogin,
  logInAs,
  forgetSession,
  eventually,
  mailUrl,
  mailTo,
  mailLinks,
};
