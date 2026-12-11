'use client';

import { useState } from 'react';
import { Tab } from '@/components/ui/controls';
import { typeSummary, type Side } from '@/lib/draft/analysis';
import type { Team } from '@/lib/model';
import { CompareStats } from './CompareStats';
import { MoveCoverage } from './MoveCoverage';
import { SideNames } from './SideNames';
import { StatLadder } from './StatLadder';
import { TypeGrid } from './TypeGrid';
import { summaryRows } from './summaryRows';

const PARTS = ['Averages', 'Rankings', 'Types', 'Moves'] as const;

export const CompareView = ({ team, left, right }: { team: Team; left: Side; right: Side }) => {
	const [part, setPart] = useState<(typeof PARTS)[number]>('Averages');
	const empty = [left, right].find((side) => !side.picks.length);
	if (empty) return <p className='text-base text-muted'>{empty.name} has no picks yet.</p>;
	return (
		<>
			<div role='tablist' aria-label='Comparison' className='scrollbar-none flex gap-4 overflow-x-auto'>
				{PARTS.map((name) => (
					<Tab key={name} selected={part === name} onClick={() => setPart(name)}>
						{name}
					</Tab>
				))}
			</div>
			{part === 'Averages' && <CompareStats team={team} left={left} right={right} />}
			{part === 'Rankings' && <StatLadder team={team} left={left} right={right} />}
			{part === 'Types' && (
				<TypeGrid
					gen={team.gen}
					label='Types compared'
					headWidth={48}
					groups={[left, right].map((side) => ({
						key: side.id,
						label: side.name,
						rows: summaryRows(side.id, typeSummary(team, side.picks), ['weak', 'resist', 'net', 'count']),
					}))}
				/>
			)}
			{part === 'Moves' && (
				<>
					<SideNames left={left} right={right} />
					<MoveCoverage team={team} picks={left.picks} versus={right.picks} />
				</>
			)}
		</>
	);
};
