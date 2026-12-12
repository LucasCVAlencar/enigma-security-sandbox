const errorBox = document.querySelector('#error');
const clientList = document.querySelector('#client-list');
const conversationList = document.querySelector('#conversation-list');
const thread = document.querySelector('#thread');
const replyForm = document.querySelector('#reply-form');
const selectedClient = document.querySelector('#selected-client');
const decisionActions = document.querySelector('#decision-actions');
const photoList = document.querySelector('#photo-list');
let selected = null;

function appendMessage(message) {
  const article = document.createElement('article');
  article.className = `message ${message.sender === 'sensitive_content' ? 'message-reply' : ''}`;
  const header = document.createElement('div');
  header.className = 'message-meta';
  const sender = document.createElement('strong');
  sender.textContent = message.sender === 'sensitive_content' ? 'You' : 'Client';
  const date = document.createElement('time');
  date.dateTime = message.createdAt;
  date.textContent = new Date(message.createdAt).toLocaleString('en-US');
  const body = document.createElement('p');
  body.textContent = message.body;
  header.append(sender, date);
  article.append(header, body);
  thread.append(article);
}

async function loadClients() {
  const status = document.querySelector('#client-filter').value;
  const result = await App.api(`/api/admin/clients?status=${encodeURIComponent(status)}`);
  clientList.replaceChildren();
  if (!result.clients.length) {
    clientList.textContent = 'No accounts in this list.';
    return;
  }
  for (const client of result.clients) {
    const button = document.createElement('button');
    button.className = 'list-item';
    button.type = 'button';
    button.textContent = `${client.name} · ${client.email}`;
    button.addEventListener('click', () => openConversation(client));
    clientList.append(button);
  }
}

async function loadConversations() {
  const result = await App.api('/api/admin/conversations');
  conversationList.replaceChildren();
  if (!result.conversations.length) {
    conversationList.textContent = 'Nenhuma conversa.';
    return;
  }
  for (const conversation of result.conversations) {
    const button = document.createElement('button');
    button.className = 'list-item';
    button.type = 'button';
    const messageLabel = conversation.messageCount === 1 ? 'message' : 'messages';
    button.textContent = `${conversation.name} · ${conversation.messageCount} ${messageLabel}`;
    button.addEventListener('click', () => openConversation(conversation));
    conversationList.append(button);
  }
}

async function openConversation(client) {
  selected = client;
  selectedClient.textContent = client.name || 'Conversation';
  App.clearError(errorBox);
  const status = client.approvalStatus || client.approval_status;
  decisionActions.hidden = status !== 'pending';
  replyForm.hidden = status !== 'approved';
  try {
    const result = await App.api(`/api/admin/clients/${encodeURIComponent(client.id || client.clientId)}/messages`);
    thread.replaceChildren();
    result.messages.forEach(appendMessage);
    if (!result.messages.length) thread.textContent = 'There are no messages yet.';
  } catch (error) {
    App.showError(errorBox, error);
  }
}

async function decide(decision) {
  if (!selected) return;
  try {
    await App.api(`/api/admin/clients/${encodeURIComponent(selected.id || selected.clientId)}/decision`, {
      method: 'POST',
      body: JSON.stringify({ decision })
    });
    await loadClients();
    await loadConversations();
    await openConversation({ ...selected, approvalStatus: decision });
  } catch (error) {
    App.showError(errorBox, error);
  }
}

document.querySelector('#client-filter').addEventListener('change', () => {
  loadClients().catch((error) => App.showError(errorBox, error));
});
document.querySelector('#approve').addEventListener('click', () => decide('approved'));
document.querySelector('#reject').addEventListener('click', () => decide('rejected'));

replyForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (!selected) return;
  const textarea = replyForm.elements.reply;
  try {
    await App.api(`/api/admin/clients/${encodeURIComponent(selected.id || selected.clientId)}/messages`, {
      method: 'POST',
      body: JSON.stringify({ message: textarea.value })
    });
    textarea.value = '';
    await openConversation(selected);
  } catch (error) {
    App.showError(errorBox, error);
  }
});

async function loadPhotos() {
  const result = await App.api('/api/photos');
  photoList.replaceChildren();
  for (const photo of result.photos) {
    const figure = document.createElement('figure');
    const image = document.createElement('img');
    image.src = `/api/photos/${encodeURIComponent(photo.id)}/content`;
    image.alt = 'Gallery photo';
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'button button-secondary';
    remove.textContent = 'Remover';
    remove.addEventListener('click', async () => {
      try {
        await App.api(`/api/photos/${encodeURIComponent(photo.id)}`, { method: 'DELETE' });
        await loadPhotos();
      } catch (error) {
        App.showError(errorBox, error);
      }
    });
    figure.append(image, remove);
    photoList.append(figure);
  }
}

document.querySelector('#photo-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const file = document.querySelector('#photo').files[0];
  if (!file) return;
  const body = new FormData();
  body.append('photo', file);
  try {
    await App.api('/api/photos', { method: 'POST', body });
    event.currentTarget.reset();
    await loadPhotos();
  } catch (error) {
    App.showError(errorBox, error);
  }
});

document.querySelector('#logout').addEventListener('click', async () => {
  try {
    await App.api('/api/auth/logout', { method: 'POST' });
  } finally {
    window.location.replace('/login.html');
  }
});

App.requireUser('admin').then((user) => {
  if (!user) return;
  document.querySelector('#welcome').textContent = `Hello, ${user.name}`;
  Promise.all([loadClients(), loadConversations(), loadPhotos()])
    .catch((error) => App.showError(errorBox, error));
});
