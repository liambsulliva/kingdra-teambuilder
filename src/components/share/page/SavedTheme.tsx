'use client';

import { useLayoutEffect } from 'react';

//! Next draws a missing slug's page in the browser, where the layout's inline theme script never runs
const SavedTheme = () => {
	useLayoutEffect(() => {
		try {
			const theme = localStorage.getItem('kingdra.theme');
			if (theme === 'light' || theme === 'dark')
				document.documentElement.dataset.theme = theme;
		} catch {
			// blocked storage leaves the device's theme
		}
	}, []);
	return null;
};

export default SavedTheme;
