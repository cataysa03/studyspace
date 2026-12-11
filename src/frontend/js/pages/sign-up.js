import { handleForm } from './auth-form.js';
import { api } from '../api.js';
import { $ } from '../dom.js';

handleForm('sign-up-form', async () => {
  const credentials = { email: $('email').value.trim(), password: $('password').value };
  await api.signUp({ ...credentials, username: $('username').value.trim() });
  await api.signIn(credentials); // signed in straight after registration
  location.href = 'home.html';
});
