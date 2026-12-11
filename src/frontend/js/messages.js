// Readable text for API error codes. Business-rule errors carry a precise English message from the
// server (e.g. "you have 30 minutes left"), which is shown as it is; the rest use the texts below.
const TEXT = {
  network: 'The server cannot be reached. Is the backend running?',
  generic: 'Something went wrong. Please try again.',
  validation: 'Please check the highlighted values.',
  unauthorized: 'Please sign in first.',
  forbidden: 'You are not allowed to do this.',
  not_found: 'It was not found. It may have been removed.',
  too_many_requests: 'Too many attempts. Please wait a moment.',
  invalid_credentials: 'Wrong e-mail or password.',
  user_exists: 'An account with this e-mail or username already exists.',
  invalid_token: 'This reset link is invalid or has expired. Request a new one.',
  mismatch: 'The passwords do not match.',
};

const SERVER_MESSAGE_CODES = new Set([
  'invalid_slot', 'outside_opening_hours', 'slot_in_past', 'too_far_ahead', 'capacity_exceeded',
  'room_inactive', 'room_closed', 'slot_taken', 'double_booking', 'weekly_quota_exceeded', 'booking_banned',
  'booking_not_cancellable', 'invalid_booking_code', 'already_checked_in', 'booking_not_active',
  'check_in_closed', 'room_in_use', 'room_code_exists', 'validation',
]);

export function errorText(error) {
  if (SERVER_MESSAGE_CODES.has(error.code) && error.message) return error.message;
  return TEXT[error.code] ?? TEXT.generic;
}
