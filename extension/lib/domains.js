// Website <-> account matching for auto-fill.
// An account is linked to one or more registrable domains such as "github.com".
// "github.com" matches github.com and every subdomain (gist.github.com), never "evilgithub.com".

// Shared hosting / multi-part suffixes. Linking an account to one of these would
// match every customer of that provider, so they are rejected.
const PUBLIC_SUFFIXES = new Set([
  'co.uk', 'org.uk', 'ac.uk', 'gov.uk', 'me.uk', 'com.au', 'net.au', 'org.au', 'co.nz', 'co.jp', 'ne.jp', 'co.in',
  'co.za', 'com.br', 'com.cn', 'com.tr', 'com.mx', 'com.ar', 'com.sg', 'com.hk', 'co.kr', 'co.il',
  'github.io', 'gitlab.io', 'netlify.app', 'vercel.app', 'herokuapp.com', 'pages.dev', 'workers.dev', 'web.app',
  'firebaseapp.com', 'blogspot.com', 'wordpress.com', 'azurewebsites.net', 'cloudfront.net', 'amazonaws.com',
  'appspot.com', 'onrender.com', 'fly.dev', 'glitch.me', 'repl.co',
]);

const IPV4 = /^\d{1,3}(\.\d{1,3}){3}$/;
export const isIp = (host) => IPV4.test(host);

/** "https://www.GitHub.com:443/login" -> "github.com". Returns null if it is not a usable domain. */
export function normalizeSite(input) {
  let s = String(input ?? '').trim().toLowerCase();
  if (!s) return null;
  s = s.replace(/^((?:[a-z][a-z0-9+.-]*:)?\/\/)?\*\./, '$1'); // "*.example.com" / "https://*.example.com"
  if (!/^[a-z][a-z0-9+.-]*:\/\//.test(s)) s = 'https://' + s;
  let host;
  try {
    const u = new URL(s);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
    host = u.hostname;
  } catch { return null; }
  host = host.replace(/\.$/, '').replace(/^www\./, '');
  if (!/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(host)) return null;
  if (host.split('.').some((l) => !l || l.startsWith('-') || l.endsWith('-'))) return null;
  if (PUBLIC_SUFFIXES.has(host)) return null;
  return host;
}

/** Parses "github.com, gist.github.com https://x.com/login" -> { sites, invalid }. */
export function parseSites(text) {
  const sites = [];
  const invalid = [];
  for (const tok of String(text ?? '').split(/[\s,;]+/).filter(Boolean)) {
    const n = normalizeSite(tok);
    if (!n) invalid.push(tok);
    else if (!sites.includes(n)) sites.push(n);
  }
  return { sites, invalid };
}

export function hostFromUrl(url) {
  try {
    const u = new URL(url);
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.hostname.toLowerCase().replace(/\.$/, '') : '';
  } catch { return ''; }
}

export function matchesSite(hostname, site) {
  const h = String(hostname || '').toLowerCase().replace(/\.$/, '');
  if (!h || !site) return false;
  return h === site || (!isIp(site) && h.endsWith('.' + site));
}

export const matchesAny = (hostname, sites) => Array.isArray(sites) && sites.some((s) => matchesSite(hostname, s));

/** Chrome match patterns (https only) for a list of sites. "*.x.com" also covers x.com itself. */
export function originPatterns(sites) {
  return [...new Set((sites || []).map((s) => (isIp(s) ? `https://${s}/*` : `https://*.${s}/*`)))];
}

// Well-known services, used only as a *suggestion* when you add an account.
const KNOWN = {
  github: 'github.com', gitlab: 'gitlab.com', google: 'google.com', microsoft: 'microsoft.com', amazon: 'amazon.com',
  aws: 'aws.amazon.com', dropbox: 'dropbox.com', cloudflare: 'cloudflare.com', digitalocean: 'digitalocean.com',
  facebook: 'facebook.com', meta: 'facebook.com', instagram: 'instagram.com', twitter: 'x.com', x: 'x.com',
  discord: 'discord.com', reddit: 'reddit.com', slack: 'slack.com', stripe: 'stripe.com', paypal: 'paypal.com',
  binance: 'binance.com', coinbase: 'coinbase.com', kraken: 'kraken.com', openai: 'openai.com', npm: 'npmjs.com',
  npmjs: 'npmjs.com', atlassian: 'atlassian.com', bitbucket: 'bitbucket.org', linkedin: 'linkedin.com',
  apple: 'apple.com', proton: 'proton.me', protonmail: 'proton.me', okta: 'okta.com', zoom: 'zoom.us',
  twitch: 'twitch.tv', steam: 'steampowered.com', epicgames: 'epicgames.com', ovh: 'ovh.com', hetzner: 'hetzner.com',
  namecheap: 'namecheap.com', godaddy: 'godaddy.com', heroku: 'heroku.com', vercel: 'vercel.com', netlify: 'netlify.com',
  mailchimp: 'mailchimp.com', notion: 'notion.so', figma: 'figma.com', bitwarden: 'bitwarden.com', pypi: 'pypi.org',
  docker: 'docker.com', dockerhub: 'docker.com', telegram: 'telegram.org', tiktok: 'tiktok.com', shopify: 'shopify.com',
};

export function guessDomain(issuer) {
  const key = String(issuer || '').toLowerCase().replace(/[^a-z0-9]+/g, '');
  return KNOWN[key] || '';
}
