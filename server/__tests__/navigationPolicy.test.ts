import assert from 'node:assert/strict';
import test from 'node:test';
import {
  isAccountRoutePath,
  isPublicAuthEntryRoute,
  resolveSafeReturnPath,
  shouldRedirectFromResetPassword,
  shouldRedirectFromVerifyEmail,
} from '../../src/lib/navigationPolicy.ts';

test('navigationPolicy: account route detection matches /account and subpaths only', () => {
  assert.equal(isAccountRoutePath('/account'), true);
  assert.equal(isAccountRoutePath('/account/security'), true);
  assert.equal(isAccountRoutePath('/account/devices'), true);
  assert.equal(isAccountRoutePath('/accounting'), false);
  assert.equal(isAccountRoutePath('/signin'), false);
});

test('navigationPolicy: public auth entry routes redirect when signed in, legal and authorize stay accessible', () => {
  assert.equal(isPublicAuthEntryRoute('/signin'), true);
  assert.equal(isPublicAuthEntryRoute('/register'), true);
  assert.equal(isPublicAuthEntryRoute('/signed-out'), true);
  assert.equal(isPublicAuthEntryRoute('/forgot-password'), true);
  assert.equal(isPublicAuthEntryRoute('/recover-username'), true);
  assert.equal(isPublicAuthEntryRoute('/mfa'), true);
  assert.equal(isPublicAuthEntryRoute('/passkey'), true);
  assert.equal(isPublicAuthEntryRoute('/session-expired'), true);
  assert.equal(isPublicAuthEntryRoute('/locked'), true);

  assert.equal(isPublicAuthEntryRoute('/authorize'), false);
  assert.equal(isPublicAuthEntryRoute('/terms'), false);
  assert.equal(isPublicAuthEntryRoute('/privacy'), false);
  assert.equal(isPublicAuthEntryRoute('/acceptable-use'), false);
  assert.equal(isPublicAuthEntryRoute('/account'), false);
});

test('navigationPolicy: verify-email redirects verified users unless token or email-change flow is active', () => {
  assert.equal(
    shouldRedirectFromVerifyEmail({
      signedIn: true,
      emailVerified: true,
      hasTokenParam: false,
      isEmailChangeFlow: false,
    }),
    true
  );
  assert.equal(
    shouldRedirectFromVerifyEmail({
      signedIn: true,
      emailVerified: true,
      hasTokenParam: true,
      isEmailChangeFlow: false,
    }),
    false
  );
  assert.equal(
    shouldRedirectFromVerifyEmail({
      signedIn: true,
      emailVerified: true,
      hasTokenParam: false,
      isEmailChangeFlow: true,
    }),
    false
  );
  assert.equal(
    shouldRedirectFromVerifyEmail({
      signedIn: true,
      emailVerified: false,
      hasTokenParam: false,
      isEmailChangeFlow: false,
    }),
    false
  );
});

test('navigationPolicy: reset-password redirects signed-in users without token or expired flag', () => {
  assert.equal(
    shouldRedirectFromResetPassword({
      signedIn: true,
      hasTokenParam: false,
      isExpiredFlag: false,
    }),
    true
  );
  assert.equal(
    shouldRedirectFromResetPassword({
      signedIn: true,
      hasTokenParam: true,
      isExpiredFlag: false,
    }),
    false
  );
  assert.equal(
    shouldRedirectFromResetPassword({
      signedIn: true,
      hasTokenParam: false,
      isExpiredFlag: true,
    }),
    false
  );
});

test('navigationPolicy: resolveSafeReturnPath rejects open redirects and auth loops', () => {
  assert.equal(resolveSafeReturnPath('/account/security'), '/account/security');
  assert.equal(resolveSafeReturnPath('/authorize?app=kespend'), '/authorize?app=kespend');
  assert.equal(resolveSafeReturnPath('https://evil.example/phish'), '/account');
  assert.equal(resolveSafeReturnPath('//evil.example/phish'), '/account');
  assert.equal(resolveSafeReturnPath('/signin'), '/account');
  assert.equal(resolveSafeReturnPath('/signed-out'), '/account');
  assert.equal(resolveSafeReturnPath('/session-expired'), '/account');
  assert.equal(resolveSafeReturnPath(undefined), '/account');
});
