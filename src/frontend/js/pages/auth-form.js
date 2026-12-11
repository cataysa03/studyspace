// Shared submit handling for the four authentication forms.
import '../layout.js';
import { $, showAlert, showError, clearAlert, busy } from '../dom.js';

// action() returns a success text to show, or redirects itself.
export function handleForm(formId, action) {
  $(formId).addEventListener('submit', async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const message = $('message');
    clearAlert(message);
    if (!form.checkValidity()) {
      form.reportValidity();
      return;
    }
    try {
      const text = await busy(form, action);
      if (text) showAlert(message, 'success', text);
    } catch (error) {
      showError(message, error);
    }
  });
}
