import { redirect } from 'next/navigation';

// Alias: /ledger → /proof (Reality Ledger & Expiry Departures Board)
export default function LedgerAliasPage() {
  redirect('/proof');
}