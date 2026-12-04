/*
  Where each store keeps its own weekly ad, for the stores Veldrune can't read
  (owner, Dec 3, 2026: Walmart's API is for approved affiliates only and Aldi
  has none). Checked Dec 3, 2026. A store not listed gets a web search.
*/

export interface AdLink {
    name: string;
    url: string;
    /** A note shown under the link. */
    note?: string;
}

const KNOWN: { match: RegExp; link: AdLink }[] = [
    { match: /kroger/i, link: { name: 'Kroger', url: 'https://www.kroger.com/weeklyad', note: 'The printed ad, with digital coupons' } },
    { match: /walmart/i, link: { name: 'Walmart', url: 'https://www.walmart.com/shop/savings', note: 'Rollbacks and savings; Walmart has no grocery circular' } },
    { match: /aldi/i, link: { name: 'Aldi', url: 'https://www.aldi.us/weekly-specials/weekly-ads', note: 'Weekly ad and Aldi Finds' } },
    { match: /food\s*lion/i, link: { name: 'Food Lion', url: 'https://www.foodlion.com/weekly-specials' } },
    { match: /dollar\s*general|^dg$/i, link: { name: 'Dollar General', url: 'https://www.dollargeneral.com/deals/weekly-ads' } },
    { match: /h\.?\s*g\.?\s*hill/i, link: { name: 'H.G. Hill', url: 'https://www.hghillfoodstores.com/bi-weekly-ad', note: 'A new ad every two weeks' } },
];

/** Each store's ad page: the household's own stores first, then the rest Veldrune knows, each once. */
export function adLinks(storeNames: string[]): AdLink[] {
    const links: AdLink[] = [];
    const seen = new Set<string>();
    for (const name of storeNames) {
        const known = KNOWN.find((k) => k.match.test(name.trim()))?.link;
        const link = known ?? { name: name.trim(), url: `https://www.google.com/search?q=${encodeURIComponent(`${name.trim()} weekly ad`)}`, note: 'A web search' };
        const key = link.name.toLowerCase();
        if (!link.name || seen.has(key)) continue;
        seen.add(key);
        links.push(link);
    }
    for (const { link } of KNOWN) {
        if (seen.has(link.name.toLowerCase())) continue;
        seen.add(link.name.toLowerCase());
        links.push(link);
    }
    return links;
}
