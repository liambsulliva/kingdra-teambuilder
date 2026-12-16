import type { CSSProperties } from 'react';
import { Icon } from '@/components/ui/Icon';
import { formatLabel } from '@/lib/dex';
import type { SharedTeam } from '@/lib/share';
import { exportTeam } from '@/lib/showdown';
import CopyTeamButton from './CopyTeamButton';
import MemberColumn, { spriteSources } from './MemberColumn';
import MemberSprite from './MemberSprite';
import SiteBar from './SiteBar';
import { memberRows } from './memberRows';

const HEADER_ROWS = 3; // sprite, name and types

const dayOf = (time: number) =>
	new Date(time).toLocaleDateString('en-US', {
		month: 'long',
		day: 'numeric',
		timeZone: 'UTC',
	});

const SharedTeamPage = ({ slug, team, expiresAt }: SharedTeam) => {
	const rows = memberRows(team);
	const anchors = team.members.map((_, index) => `member-${index + 1}`);
	return (
		<>
			<SiteBar />
			<main className='mx-auto max-w-[1560px] px-4 pb-12 pt-6 md:px-6 md:pb-16 md:pt-10 min-[1280px]:px-8 min-[1280px]:pt-14'>
				<div className='flex flex-wrap items-end justify-between gap-x-6 gap-y-5'>
					<div className='min-w-0'>
						<h1 className='-ml-0.5 font-head text-[36px] font-semibold leading-10 tracking-[-0.035em] [overflow-wrap:anywhere] md:-ml-[3px] md:text-[56px] md:leading-[60px]'>
							{team.name}
						</h1>
						<p className='pt-2 text-md text-muted'>{formatLabel(team)}</p>
						{expiresAt !== undefined && (
							<p className='text-md text-muted'>
								Link expires {dayOf(expiresAt)}
							</p>
						)}
					</div>
					<div className='flex flex-wrap gap-2 max-md:w-full'>
						<CopyTeamButton
							text={exportTeam(team)}
							className='justify-center max-md:h-[44px] max-md:flex-1 max-md:px-2'
						/>
						<a
							href={`/?import=${slug}`}
							className='squishy inline-flex h-8 items-center justify-center gap-1.5 whitespace-nowrap rounded-md bg-accent-solid px-3 text-base font-medium text-white hover:brightness-95 max-md:h-[44px] max-md:flex-1 max-md:px-2'
						>
							<Icon name='plus' />
							Add to my teams
						</a>
					</div>
				</div>

				{team.members.length > 1 && (
					<nav
						aria-label='Team members'
						className='mt-7 grid grid-cols-6 border-b border-fg md:hidden'
					>
						{team.members.map((member, index) => (
							<a
								key={member.uid}
								href={`#${anchors[index]}`}
								aria-label={member.name || member.species}
								className='flex h-[56px] items-end justify-center'
							>
								<MemberSprite
									sources={spriteSources(team, member)}
									className='size-[48px] object-bottom'
								/>
							</a>
						))}
					</nav>
				)}

				<section
					aria-label='Team'
					style={{ '--rows': HEADER_ROWS + rows.length } as CSSProperties}
					className='mt-8 grid grid-cols-1 gap-x-8 gap-y-9 md:mt-10 md:grid-cols-2 md:gap-y-10 min-[1000px]:grid-cols-3 min-[1280px]:mt-14 min-[1280px]:grid-cols-[56px_repeat(6,minmax(0,1fr))] min-[1280px]:gap-x-5 min-[1280px]:gap-y-0 min-[1280px]:[grid-template-rows:repeat(var(--rows),auto)]'
				>
					<div
						aria-hidden
						className='hidden text-xs leading-[20px] text-muted min-[1280px]:row-span-full min-[1280px]:grid min-[1280px]:grid-rows-subgrid'
					>
						{rows.map(({ label, isGroupStart }, index) => (
							<span
								key={label}
								style={{ gridRow: HEADER_ROWS + 1 + index }}
								className={`pt-3.5 ${isGroupStart ? '-mr-5 mt-3.5 border-t border-line' : ''}`}
							>
								{label}
							</span>
						))}
					</div>
					{team.members.map((member, index) => (
						<MemberColumn
							key={member.uid}
							id={anchors[index]}
							team={team}
							member={member}
							rows={rows}
						/>
					))}
				</section>
			</main>
		</>
	);
};

export default SharedTeamPage;
