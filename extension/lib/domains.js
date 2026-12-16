// Users opt into each exact HTTPS host, including each subdomain separately.
export function normalizeSite(input) {
  const raw = String(input ?? '').trim();
  if (!raw || /[\s*\\@]/.test(raw)) return null;
  try {
    const url = new URL(raw.includes('://') ? raw : 'https://' + raw);
    const host = url.hostname;
    if (url.protocol !== 'https:' || url.port || !host.includes('.') || host.length > 253) return null;
    return host.split('.').every(label => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label)) ? host : null;
  } catch { return null; }
}

export function parseSites(text) {
  const sites = new Set(), invalid = [];
  for (const token of String(text ?? '').split(/[\s,;]+/).filter(Boolean)) {
    const site = normalizeSite(token);
    if (site) sites.add(site);
    else invalid.push(token);
  }
  return { sites: [...sites], invalid };
}

export function hostFromUrl(url) {
  try {
    const u = new URL(url);
    return u.protocol === 'https:' && !u.port ? u.hostname : '';
  } catch { return ''; }
}

export const matchesAny = (host, sites) => !!host && Array.isArray(sites) && sites.includes(host);
export const originPatterns = sites => [...new Set(sites.filter(s => normalizeSite(s) === s).map(s => 'https://' + s + '/*'))];
