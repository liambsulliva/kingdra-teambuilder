import { MAX_TEAM_SIZE } from '@/lib/model';
import SavedTheme from './SavedTheme';
import SiteBar from './SiteBar';

const MissingTeam = () => (
	<>
		<SavedTheme />
		<SiteBar />
		<main className='px-4 pt-14 md:px-6 min-[1280px]:px-8'>
			<div
				aria-hidden
				className='flex max-w-[560px] justify-between gap-3 border-b border-line'
			>
				{Array.from({ length: MAX_TEAM_SIZE }, (_, index) => (
					<span
						key={index}
						className='aspect-square max-w-[72px] flex-1 rounded-t-lg border border-b-0 border-dashed border-line-strong/60'
					/>
				))}
			</div>
			<h1 className='pt-6 font-head text-[32px] font-semibold leading-9 tracking-[-0.03em] md:text-[40px] md:leading-[44px]'>
				No team at this link
			</h1>
			<p className='pb-5 pt-2 text-md text-muted'>
				It was stopped, has expired or has a typo.
			</p>
			{/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
			<a
				href='/'
				className='squishy inline-flex h-8 items-center rounded-md bg-accent-solid px-3 text-base font-medium text-white hover:brightness-95'
			>
				Open Kingdra
			</a>
		</main>
	</>
);

export default MissingTeam;
