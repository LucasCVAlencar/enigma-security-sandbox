(() => {
  const saltPrefix = 'sensitive_content:v1:';

  function normalizeEmail(email) {
    return email.normalize('NFKC').trim().toLowerCase();
  }

  async function derivePassword(password, email) {
    const salt = `${saltPrefix}${normalizeEmail(email)}`;
    const result = await window.argon2.hash({
      pass: password,
      salt,
      type: window.argon2.ArgonType.Argon2id,
      time: 2,
      mem: 19456,
      hashLen: 32,
      parallelism: 1
    });
    return result.hashHex;
  }

  window.App.derivePassword = derivePassword;
})();
