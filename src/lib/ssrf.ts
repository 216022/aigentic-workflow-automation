import dns from 'node:dns/promises';
import net from 'node:net';

function isPrivateOrReservedIpv4(ip: string): boolean {
  const parts = ip.split('.').map(Number);
  if (parts.length !== 4 || parts.some((p) => Number.isNaN(p) || p < 0 || p > 255)) {
    return true;
  }
  const [a, b] = parts;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  if (a >= 224) return true;
  return false;
}

function isPrivateOrReservedIpv6(ip: string): boolean {
  const norm = ip.toLowerCase();
  if (norm === '::' || norm === '::1') return true;
  if (norm.startsWith('fc') || norm.startsWith('fd')) return true;
  if (norm.startsWith('fe8') || norm.startsWith('fe9') || norm.startsWith('fea') || norm.startsWith('feb')) {
    return true;
  }
  if (norm.startsWith('::ffff:')) {
    return isPrivateOrReservedIpv4(norm.slice(7));
  }
  return false;
}

export async function assertSafeExternalUrl(rawUrl: string): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error('Invalid URL format.');
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('Only HTTP and HTTPS protocols are permitted.');
  }

  const host = parsed.hostname.toLowerCase();
  if (!host || host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')) {
    throw new Error('Requests to local or internal hostnames are blocked.');
  }

  if (host === 'metadata.google.internal' || host === '169.254.169.254') {
    throw new Error('Requests to cloud metadata endpoints are blocked.');
  }

  if (net.isIPv4(host)) {
    if (isPrivateOrReservedIpv4(host)) {
      throw new Error('Requests to private or loopback IP addresses are blocked.');
    }
    return parsed;
  }

  if (net.isIPv6(host)) {
    if (isPrivateOrReservedIpv6(host)) {
      throw new Error('Requests to private or loopback IPv6 addresses are blocked.');
    }
    return parsed;
  }

  try {
    const records = await dns.lookup(host, { all: true });
    if (!records.length) {
      throw new Error('Hostname could not be resolved.');
    }
    for (const rec of records) {
      if (rec.family === 4 && isPrivateOrReservedIpv4(rec.address)) {
        throw new Error('Resolved destination IP is in a restricted private range.');
      }
      if (rec.family === 6 && isPrivateOrReservedIpv6(rec.address)) {
        throw new Error('Resolved destination IPv6 is in a restricted private range.');
      }
    }
  } catch (err) {
    if (err instanceof Error && err.message.includes('restricted')) {
      throw err;
    }
    throw new Error('Unable to safely verify destination host.');
  }

  return parsed;
}
