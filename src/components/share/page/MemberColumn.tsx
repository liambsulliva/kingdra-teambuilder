import {
	STATS,
	STAT_LABELS,
	type PokemonSet,
	type StatID,
	type Team,
} from '@/lib/model';
import { cardSources } from '@/lib/sprites';
import MemberSprite from './MemberSprite';
import StaticTypeBadge from './StaticTypeBadge';
import { findSpecies } from './dexFallback';
import type { MemberRow, RowValue } from './memberRows';

export const speciesRef = (team: Team, member: PokemonSet) => {
	const species = findSpecies(team, member.species);
	return {
		name: species?.name ?? member.species,
		num: species?.num ?? 0,
		forme: species?.forme,
		baseSpecies: species?.baseSpecies,
	};
};

const spriteSources = (team: Team, member: PokemonSet) => {
	const ref = speciesRef(team, member);
	return {
		bw: cardSources(ref, 'bw', false, member.shiny),
		xy: cardSources(ref, 'xy', false, member.shiny),
	};
};

const statTone = (stat: StatID, plus?: StatID, minus?: StatID) => {
	if (stat === plus) return 'text-nature-up';
	return stat === minus ? 'text-nature-down' : 'text-muted';
};

const Value = ({ value }: { value: RowValue }) => {
	switch (value.kind) {
		case 'text':
			return (
				<span className={value.isMuted ? 'font-normal text-muted' : ''}>
					{value.text}
				</span>
			);
		case 'type':
			return (
				<span className='flex h-[20px] items-center'>
					<StaticTypeBadge type={value.type} />
				</span>
			);
		case 'moves':
			return (
				<ul className='flex flex-col gap-2'>
					{value.moves.map(({ name, type }, index) => (
						<li key={index} className='flex items-baseline gap-1.5'>
							{type && <StaticTypeBadge type={type} />}
							<span className='min-w-0'>{name}</span>
						</li>
					))}
				</ul>
			);
		case 'nature':
			return (
				<>
					{value.name}
					{value.plus && value.minus && (
						<>
							{' '}
							<span className='text-nature-up'>
								+{STAT_LABELS[value.plus]}
							</span>{' '}
							<span className='text-nature-down'>
								−{STAT_LABELS[value.minus]}
							</span>
						</>
					)}
				</>
			);
		case 'stats':
			return (
				<span className='grid max-w-[216px] grid-cols-6 text-sm tabular-nums leading-[20px] min-[1280px]:max-[1399px]:text-xs min-[1280px]:max-[1399px]:leading-[20px]'>
					{STATS.map((stat) => (
						<span key={stat} className='flex flex-col'>
							<span
								className={value.stats[stat] ? '' : 'font-normal text-muted'}
							>
								{value.stats[stat]}
							</span>{' '}
							<span
								className={`text-2xs font-normal ${statTone(stat, value.plus, value.minus)}`}
							>
								{STAT_LABELS[stat]}
							</span>
						</span>
					))}
				</span>
			);
	}
};

interface MemberColumnProps {
	team: Team;
	member: PokemonSet;
	rows: MemberRow[];
	id: string;
}

const MemberColumn = ({ team, member, rows, id }: MemberColumnProps) => {
	const types = findSpecies(team, member.species)?.types ?? [];
	return (
		<article
			id={id}
			aria-labelledby={`${id}-name`}
			className='group/member min-w-0 scroll-mt-4 min-[1280px]:row-span-full min-[1280px]:grid min-[1280px]:grid-rows-subgrid'
		>
			<div className='flex items-end gap-4 border-b border-line pb-3 min-[1280px]:contents'>
				<div className='flex shrink-0 items-end min-[1280px]:-mr-5 min-[1280px]:h-[112px] min-[1280px]:border-b min-[1280px]:border-line min-[1280px]:group-last/member:mr-0'>
					<MemberSprite
						sources={spriteSources(team, member)}
						className='size-[72px] object-bottom md:size-[96px] min-[1280px]:size-[112px] min-[1280px]:object-left-bottom'
					/>
				</div>
				<div className='min-w-0 min-[1280px]:contents'>
					<div className='min-[1280px]:pt-3.5'>
						<h2
							id={`${id}-name`}
							className='font-head text-[22px] font-semibold leading-6 tracking-[-0.02em] [overflow-wrap:anywhere] md:text-[20px]'
						>
							{member.name || member.species}
						</h2>
						{member.name && (
							<p className='text-xs text-muted'>{member.species}</p>
						)}
					</div>
					<p className='flex gap-1 pt-1.5 min-[1280px]:pt-2'>
						{types.map((type) => (
							<StaticTypeBadge key={type} type={type} />
						))}
					</p>
				</div>
			</div>
			<dl className='flex flex-col gap-2 pt-3 min-[1280px]:contents'>
				{rows.map(({ label, isGroupStart, valueFor }) => {
					const value = valueFor(member);
					const line = isGroupStart
						? 'min-[1280px]:-mr-5 min-[1280px]:mt-3.5 min-[1280px]:border-t min-[1280px]:border-line min-[1280px]:pr-5 min-[1280px]:group-last/member:mr-0 min-[1280px]:group-last/member:pr-0'
						: '';
					// a wide page keeps the empty cell, so the rows below stay level across the team
					return (
						<div
							key={label}
							className={`grid-cols-[64px_minmax(0,1fr)] min-[1280px]:block min-[1280px]:pt-3.5 ${value ? 'grid' : 'hidden'} ${line}`}
						>
							{value && (
								<>
									<dt className='text-xs leading-[20px] text-muted min-[1280px]:sr-only'>
										{label}
									</dt>
									<dd className='min-w-0 text-base font-medium'>
										<Value value={value} />
									</dd>
								</>
							)}
						</div>
					);
				})}
			</dl>
		</article>
	);
};

export default MemberColumn;
