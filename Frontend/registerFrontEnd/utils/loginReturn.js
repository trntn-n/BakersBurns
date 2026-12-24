export function loginReturn(state) {
  let from = state?.from;
  if (typeof from === 'string') {
    try {
      if (!from.startsWith('/') || from.startsWith('//') || from.includes('\\')) return '/account';
      const parsed = new URL(from, 'https://bakersburns.com');
      from = { pathname: parsed.pathname, search: parsed.search, hash: parsed.hash };
    } catch { return '/account'; }
  }
  if (!from || typeof from.pathname !== 'string' || !from.pathname.startsWith('/') ||
      from.pathname.startsWith('//') || from.pathname.includes('\\') ||
      /[?#\x00-\x20]/.test(from.pathname) ||
      ['/login', '/sign-up', '/forgotpassword', '/passwordreset'].includes(from.pathname.toLowerCase().replace(/\/+$/, ''))) {
    return '/account';
  }
  return {
    pathname: from.pathname,
    search: typeof from.search === 'string' && from.search.startsWith('?') ? from.search : '',
    hash: typeof from.hash === 'string' && from.hash.startsWith('#') ? from.hash : '',
  };
}
