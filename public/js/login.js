const form = document.querySelector('#login-form');
const errorBox = document.querySelector('#error');

App.refreshCsrf().catch((error) => App.showError(errorBox, error));

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  App.clearError(errorBox);
  const formData = new FormData(form);
  try {
    const email = formData.get('email');
    const password = await App.derivePassword(formData.get('password'), email);
    const result = await App.api('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({
        email,
        password
      })
    });
    await App.refreshCsrf();
    window.location.replace(result.user.role === 'admin' ? '/admin.html' : '/client.html');
  } catch (error) {
    App.showError(errorBox, error);
  }
});
