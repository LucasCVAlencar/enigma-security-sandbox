const test = require('node:test');
const assert = require('node:assert/strict');
const argon2 = require('argon2');
const { deriveLoginPassword, hashLoginPassword } = require('../src/security/password');

test('stored login hash verifies the browser-derived password', async () => {
  const password = 'usertestspassword';
  const email = 'User@Test.com';
  const derivedPassword = await deriveLoginPassword(password, email);
  const storedPasswordHash = await hashLoginPassword(password, email);

  assert.equal(await argon2.verify(storedPasswordHash, derivedPassword), true);
  assert.equal(await argon2.verify(storedPasswordHash, password), false);
  assert.notEqual(derivedPassword, await deriveLoginPassword(password, 'other@test.com'));
});
