import PageControls from './PageControls';

const SiteBar = () => (
	<header className='flex h-[52px] items-center gap-1 border-b border-line pl-4 pr-2 md:h-14 md:pl-6 md:pr-4 min-[1280px]:pl-8 min-[1280px]:pr-6'>
		{/* a full load, so the app never opens on the library this page already holds */}
		{/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
		<a href='/' className='flex items-center gap-2' aria-label='Kingdra home'>
			{/* eslint-disable-next-line @next/next/no-img-element */}
			<img
				src='/brand/kingdra@2x.png'
				alt=''
				className='pixelated size-8 shrink-0 md:size-[38px]'
			/>
			<span className='font-head text-[20px] font-bold leading-6 tracking-[-0.01em] max-[350px]:hidden'>
				Kingdra
			</span>
		</a>
		<span className='flex-1' />
		<PageControls />
	</header>
);

export default SiteBar;
