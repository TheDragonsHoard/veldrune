import { ExternalLinkIcon } from '../../../components/icons';
import { Spinner } from '../../../components/ui';
import { botanicalName, gbifLink, inatLink, italicRank, powoLink, rankLabel, RANK_ORDER, type TaxonRankName } from './plantTaxa';
import { useGbifName } from './plantTaxaApi';

interface Props {
    classification: TaxonRankName[];
    /** The name as written by botanists, for GBIF and Kew. */
    name: string;
    inatId?: number | null;
    /** Already known (saved on a houseplant); otherwise GBIF is asked. */
    authorship?: string | null;
    gbifKey?: number | null;
}

/**
 * A plant's full classification, kingdom to subspecies or variety, with the
 * name's author and whether it's the accepted name (GBIF), and links to
 * iNaturalist, GBIF and Kew's Plants of the World Online.
 */
export function TaxonLadder({ classification, name, inatId, authorship, gbifKey }: Props) {
    const needGbif = authorship === undefined || gbifKey === undefined;
    const gbif = useGbifName(needGbif ? name : null);
    const author = authorship ?? gbif.data?.authorship ?? null;
    const key = gbifKey ?? gbif.data?.key ?? null;
    const rows = [...classification].sort((a, b) => {
        const ra = RANK_ORDER.indexOf(a.rank);
        const rb = RANK_ORDER.indexOf(b.rank);
        return (ra < 0 ? 99 : ra) - (rb < 0 ? 99 : rb);
    });

    return (
        <div className="taxon-ladder">
            <dl className="taxon-ladder__ranks">
                {rows.map((r, i) => (
                    <div key={`${r.rank}-${r.name}`} className="taxon-ladder__row" style={{ ['--depth' as string]: Math.min(i, 12) }}>
                        <dt>{rankLabel(r.rank)}</dt>
                        <dd>{italicRank(r.rank) ? <i>{botanicalName(r.name, r.rank)}</i> : r.name}</dd>
                    </div>
                ))}
            </dl>
            <p className="taxon-ladder__author">
                {needGbif && gbif.loading ? (
                    <Spinner size="sm" />
                ) : author ? (
                    <>
                        Named by {author}
                        {gbif.data && gbif.data.status !== 'accepted' && (
                            <>
                                {' '}
                                · GBIF lists it as a {gbif.data.status}
                                {gbif.data.acceptedName ? ` of ${gbif.data.acceptedName}` : ''}
                            </>
                        )}
                    </>
                ) : null}
            </p>
            <p className="taxon-ladder__links">
                {inatId ? (
                    <a className="link" href={inatLink(inatId)} target="_blank" rel="noreferrer">
                        iNaturalist <ExternalLinkIcon />
                    </a>
                ) : null}
                {key ? (
                    <a className="link" href={gbifLink(key)} target="_blank" rel="noreferrer">
                        GBIF.org <ExternalLinkIcon />
                    </a>
                ) : null}
                <a className="link" href={powoLink(name)} target="_blank" rel="noreferrer">
                    Plants of the World Online <ExternalLinkIcon />
                </a>
            </p>
        </div>
    );
}
