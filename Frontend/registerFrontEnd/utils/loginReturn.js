export function loginReturn(state) {
  const from = state?.from;
  if (!from || typeof from.pathname !== 'string' || !from.pathname.startsWith('/') || from.pathname.startsWith('//') || from.pathname.includes('\\') || ['/login','/sign-up'].includes(from.pathname)) return '/account';
  return { pathname: from.pathname, search: typeof from.search === 'string' ? from.search : '', hash: typeof from.hash === 'string' ? from.hash : '' };
}
