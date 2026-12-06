/**
 * The link and address rules import-recipe follows before fetching a page.
 * Kept free of Deno-only code so the shared tests can cover them; the DNS
 * lookup itself stays in the function, which runs it just before connecting.
 */

const IPV4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/;

/**
 * The IPv4 address inside an IPv4-mapped IPv6 address, or null. Browsers write
 * [::ffff:127.0.0.1] as [::ffff:7f00:1] once the URL is parsed, so the hex
 * form has to be read too, not just the dotted one.
 */
function mappedIpv4(rest: string): string | null {
    if (IPV4.test(rest)) return rest;
    const hex = rest.match(/^([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);
    if (!hex) return null;
    const value = (Number.parseInt(hex[1], 16) << 16) | Number.parseInt(hex[2], 16);
    return [value >>> 24, (value >>> 16) & 255, (value >>> 8) & 255, value & 255].join('.');
}

/** An address in the link, rather than a name to look up. */
export function isAddressLiteral(hostname: string): boolean {
    const host = hostname.toLowerCase().replace(/^\[|\]$/g, '');
    return IPV4.test(host) || host.includes(':');
}

/** Blocks an IP address that points at this server or the local network. */
export function isPrivateAddress(hostname: string): boolean {
    const host = hostname.toLowerCase().replace(/^\[|\]$/g, '');
    const v4 = host.match(IPV4);

    if (v4) {
        const a = Number(v4[1]);
        const b = Number(v4[2]);
        return (
            a === 0 ||
            a === 10 ||
            a === 127 ||
            (a === 100 && b >= 64 && b <= 127) ||
            (a === 169 && b === 254) ||
            (a === 172 && b >= 16 && b <= 31) ||
            (a === 192 && b === 168) ||
            a >= 224
        );
    }

    // A name is not an address; its private answers are checked after lookup
    if (!host.includes(':')) return false;

    // An IPv4 address written inside IPv6, such as ::ffff:127.0.0.1
    // (the browser writes it ::ffff:7f00:1) or ::ffff:0:0
    if (host.startsWith('::ffff:')) {
        const mapped = mappedIpv4(host.slice(7));
        // An address that can't be read could still point somewhere private
        return mapped === null ? true : isPrivateAddress(mapped);
    }

    return (
        host === '::' ||
        host === '::1' ||
        host.startsWith('fc') ||
        host.startsWith('fd') ||
        host.startsWith('fe80')
    );
}

/** Blocks names that only resolve inside a private network. */
export function isPrivateName(hostname: string): boolean {
    const host = hostname.toLowerCase().replace(/^\[|\]$/g, '');
    return (
        host === 'localhost' ||
        /\.(localhost|local|internal|localdomain)$/.test(host) ||
        // Single-word hostnames like "intranet" only resolve on private networks
        (!host.includes('.') && !host.includes(':'))
    );
}

/** The link to open, or null when it points somewhere Veldrune won't go. */
export function parseTarget(raw: string): URL | null {
    let url: URL;
    try {
        url = new URL(raw.trim());
    } catch {
        return null;
    }
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
    if (url.username || url.password) return null;
    if (isPrivateAddress(url.hostname) || isPrivateName(url.hostname)) return null;
    return url;
}
