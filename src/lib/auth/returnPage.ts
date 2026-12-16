const RETURN_KEY = 'kingdra.returnTo';

//* Google and Discord sign-in leaves the site, so the page it started on is kept for the way back
export const rememberPage = () => {
	try {
		sessionStorage.setItem(RETURN_KEY, window.location.pathname);
	} catch {
		// blocked storage sends everyone back to the app
	}
};

export const returnPage = () => {
	try {
		const path = sessionStorage.getItem(RETURN_KEY);
		return path?.startsWith('/t/') ? path : '/';
	} catch {
		return '/';
	}
};
