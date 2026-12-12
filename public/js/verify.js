const statusMessage = document.querySelector('#status');
const errorBox = document.querySelector('#error');
const loginLink = document.querySelector('#login-link');

async function verify() {
  const token = new URLSearchParams(window.location.hash.slice(1)).get('token');
  if (!token) throw new Error('The verification link does not contain a token.');
  window.history.replaceState({}, document.title, '/verify.html');
  await App.refreshCsrf();
  const result = await App.api('/api/auth/verify', {
    method: 'POST',
    body: JSON.stringify({ token })
  });
  statusMessage.textContent = result.message;
  loginLink.hidden = false;
}

verify().catch((error) => {
  statusMessage.textContent = '';
  App.showError(errorBox, error);
});
