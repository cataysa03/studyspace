import { api } from './api.js';
import { errorText } from './messages.js';

export const $ = (id) => document.getElementById(id);

// Escapes text before it is inserted with innerHTML (prevents HTML/script injection from data).
export const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => (
  { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
));

export function showAlert(el, type, text) {
  el.className = `alert alert--${type}`;
  el.textContent = text;
  el.hidden = false;
}

export const showError = (el, error) => showAlert(el, 'danger', errorText(error));

export function clearAlert(el) {
  el.hidden = true;
  el.textContent = '';
}

// The signed-in user, loaded once per page and shared by the header and the page script.
let userPromise;
export const currentUser = () => {
  userPromise ??= api.me().catch(() => null);
  return userPromise;
};

// Sends visitors to the sign-in page (and back afterwards); wrong roles go home. Returns the user or null.
export async function requireRole(role) {
  const user = await currentUser();
  if (!user) {
    location.href = `sign_in.html?next=${encodeURIComponent(location.pathname.split('/').pop() + location.search)}`;
    return null;
  }
  if (role && user.role !== role) {
    location.href = 'home.html';
    return null;
  }
  return user;
}

// Disables a form's submit button while an async action runs.
export async function busy(form, action) {
  const button = form.querySelector('[type="submit"]');
  if (button) button.disabled = true;
  try {
    return await action();
  } finally {
    if (button) button.disabled = false;
  }
}

// Only same-site relative targets are allowed after sign-in (no open redirect).
export function safeNext(fallback) {
  const next = new URLSearchParams(location.search).get('next');
  return next && /^[a-z_]+\.html(\?[\w=&%-]*)?$/.test(next) ? next : fallback;
}
