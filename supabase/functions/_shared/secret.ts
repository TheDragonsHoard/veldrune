/*
  Comparing a header's secret with the one in Vault, without leaking how much
  of it matched (a plain === tells an attacker where the first wrong byte is).
  Shared by find-deals, garden-check and send-push, which are called only by
  the database with their own secret.
*/

export function sameSecret(a: string, b: string): boolean {
    const x = new TextEncoder().encode(a);
    const y = new TextEncoder().encode(b);
    let diff = x.length ^ y.length;
    for (let i = 0; i < Math.max(x.length, y.length); i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
    return diff === 0;
}
