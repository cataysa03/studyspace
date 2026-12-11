import { handleForm } from './auth-form.js';
import { api, ApiError } from '../api.js';
import { $ } from '../dom.js';

const token = new URLSearchParams(location.search).get('token') ?? '';

handleForm('reset-form', async () => {
  if ($('password').value !== $('password2').value) throw new ApiError(400, 'mismatch', 'The passwords do not match.');
  if (!token) throw new ApiError(400, 'invalid_token', '');
  await api.resetPassword({ token, password: $('password').value });
  setTimeout(() => { location.href = 'sign_in.html'; }, 1500);
  return 'Password changed. Redirecting to sign in…';
});
