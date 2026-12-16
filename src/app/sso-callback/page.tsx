'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import {
	HandleSSOCallback,
	useAuth,
	useSignIn,
	useSignUp,
} from '@clerk/nextjs';
import { refusedUrl } from '@/lib/auth/providerRefusal';
import { returnPage } from '@/lib/auth/returnPage';

const GIVE_UP_MS = 10_000;

const SsoCallbackPage = () => {
	const router = useRouter();
	const { isLoaded } = useAuth();
	const { signIn } = useSignIn();
	const { signUp } = useSignUp();

	const giveUp = () => router.replace(refusedUrl());

	const hasWork =
		signIn.status === 'complete' ||
		signUp.status === 'complete' ||
		signIn.isTransferable ||
		signUp.isTransferable ||
		!!signIn.existingSession ||
		!!signUp.existingSession;
	const hasFailed =
		!hasWork &&
		(!!signIn.firstFactorVerification.error || (!signIn.id && !signUp.id));

	// HandleSSOCallback does nothing when someone cancels at the provider, which would leave this page up for good
	useEffect(() => {
		if (!isLoaded) return;
		const timer = setTimeout(
			() => router.replace(refusedUrl()),
			hasFailed ? 0 : GIVE_UP_MS
		);
		return () => clearTimeout(timer);
	}, [isLoaded, hasFailed, router]);

	return (
		<main className='flex h-dvh items-center justify-center px-6'>
			<p role='status' className='text-sm text-muted'>
				Signing you in
			</p>
			<HandleSSOCallback
				navigateToApp={({ decorateUrl }) => {
					const url = decorateUrl(returnPage());
					if (url.startsWith('http')) window.location.assign(url);
					else router.replace(url);
				}}
				navigateToSignIn={giveUp}
				navigateToSignUp={giveUp}
			/>
		</main>
	);
};

export default SsoCallbackPage;
