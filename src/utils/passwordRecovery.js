export function isPasswordRecoveryUrl(href = window.location.href) {
  const url = new URL(href);
  const hashParams = new URLSearchParams(url.hash.replace(/^#/, ''));
  const searchParams = url.searchParams;
  return hashParams.get('type') === 'recovery' ||
    searchParams.get('type') === 'recovery' ||
    hashParams.has('access_token') ||
    searchParams.has('password_recovery');
}

export function hasVerifiedPasswordRecoveryLink(href = window.location.href) {
  const url = new URL(href);
  const hashParams = new URLSearchParams(url.hash.replace(/^#/, ''));
  const searchParams = url.searchParams;
  return hashParams.get('type') === 'recovery' ||
    searchParams.get('type') === 'recovery' ||
    hashParams.has('access_token') ||
    (searchParams.has('password_recovery') && searchParams.has('code'));
}

export function isValidPasswordRecoveryCode(code) {
  return /^\d{6,10}$/.test(String(code));
}
