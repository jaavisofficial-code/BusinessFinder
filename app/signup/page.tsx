import type { Metadata } from 'next';
import { Suspense } from 'react';
import SignupForm from './SignupForm';

export const metadata: Metadata = { title: 'Sign up free · BusinessFinder' };

export default function Page() {
  return (
    <Suspense>
      <SignupForm />
    </Suspense>
  );
}
