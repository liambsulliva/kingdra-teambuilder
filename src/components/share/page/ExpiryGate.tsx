'use client';

import { useSyncExternalStore, type ReactNode } from 'react';

const subscribe = (onChange: () => void) => {
	document.addEventListener('visibilitychange', onChange);
	return () => document.removeEventListener('visibilitychange', onChange);
};

interface ExpiryGateProps {
	expiresAt: number;
	/** Shown in place of the team once the link has expired. */
	fallback: ReactNode;
	children: ReactNode;
}

//! a cached page can outlive its guest link by a day or more, so the browser checks the time too
const ExpiryGate = ({ expiresAt, fallback, children }: ExpiryGateProps) => {
	const isExpired = useSyncExternalStore(
		subscribe,
		() => Date.now() >= expiresAt,
		() => false
	);
	return isExpired ? fallback : children;
};

export default ExpiryGate;
