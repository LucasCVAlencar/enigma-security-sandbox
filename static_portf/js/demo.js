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

const clientTabs = document.querySelectorAll('.tab');
if (clientTabs.length) {
  clientTabs.forEach((tab) => {
    tab.addEventListener('click', () => {
      clientTabs.forEach((item) => {
        const selected = item === tab;
        item.classList.toggle('active', selected);
        item.setAttribute('aria-selected', String(selected));
      });
      document.querySelectorAll('.tab-panel').forEach((panel) => {
        panel.hidden = panel.id !== `panel-${tab.dataset.tab}`;
      });
    });
  });

  const messageForm = document.querySelector('#message-form');
  messageForm.addEventListener('submit', (event) => {
    event.preventDefault();
    const textarea = messageForm.elements.message;
    const value = textarea.value.trim();
    if (!value) return;

    const article = document.createElement('article');
    article.className = 'message';
    const header = document.createElement('div');
    header.className = 'message-meta';
    const sender = document.createElement('strong');
    sender.textContent = 'You';
    const date = document.createElement('time');
    date.dateTime = new Date().toISOString();
    date.textContent = new Date().toLocaleString('en-US');
    const body = document.createElement('p');
    body.textContent = value;
    header.append(sender, date);
    article.append(header, body);
    document.querySelector('#thread').append(article);
    textarea.value = '';
    showDemoNotice('Demo message added to this screen only.');
  });
}

const clientFilter = document.querySelector('#client-filter');
if (clientFilter) {
  const clients = [
    { id: 'ana', name: 'Ana Example', email: 'ana@example.test', status: 'pending', messages: ['Hello! I would like to ask about available times.', 'I am interested in booking an initial session.'] },
    { id: 'luiza', name: 'Lucy Demo', email: 'luiza@example.test', status: 'active', messages: ['Thank you for the session.', 'Can we confirm the next appointment?'] },
    { id: 'carla', name: 'Carla Sample', email: 'carla@example.test', status: 'rejected', messages: ['Hello, I would like to learn about the space.'] }
  ];
  const clientList = document.querySelector('#client-list');
  const conversationList = document.querySelector('#conversation-list');
  const selectedClient = document.querySelector('#selected-client');
  const decisionActions = document.querySelector('#decision-actions');
  const replyForm = document.querySelector('#reply-form');
  const thread = document.querySelector('#thread');
  let selected = null;

  function renderThread(client) {
    thread.replaceChildren();
    client.messages.forEach((message, index) => {
      const article = document.createElement('article');
      article.className = `message ${index === 1 && client.status === 'active' ? 'message-reply' : ''}`;
      const header = document.createElement('div');
      header.className = 'message-meta';
      const sender = document.createElement('strong');
      sender.textContent = index === 1 && client.status === 'active' ? 'You' : 'Client';
      const date = document.createElement('time');
      date.dateTime = '2026-12-10';
      date.textContent = index === 1 ? '12/10/2026' : '12/09/2026';
      const body = document.createElement('p');
      body.textContent = message;
      header.append(sender, date);
      article.append(header, body);
      thread.append(article);
    });
  }

  function openConversation(client) {
    selected = client;
    selectedClient.textContent = `${client.name} · ${client.email}`;
    decisionActions.hidden = client.status !== 'pending';
    replyForm.hidden = client.status !== 'active';
    renderThread(client);
  }

  function renderClients() {
    clientList.replaceChildren();
    clients.filter((client) => client.status === clientFilter.value).forEach((client) => {
      const button = document.createElement('button');
      button.className = 'list-item';
      button.type = 'button';
      button.textContent = `${client.name} · ${client.email}`;
      button.addEventListener('click', () => openConversation(client));
      clientList.append(button);
    });
    if (!clientList.childElementCount) clientList.textContent = 'No accounts in this list.';
  }

  function renderConversations() {
    conversationList.replaceChildren();
    clients.forEach((client) => {
      const button = document.createElement('button');
      button.className = 'list-item';
      button.type = 'button';
      const messageLabel = client.messages.length === 1 ? 'message' : 'messages';
      button.textContent = `${client.name} · ${client.messages.length} ${messageLabel}`;
      button.addEventListener('click', () => openConversation(client));
      conversationList.append(button);
    });
  }

  clientFilter.addEventListener('change', renderClients);
  document.querySelector('#approve').addEventListener('click', () => {
    if (!selected) return;
    selected.status = 'active';
    renderClients();
    openConversation(selected);
    showDemoNotice('Approval simulated; nothing was saved.');
  });
  document.querySelector('#reject').addEventListener('click', () => {
    if (!selected) return;
    selected.status = 'rejected';
    renderClients();
    openConversation(selected);
    showDemoNotice('Rejection simulated; nothing was saved.');
  });
  replyForm.addEventListener('submit', (event) => {
    event.preventDefault();
    const textarea = replyForm.elements.reply;
    const value = textarea.value.trim();
    if (!value || !selected) return;
    selected.messages.push(value);
    textarea.value = '';
    renderThread(selected);
    showDemoNotice('Demo reply added to this screen only.');
  });

  document.querySelector('#photo-form').addEventListener('submit', (event) => {
    event.preventDefault();
    event.currentTarget.reset();
    showDemoNotice('Demo upload: no photo was submitted.');
  });
  document.querySelector('#photo-list').addEventListener('click', (event) => {
    const removeButton = event.target.closest('[data-remove-photo]');
    if (!removeButton) return;
    removeButton.closest('figure').remove();
    showDemoNotice('Removal simulated on this screen.');
  });

  renderClients();
  renderConversations();
  openConversation(clients[0]);
}
