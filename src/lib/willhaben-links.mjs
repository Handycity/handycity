const destinations = {
  shop: ['https://www.willhaben.at', /^\/iad\/shop\/[^/]+\/?$/],
  listing: ['https://www.willhaben.at', /^\/iad\/kaufen-und-verkaufen\/d\/[^/]+\/?$/],
  image: ['https://cache.willhaben.at', /^\/mmo\/.+/]
};

export function isWillhabenUrl(value, kind) {
  if (typeof value !== 'string' || !value.startsWith('https://') || /[\s\\]/.test(value)) return false;
  const url = URL.parse(value);
  const [origin, path] = destinations[kind];
  return Boolean(url && !url.username && !url.password && url.origin === origin && path.test(url.pathname));
}
