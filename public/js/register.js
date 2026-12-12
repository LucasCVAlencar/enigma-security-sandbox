const form = document.querySelector('#register-form');
const errorBox = document.querySelector('#error');
const successBox = document.querySelector('#success');
const passwordInput = document.querySelector('#password');
const submitButton = document.querySelector('#register-submit');
let captchaToken = '';
let captchaWidgetId = null;

passwordInput.addEventListener('input', () => {
  submitButton.disabled = passwordInput.value.length <= 12;
});

function installTurnstile(siteKey) {
  const script = document.createElement('script');
  script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
  script.async = true;
  script.defer = true;
  script.onload = () => {
    captchaWidgetId = window.turnstile.render('#turnstile', {
      sitekey: siteKey,
      callback: (token) => { captchaToken = token; },
      'expired-callback': () => { captchaToken = ''; },
      'error-callback': () => { captchaToken = ''; }
    });
  };
  script.onerror = () => App.showError(errorBox, new Error('Unable to load anti-spam verification.'));
  document.head.append(script);
}

Promise.all([App.refreshCsrf(), App.api('/api/auth/config')])
  .then(([, config]) => {
    if (config.localTestMode) {
      document.querySelector('#turnstile').textContent =
        'Local test: anti-spam verification is simulated without Cloudflare.';
      captchaToken = 'local-test-token';
      return;
    }
    installTurnstile(config.turnstileSiteKey);
  })
  .catch((error) => App.showError(errorBox, error));

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  App.clearError(errorBox);
  successBox.hidden = true;
  if (!captchaToken) {
    App.showError(errorBox, new Error('Complete the anti-spam verification.'));
    return;
  }
  const formData = new FormData(form);
  try {
    const email = formData.get('email');
    const password = await App.derivePassword(formData.get('password'), email);
    const result = await App.api('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({
        name: formData.get('name'),
        email,
        password,
        message: formData.get('message'),
        turnstileToken: captchaToken
      })
    });
    successBox.textContent = result.message;
    successBox.hidden = false;
    form.reset();
    submitButton.disabled = true;
    captchaToken = '';
    if (captchaWidgetId !== null) window.turnstile.reset(captchaWidgetId);
  } catch (error) {
    App.showError(errorBox, error);
  }
});
