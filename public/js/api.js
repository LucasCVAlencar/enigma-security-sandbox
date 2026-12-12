(() => {
  let csrfToken = '';

  async function refreshCsrf() {
    const response = await fetch('/api/csrf', { credentials: 'same-origin' });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Unable to start a secure session.');
    csrfToken = data.csrfToken;
  }

  async function api(url, options = {}) {
    const method = (options.method || 'GET').toUpperCase();
    const headers = new Headers(options.headers || {});
    if (options.body && !(options.body instanceof FormData)) {
      headers.set('Content-Type', 'application/json');
    }
    if (!['GET', 'HEAD', 'OPTIONS'].includes(method)) {
      if (!csrfToken) await refreshCsrf();
      headers.set('X-CSRF-Token', csrfToken);
    }
    const response = await fetch(url, {
      ...options,
      method,
      headers,
      credentials: 'same-origin'
    });
    if (response.status === 204) return null;
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || 'Unable to complete the request.');
    return data;
  }

  function showError(element, error) {
    element.textContent = error.message || 'An error occurred.';
    element.hidden = false;
  }

  function clearError(element) {
    element.textContent = '';
    element.hidden = true;
  }

  async function requireUser(role) {
    try {
      await refreshCsrf();
      const { user } = await api('/api/auth/me');
      if (role && user.role !== role) {
        window.location.replace(user.role === 'admin' ? '/admin.html' : '/client.html');
        return null;
      }
      return user;
    } catch {
      window.location.replace('/login.html');
      return null;
    }
  }

  window.App = { api, clearError, refreshCsrf, requireUser, showError };
})();
