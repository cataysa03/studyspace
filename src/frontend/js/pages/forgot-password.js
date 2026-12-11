import { handleForm } from './auth-form.js';
import { api } from '../api.js';
import { $ } from '../dom.js';

handleForm('forgot-form', async () => {
  await api.forgotPassword($('email').value.trim());
  return 'If the e-mail belongs to an account, a reset link is on its way.';
});
