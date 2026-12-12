CREATE TABLE users (
    id UUID PRIMARY KEY,
    role TEXT NOT NULL DEFAULT 'client'
        CHECK (role IN ('client', 'admin')),

    -- HMAC of normalized email supports equality lookup without plaintext email.
    email_hmac BYTEA NOT NULL UNIQUE
        CHECK (octet_length(email_hmac) = 32),
    email_ciphertext BYTEA NOT NULL,
    email_nonce BYTEA NOT NULL CHECK (octet_length(email_nonce) = 12),
    email_auth_tag BYTEA NOT NULL CHECK (octet_length(email_auth_tag) = 16),
    email_key_version SMALLINT NOT NULL DEFAULT 1 CHECK (email_key_version > 0),

    name_ciphertext BYTEA NOT NULL,
    name_nonce BYTEA NOT NULL CHECK (octet_length(name_nonce) = 12),
    name_auth_tag BYTEA NOT NULL CHECK (octet_length(name_auth_tag) = 16),
    name_key_version SMALLINT NOT NULL DEFAULT 1 CHECK (name_key_version > 0),

    password_hash TEXT NOT NULL,
    email_verified_at TIMESTAMPTZ,
    approval_status TEXT NOT NULL DEFAULT 'pending'
        CHECK (approval_status IN ('pending', 'approved', 'rejected')),
    decision_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),

    CHECK (
        role = 'client'
        OR (
            role = 'admin'
            AND email_verified_at IS NOT NULL
            AND approval_status = 'approved'
        )
    )
);

CREATE UNIQUE INDEX users_single_admin
    ON users (role)
    WHERE role = 'admin';

CREATE INDEX users_client_approval
    ON users (approval_status, created_at)
    WHERE role = 'client';

CREATE TABLE sessions (
    id UUID PRIMARY KEY,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token_hash BYTEA NOT NULL UNIQUE
        CHECK (octet_length(token_hash) = 32),
    csrf_token_hash BYTEA NOT NULL
        CHECK (octet_length(csrf_token_hash) = 32),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    expires_at TIMESTAMPTZ NOT NULL,
    revoked_at TIMESTAMPTZ,
    CHECK (expires_at > created_at)
);

CREATE INDEX sessions_user_expiry
    ON sessions (user_id, expires_at);

CREATE TABLE messages (
    id UUID PRIMARY KEY,
    client_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    sender_id UUID NOT NULL REFERENCES users(id),
    body_ciphertext BYTEA NOT NULL,
    body_nonce BYTEA NOT NULL CHECK (octet_length(body_nonce) = 12),
    body_auth_tag BYTEA NOT NULL CHECK (octet_length(body_auth_tag) = 16),
    body_key_version SMALLINT NOT NULL DEFAULT 1 CHECK (body_key_version > 0),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX messages_client_history
    ON messages (client_id, created_at, id);

CREATE TABLE photos (
    id UUID PRIMARY KEY,
    storage_key TEXT NOT NULL UNIQUE,
    mime_type TEXT NOT NULL
        CHECK (mime_type IN ('image/jpeg', 'image/png', 'image/webp')),
    size_bytes INTEGER NOT NULL
        CHECK (size_bytes > 0 AND size_bytes <= 10485760),
    uploaded_by UUID NOT NULL REFERENCES users(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE verification_tokens (
    id UUID PRIMARY KEY,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token_hash BYTEA NOT NULL UNIQUE
        CHECK (octet_length(token_hash) = 32),
    expires_at TIMESTAMPTZ NOT NULL,
    consumed_at TIMESTAMPTZ,
    invalidated_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CHECK (expires_at > created_at)
);

CREATE INDEX verification_tokens_user
    ON verification_tokens (user_id, expires_at);

-- Payloads contain recipients, verification links or message text and are encrypted.
CREATE TABLE email_outbox (
    id UUID PRIMARY KEY,
    recipient_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    event_type TEXT NOT NULL CHECK (
        event_type IN (
            'verification',
            'admin_new_request',
            'approval_decision',
            'new_message'
        )
    ),
    payload_ciphertext BYTEA NOT NULL,
    payload_nonce BYTEA NOT NULL CHECK (octet_length(payload_nonce) = 12),
    payload_auth_tag BYTEA NOT NULL CHECK (octet_length(payload_auth_tag) = 16),
    payload_key_version SMALLINT NOT NULL DEFAULT 1
        CHECK (payload_key_version > 0),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    available_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    sent_at TIMESTAMPTZ,
    attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0)
);

CREATE INDEX email_outbox_pending
    ON email_outbox (available_at, created_at)
    WHERE sent_at IS NULL;
