'use client';

import dynamic from 'next/dynamic';

//* these bring in the store and the whole dex, so they load after the team is on screen, and the page works without them
const PageControls = dynamic(
	() => import('./LiveControls').catch(() => ({ default: () => null })),
	{ ssr: false }
);

export default PageControls;
