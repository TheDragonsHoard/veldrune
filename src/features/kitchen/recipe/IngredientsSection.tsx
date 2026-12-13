import { Button, Select } from '../../../components/ui';
import { cn } from '../../../lib/cn';
import type { MemberProfile } from '../../health/healthApi';
import { worst, type Tag } from '../../health/rules';
import { SaveVersionDialog } from '../../health/SaveVersionDialog';
import { SwapDialog } from '../../health/SwapDialog';
import { swapQuantity, type SwapOption } from '../../health/swaps';
import { ingredientFlags } from '../../health/tailor';
import type { Store } from '../../shopping/shoppingApi';
import { formatAmount } from '../cookingApi';
import type { RecipeIngredient } from '../kitchenApi';
import type { IngredientStock } from '../usePantryStock';
import { storeChoices } from '../../shopping/stores/storeMath';

/** The tag beside an ingredient: what the pantry has of it. */
function stockTag(stock: IngredientStock | undefined): { text: string; tone: string } | null {
    if (!stock) return null;
    switch (stock.status) {
        case 'enough':
        case 'have':
            return { text: 'In the pantry', tone: 'ok' };
        case 'short': {
            const unit = stock.have_unit ? ` ${stock.have_unit}` : '';
            return { text: `Only ${formatAmount(stock.have_amount ?? 0)}${unit} in the pantry`, tone: 'short' };
        }
        case 'out':
            return { text: 'Out', tone: 'out' };
        default:
            return { text: 'Not in the pantry', tone: 'none' };
    }
}

/** "5 of 8 in the pantry · 1 short · 2 to buy" */
function stockSummary(stock: Map<number, IngredientStock>): string | null {
    if (stock.size === 0) return null;
    const all = [...stock.values()];
    const onHand = all.filter((s) => s.status === 'enough' || s.status === 'have').length;
    const short = all.filter((s) => s.status === 'short').length;
    const toBuy = all.filter((s) => s.status === 'out' || s.status === 'missing').length;
    const parts = [`${onHand} of ${all.length} in the pantry`];
    if (short) parts.push(`${short} short`);
    if (toBuy) parts.push(`${toBuy} to buy`);
    return parts.join(' · ');
}

interface Props {
    ingredients: RecipeIngredient[];
    /** What the pantry has of each ingredient, by position. */
    stock: Map<number, IngredientStock>;
    ticked: number[];
    onToggleTick: (index: number) => void;
    onClearTicks: () => void;
    /** Swaps previewed on the page, by ingredient index. */
    swaps: Map<number, SwapOption>;
    onSwap: (index: number, option: SwapOption | null) => void;
    onUndoSwaps: () => void;
    versionTitle: string;
    onSaveVersion: (title: string) => Promise<void>;
    /** Who's eating, for the diet and health flags. */
    eating: MemberProfile[];
    problems: Set<Tag>;
    myPersonId: string | null;
    stores: Store[];
    storeId: string;
    onStoreChange: (storeId: string) => void;
    addingMissing: boolean;
    onAddMissing: () => void;
}

/**
 * The recipe page's ingredients: tick-offs, what the pantry has, who each one
 * is flagged for, Swap for each, the previewed swaps, and Add missing items.
 */
export function IngredientsSection(props: Props) {
    const { ingredients, stock, ticked, swaps, eating } = props;
    const summary = stockSummary(stock);

    return (
        <section className="folio__ingredients" aria-label="Ingredients">
            <div className="folio__section-head">
                <h3 className="section-title">Ingredients</h3>
                {summary && <span className="folio__stock-summary">{summary}</span>}
                {ticked.length > 0 && (
                    <button type="button" className="text-button" onClick={props.onClearTicks}>
                        Clear ticks
                    </button>
                )}
            </div>

            {swaps.size > 0 && (
                <div className="swap-preview" role="status">
                    <span>
                        Previewing {swaps.size} swap{swaps.size === 1 ? '' : 's'}. Nothing is saved yet.
                    </span>
                    <div className="swap-preview__actions">
                        <SaveVersionDialog count={swaps.size} defaultTitle={props.versionTitle} onSave={props.onSaveVersion} />
                        <Button size="sm" variant="ghost" onClick={props.onUndoSwaps}>
                            Undo swaps
                        </Button>
                    </div>
                </div>
            )}

            {ingredients.length === 0 ? (
                <p className="muted">No ingredients listed.</p>
            ) : (
                <ul className="list-reset folio__ingredient-list">
                    {ingredients.map((ing, index) => {
                        const done = ticked.includes(index);
                        const swap = swaps.get(index);
                        const name = swap && !swap.omit ? swap.name : ing.name;
                        const quantity = swap && !swap.omit ? swapQuantity(swap, ing.quantity ?? '') : ing.quantity;
                        const tag = swap ? null : stockTag(stock.get(ing.position));
                        const flags = swap?.omit ? [] : ingredientFlags(eating, name);
                        const level = worst(flags);
                        return (
                            <li key={`${ing.name}-${index}`} className={cn('folio__ingredient', done && 'is-ticked', swap?.omit && 'is-omitted')}>
                                <label>
                                    <input type="checkbox" checked={done} onChange={() => props.onToggleTick(index)} />
                                    <span className="folio__ingredient-name">
                                        {swap?.omit ? <s>{ing.name}</s> : name}
                                        {swap && <span className="swap-tag">{swap.omit ? 'Left out' : `Instead of ${ing.name.toLowerCase()}`}</span>}
                                        {tag && <span className={cn('stock-tag', `stock-tag--${tag.tone}`)}>{tag.text}</span>}
                                        {level && (
                                            <span className={cn('diet-flag', `diet-flag--${level}`)}>
                                                {[...new Set(flags.map((f) => (f.personId === props.myPersonId ? 'You' : f.name)))].join(', ')} ·{' '}
                                                {[...new Set(flags.map((f) => f.why.toLowerCase()))].join('; ')}
                                            </span>
                                        )}
                                    </span>
                                    {quantity && !swap?.omit && <span className="folio__ingredient-qty">{quantity}</span>}
                                </label>
                                <SwapDialog
                                    ingredient={{ name: ing.name, quantity: ing.quantity ?? '' }}
                                    chosen={swap}
                                    problems={props.problems}
                                    flags={swap ? [] : flags}
                                    onChoose={(option) => props.onSwap(index, option)}
                                />
                            </li>
                        );
                    })}
                </ul>
            )}

            <div className="folio__shop">
                <label className="book-filters__select">
                    <span>Shop at</span>
                    <Select className="input--compact" value={props.storeId} aria-label="Shop at" onChange={(e) => props.onStoreChange(e.target.value)}>
                        <option value="">No store</option>
                        {storeChoices(props.stores, props.storeId).map((store) => (
                            <option key={store.id} value={store.id}>
                                {store.name}
                            </option>
                        ))}
                    </Select>
                </label>
                <Button variant="secondary" size="sm" loading={props.addingMissing} onClick={props.onAddMissing}>
                    Add missing items to list
                </Button>
            </div>
        </section>
    );
}
