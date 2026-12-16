import Link from 'next/link';

const SiteBar = () => (
	<header className='flex h-14 items-center border-b border-line px-4 md:px-6 min-[1280px]:px-8'>
		<Link
			href='/'
			prefetch={false}
			className='flex items-center gap-2'
			aria-label='Kingdra home'
		>
			{/* eslint-disable-next-line @next/next/no-img-element */}
			<img
				src='/brand/kingdra@2x.png'
				alt=''
				width={38}
				height={38}
				className='pixelated'
			/>
			<span className='font-head text-[20px] font-bold leading-6 tracking-[-0.01em]'>
				Kingdra
			</span>
		</Link>
	</header>
);

export default SiteBar;
