import test from 'node:test';
import assert from 'node:assert/strict';
import {
  mapAuthErrorCode,
  validateDisplayName,
  validateLoginInput,
  validateRegisterInput,
} from './authValidation';

test('validates display names with length bounds', () => {
  assert.ok(validateDisplayName(''));
  assert.ok(validateDisplayName('A'));
  assert.equal(validateDisplayName('Isha Alan'), undefined);
});

test('validates registration form fields and password confirmation', () => {
  const invalid = validateRegisterInput({
    name: ' ',
    email: 'not-an-email',
    password: 'short',
    confirmPassword: 'different',
  });
  assert.equal(invalid.valid, false);
  assert.ok(invalid.errors.name);
  assert.ok(invalid.errors.email);
  assert.ok(invalid.errors.password);
  assert.ok(invalid.errors.confirmPassword);

  const valid = validateRegisterInput({
    name: 'Isha Alan',
    email: 'isha@example.com',
    password: 'Password123',
    confirmPassword: 'Password123',
  });
  assert.equal(valid.valid, true);
  assert.deepEqual(valid.errors, {});
});

test('validates login input fields cleanly', () => {
  const invalid = validateLoginInput({ email: '', password: '' });
  assert.equal(invalid.valid, false);
  assert.ok(invalid.errors.email);
  assert.ok(invalid.errors.password);

  const valid = validateLoginInput({ email: 'isha@example.com', password: 'Password123' });
  assert.equal(valid.valid, true);
});

test('maps Firebase Auth error codes to clear user-facing messages', () => {
  assert.match(
    mapAuthErrorCode({ code: 'auth/email-already-in-use' }),
    /already exists/i,
  );
  assert.match(
    mapAuthErrorCode({ code: 'auth/invalid-credential' }),
    /Invalid email or password/i,
  );
  assert.match(
    mapAuthErrorCode({ code: 'auth/operation-not-allowed' }),
    /Firebase Console/i,
  );
});
