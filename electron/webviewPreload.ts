import { ipcRenderer } from 'electron';

type PasswordFill = { origin: string; username: string; password: string };

const requestedForms = new WeakSet<HTMLFormElement>();
let pendingForm: HTMLFormElement | null = null;

function visibleInput(input: HTMLInputElement) {
  const style = window.getComputedStyle(input);
  return !input.disabled && style.display !== 'none' && style.visibility !== 'hidden' && input.getClientRects().length > 0;
}

function formFor(input: HTMLInputElement) {
  return input.form ?? document.querySelector('form');
}

document.addEventListener('focusin', event => {
  const input = event.target;
  if (!(input instanceof HTMLInputElement)) return;
  const type = input.type.toLowerCase();
  const autocomplete = input.autocomplete.toLowerCase();
  const identity = `${input.name} ${input.id} ${input.placeholder} ${input.getAttribute('aria-label') || ''}`.toLowerCase();
  const passwordField = type === 'password';
  const usernameField = autocomplete === 'username' || autocomplete === 'email' || type === 'email' || /user(name)?|login|account|email/.test(identity);
  if (!passwordField && !usernameField) return;
  const form = formFor(input);
  if (!form || !form.querySelector('input[type="password"]')) return;
  if (form && requestedForms.has(form)) return;
  if (form) requestedForms.add(form);
  pendingForm = form;
  ipcRenderer.send('vesper-password:request-autofill', { pageUrl: location.href });
}, true);

document.addEventListener('submit', event => {
  if (!event.isTrusted || !(event.target instanceof HTMLFormElement)) return;
  const form = event.target;
  const inputs = [...form.querySelectorAll('input')].filter(visibleInput);
  const passwordIndex = inputs.findIndex(input => input.type.toLowerCase() === 'password' && input.value.length > 0);
  if (passwordIndex < 0) return;
  const action = new URL(form.getAttribute('action') || location.href, location.href);
  const usernameInput = inputs.slice(0, passwordIndex).reverse().find(input => {
    const type = input.type.toLowerCase();
    const autocomplete = input.autocomplete.toLowerCase();
    return autocomplete === 'username' || type === 'email' || (type === 'text' && autocomplete !== 'one-time-code');
  });
  ipcRenderer.send('vesper-password:submit', {
    pageUrl: location.href,
    actionOrigin: action.origin,
    username: usernameInput?.value ?? '',
    password: inputs[passwordIndex].value,
  });
}, true);

ipcRenderer.on('vesper-password:fill', (_event, value: PasswordFill) => {
  if (!value || location.protocol !== 'https:' || value.origin !== location.origin || !pendingForm) return;
  const form = pendingForm.isConnected ? pendingForm : document.querySelector('form');
  pendingForm = null;
  if (!form) return;

  const inputs = [...form.querySelectorAll('input')].filter(visibleInput);
  const password = inputs.find(input => input.type.toLowerCase() === 'password' && !input.value);
  if (!password) return;
  const passwordIndex = inputs.indexOf(password);
  const username = inputs.slice(0, passwordIndex).reverse().find(input => {
    const type = input.type.toLowerCase();
    const autocomplete = input.autocomplete.toLowerCase();
    return !input.value && (autocomplete === 'username' || type === 'email' || (type === 'text' && autocomplete !== 'one-time-code'));
  });

  const setValue = (input: HTMLInputElement, next: string) => {
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
    setter?.call(input, next);
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
  };
  if (username && value.username) setValue(username, value.username);
  setValue(password, value.password);
});
