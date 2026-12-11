import { handleForm } from './auth-form.js';
import { api } from '../api.js';
import { $, safeNext } from '../dom.js';

handleForm('sign-in-form', async () => {
  const user = await api.signIn({ email: $('email').value.trim(), password: $('password').value });
  location.href = safeNext(user.role === 'admin' ? 'dashboard.html' : 'home.html');
});
