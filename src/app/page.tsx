import { TradingTerminal, LeftFeedTab } from '@/components/TradingTerminal';
import { ArenaView } from '@/components/PmAmmArena';

const VALID_TABS: LeftFeedTab[] = ['pump', 'poly_arb', 'pm_amm_arena'];

const VALID_VIEWS: ArenaView[] = ['pools', 'harvester', 'duels', 'groups', 'proof'];

export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string; view?: string }>;
}) {
  const params = await searchParams;
  const requested = params?.tab as LeftFeedTab | undefined;
  const requestedView = params?.view as ArenaView | undefined;
  const initialTab = requested && VALID_TABS.includes(requested) ? requested : undefined;
  const initialArenaView =
    requestedView && VALID_VIEWS.includes(requestedView) ? requestedView : undefined;
  return <TradingTerminal initialTab={initialTab} initialArenaView={initialArenaView} />;
}