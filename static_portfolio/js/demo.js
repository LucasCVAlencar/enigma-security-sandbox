function showDemoNotice(message) {
  const notice = document.querySelector('#demo-notice');
  if (!notice) return;
  notice.textContent = message;
  notice.hidden = false;
}

for (const formId of ['login-form', 'register-form']) {
  const form = document.querySelector(`#${formId}`);
  if (!form) continue;
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    showDemoNotice('Static demo: no data was submitted.');
    if (formId === 'register-form') form.reset();
  });
}
