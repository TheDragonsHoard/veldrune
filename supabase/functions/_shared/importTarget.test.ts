import { describe, expect, it } from 'vitest';
import { isAddressLiteral, isPrivateAddress, isPrivateName, parseTarget } from './importTarget';

describe('addresses import-recipe refuses to reach', () => {
    it.each([
        '0.0.0.0',
        '10.1.2.3',
        '127.0.0.1',
        '100.64.0.1',
        '169.254.169.254',
        '172.16.0.1',
        '172.31.255.255',
        '192.168.1.1',
        '224.0.0.1',
        '::1',
        'fc00::1',
        'fd12:3456::1',
        'fe80::1',
        '::ffff:127.0.0.1',
        '::ffff:10.0.0.1',
    ])('%s is private', (host) => {
        expect(isPrivateAddress(host)).toBe(true);
    });

    it.each(['8.8.8.8', '1.1.1.1', '2606:4700:4700::1111', '::ffff:8.8.8.8'])(
        '%s is public',
        (host) => {
            expect(isPrivateAddress(host)).toBe(false);
        },
    );

    it('treats a name as a name, not an address', () => {
        expect(isPrivateAddress('fcorp.com')).toBe(false);
        expect(isPrivateAddress('example.com')).toBe(false);
    });

    it.each(['localhost', 'printer.local', 'nas.internal', 'intranet', 'gateway.localdomain'])(
        '%s is a private name',
        (host) => {
            expect(isPrivateName(host)).toBe(true);
        },
    );

    it.each(['example.com', 'www.allrecipes.com'])('%s is a public name', (host) => {
        expect(isPrivateName(host)).toBe(false);
    });

    it('knows an address literal from a name', () => {
        expect(isAddressLiteral('8.8.8.8')).toBe(true);
        expect(isAddressLiteral('[::1]')).toBe(true);
        expect(isAddressLiteral('example.com')).toBe(false);
    });
});

describe('links import-recipe opens', () => {
    it('accepts a public recipe page', () => {
        expect(parseTarget(' https://example.com/best-cake ')?.href).toBe(
            'https://example.com/best-cake',
        );
    });

    it.each([
        'javascript:alert(1)',
        'file:///etc/passwd',
        'ftp://example.com/recipe',
        'https://user:pass@example.com/recipe',
        'http://localhost:8080/recipe',
        'http://127.0.0.1/recipe',
        'http://10.0.0.5/recipe',
        'http://[::1]/recipe',
        'https://intranet/recipe',
    ])('refuses %s', (raw) => {
        expect(parseTarget(raw)).toBeNull();
    });
});
