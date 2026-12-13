/**
 * Our server POSTs to whatever endpoint a browser registers, so only real push services are allowed
 * (otherwise a crafted "subscription" could aim our server at internal addresses).
 */
const PUSH_HOSTS = [/^fcm\.googleapis\.com$/, /^android\.googleapis\.com$/, /^([a-z0-9-]+\.)*push\.apple\.com$/, /^updates\.push\.services\.mozilla\.com$/, /^([a-z0-9-]+\.)*notify\.windows\.com$/];

export function isAllowedPushEndpoint(raw: string): boolean {
  try {
    const u = new URL(raw);
    return u.protocol === "https:" && !u.port && !u.username && raw.length <= 1000 && PUSH_HOSTS.some((h) => h.test(u.hostname));
  } catch {
    return false;
  }
}
