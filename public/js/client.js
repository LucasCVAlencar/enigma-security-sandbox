const thread = document.querySelector('#thread');
const messageError = document.querySelector('#message-error');
const photoError = document.querySelector('#photo-error');
const messageForm = document.querySelector('#message-form');
const gallery = document.querySelector('#gallery');

function addMessage(container, message) {
  const article = document.createElement('article');
  article.className = `message ${message.sender === 'sensitive_content' ? 'message-reply' : ''}`;
  const header = document.createElement('div');
  header.className = 'message-meta';
  const sender = document.createElement('strong');
  sender.textContent = message.sender === 'sensitive_content' ? 'Enigma' : 'You';
  const date = document.createElement('time');
  date.dateTime = message.createdAt;
  date.textContent = new Date(message.createdAt).toLocaleString('en-US');
  const body = document.createElement('p');
  body.textContent = message.body;
  header.append(sender, date);
  article.append(header, body);
  container.append(article);
}

async function loadMessages() {
  App.clearError(messageError);
  try {
    const result = await App.api('/api/messages');
    thread.replaceChildren();
    if (!result.messages.length) {
      thread.textContent = 'There are no messages yet.';
      return;
    }
    result.messages.forEach((message) => addMessage(thread, message));
  } catch (error) {
    App.showError(messageError, error);
  }
}

async function loadPhotos() {
  App.clearError(photoError);
  try {
    const result = await App.api('/api/photos');
    gallery.replaceChildren();
    if (!result.photos.length) {
      gallery.textContent = 'Gallery photos will appear here.';
      return;
    }
    for (const photo of result.photos) {
      const figure = document.createElement('figure');
      const image = document.createElement('img');
      image.src = `/api/photos/${encodeURIComponent(photo.id)}/content`;
      image.alt = 'Gallery photo';
      image.loading = 'lazy';
      figure.append(image);
      gallery.append(figure);
    }
  } catch (error) {
    App.showError(photoError, error);
  }
}

document.querySelectorAll('.tab').forEach((tab) => {
  tab.addEventListener('click', () => {
    document.querySelectorAll('.tab').forEach((item) => {
      item.classList.toggle('active', item === tab);
      item.setAttribute('aria-selected', String(item === tab));
    });
    document.querySelectorAll('.tab-panel').forEach((panel) => {
      panel.hidden = panel.id !== `panel-${tab.dataset.tab}`;
    });
    if (tab.dataset.tab === 'photos') loadPhotos();
  });
});

messageForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  App.clearError(messageError);
  const textarea = messageForm.elements.message;
  try {
    await App.api('/api/messages', {
      method: 'POST',
      body: JSON.stringify({ message: textarea.value })
    });
    textarea.value = '';
    await loadMessages();
  } catch (error) {
    App.showError(messageError, error);
  }
});

document.querySelector('#logout').addEventListener('click', async () => {
  try {
    await App.api('/api/auth/logout', { method: 'POST' });
  } finally {
    window.location.replace('/login.html');
  }
});

App.requireUser('client').then((user) => {
  if (!user) return;
  document.querySelector('#welcome').textContent = `Hello, ${user.name}`;
  loadMessages();
});
