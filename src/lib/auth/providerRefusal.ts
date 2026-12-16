'use client';

import { useEffect } from 'react';
import { useStore } from '@/lib/store';
import { returnPage } from './returnPage';
import { AUTH_ERRORS } from './types';

const FLAG = 'sign-in';

// where the OAuth return page sends someone whose Google or Discord sign-in was cancelled or refused
export const refusedUrl = () => `${returnPage()}?${FLAG}=refused`;

//* shows one toast for a provider sign-in that didn't finish, then takes the flag out of the address
export const useProviderRefusal = () => {
	const toast = useStore((s) => s.toast);
	useEffect(() => {
		const url = new URL(window.location.href);
		if (url.searchParams.get(FLAG) !== 'refused') return;
		url.searchParams.delete(FLAG);
		window.history.replaceState(null, '', url);
		toast('error', AUTH_ERRORS.provider);
	}, [toast]);
};
