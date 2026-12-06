import type { Metadata } from 'next';
import AccountPage from '@/components/account/AccountPage';

export const metadata: Metadata = { title: 'Profile & settings · BusinessFinder', robots: { index: false } };

export default function Page() {
  return <AccountPage />;
}
