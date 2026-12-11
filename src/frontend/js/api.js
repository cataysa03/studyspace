// The only module that talks to the backend. Every non-2xx response becomes an ApiError with the
// machine-readable code from the API contract (docs/openapi.yaml).
import { API_BASE } from './config.js';

export class ApiError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

async function request(method, path, body) {
  let response;
  try {
    response = await fetch(API_BASE + path, {
      method,
      credentials: 'include', // send the HttpOnly session cookie to the API origin
      headers: body ? { 'Content-Type': 'application/json' } : {},
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError(0, 'network', 'The server cannot be reached');
  }
  const data = response.status === 204 ? null : await response.json().catch(() => null);
  if (!response.ok) throw new ApiError(response.status, data?.code ?? 'generic', data?.message ?? response.statusText);
  return data;
}

const qs = (params) => {
  const entries = Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== '');
  return entries.length ? `?${new URLSearchParams(entries)}` : '';
};

export const api = {
  // authentication
  signUp: (data) => request('POST', '/auth/sign-up', data),
  signIn: (data) => request('POST', '/auth/sign-in', data),
  signOut: () => request('POST', '/auth/sign-out'),
  me: () => request('GET', '/auth/me').catch((error) => {
    if (error.status === 401) return null;
    throw error;
  }),
  forgotPassword: (email) => request('POST', '/auth/forgot-password', { email }),
  resetPassword: (data) => request('POST', '/auth/reset-password', data),

  // rooms and schedule (public reads)
  rooms: (filter = {}) => request('GET', `/rooms${qs(filter)}`),
  availability: (roomKey, date) => request('GET', `/rooms/${roomKey}/availability${qs({ date })}`),
  amenities: () => request('GET', '/amenities'),
  openingHours: () => request('GET', '/opening-hours'),
  closures: () => request('GET', '/closures'),

  // bookings
  createBooking: (data) => request('POST', '/bookings', data),
  cancelBooking: (key) => request('POST', `/bookings/${key}/cancel`),
  myBookings: () => request('GET', '/me/bookings'),
  myStanding: () => request('GET', '/me/standing'),

  // administration
  allBookings: (filter = {}) => request('GET', `/bookings${qs(filter)}`),
  createRoom: (data) => request('POST', '/rooms', data),
  updateRoom: (key, data) => request('PUT', `/rooms/${key}`, data),
  deleteRoom: (key) => request('DELETE', `/rooms/${key}`),
  saveOpeningHours: (weekdays) => request('PUT', '/opening-hours', { weekdays }),
  createClosure: (data) => request('POST', '/closures', data),
  deleteClosure: (key) => request('DELETE', `/closures/${key}`),
  utilisation: (from, to) => request('GET', `/stats/utilisation${qs({ from, to })}`),

  // door panel
  panel: (roomCode) => request('GET', `/panel/${encodeURIComponent(roomCode)}`),
  checkIn: (roomCode, code) => request('POST', `/panel/${encodeURIComponent(roomCode)}/check-in`, { code }),
  release: (roomCode, code) => request('POST', `/panel/${encodeURIComponent(roomCode)}/release`, { code }),
};
