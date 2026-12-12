function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (character) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  })[character]);
}

function messageHtml(value) {
  return escapeHtml(value).replace(/\r?\n/g, '<br>');
}

function renderEmail(eventType, payload) {
  if (eventType === 'verification') {
    const url = escapeHtml(payload.verificationUrl);
    return {
      subject: 'Verify your email address',
      text: `Hello, ${payload.name}. Verify your email address using this link: ${payload.verificationUrl}`,
      html: `<p>Hello, ${escapeHtml(payload.name)}.</p><p>To verify your email address and submit your request to Enigma, <a href="${url}">click here</a>.</p><p>This link expires in 24 hours and can only be used once.</p>`
    };
  }
  if (eventType === 'admin_new_request') {
    return {
      subject: 'New access request',
      text: `${payload.name} verified their email address and sent: ${payload.message}`,
      html: `<p>${escapeHtml(payload.name)} verified their email address and sent a message:</p><blockquote>${messageHtml(payload.message)}</blockquote><p><a href="${escapeHtml(payload.adminUrl)}">Open the admin dashboard</a></p>`
    };
  }
  if (eventType === 'approval_decision') {
    const approved = payload.decision === 'approved';
    return {
      subject: approved ? 'Your account has been approved' : 'An update about your account',
      text: approved
        ? 'Your account has been approved. You can now log in to your account.'
        : 'Your access request was not approved.',
      html: approved
        ? '<p>Your account has been approved. You can now log in to your account.</p>'
        : '<p>Your access request was not approved.</p>'
    };
  }
  if (eventType === 'new_message') {
    return {
      subject: 'A new message for you',
      text: `${payload.senderName}: ${payload.message}`,
      html: `<p>You received a new message from ${escapeHtml(payload.senderName)}:</p><blockquote>${messageHtml(payload.message)}</blockquote><p><a href="${escapeHtml(payload.appUrl)}">Log in to your account</a></p>`
    };
  }
  throw new Error('Unsupported email event type');
}

module.exports = { renderEmail };
