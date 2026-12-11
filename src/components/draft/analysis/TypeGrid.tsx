'use client';

import { Fragment } from 'react';
import { TypeIcon } from '@/components/ui/TypeIcon';
import { typesForGen } from '@/lib/dex';
import { useIsMobile } from '@/lib/hooks';

export type Tone = 'good' | 'best' | 'bad' | 'worst' | 'immune' | 'none';

const TONES: Record<Tone, string> = {
	good: 'bg-accent-soft text-fg',
	best: 'bg-accent-solid text-white',
	bad: 'bg-danger-soft text-fg',
	worst: 'bg-danger text-bg',
	immune: 'bg-fg text-bg',
	none: 'text-muted',
};

export interface GridRow {
	key: string;
	head: React.ReactNode;
	cell: (type: string) => { text: string; tone: Tone; title: string };
}

export interface GridGroup {
	key: string;
	label?: string;
	rows: GridRow[];
}

/** Rows against the 18 types. A phone gets the types down the side, so the grid fits its width. */
export const TypeGrid = ({ gen, groups, label, headWidth = 36 }: { gen: number; groups: GridGroup[]; label: string; headWidth?: number }) => {
	const isMobile = useIsMobile();
	const types = typesForGen(gen);
	const renderCell = (row: GridRow, type: string) => {
		const { text, tone, title } = row.cell(type);
		return (
			<td key={`${row.key}:${type}`} title={title} className='p-px'>
				<span aria-hidden className={`flex h-[22px] items-center justify-center rounded-sm text-xs font-semibold tabular-nums ${TONES[tone]}`}>
					{text}
				</span>
				<span className='sr-only'>{title}</span>
			</td>
		);
	};
	if (isMobile) {
		const rows = groups.flatMap((group) => group.rows);
		return (
			<table aria-label={label} className='w-full table-fixed border-collapse'>
				<thead>
					{groups.some((group) => group.label) && (
						<tr>
							<td className='w-7' />
							{groups.map((group) => (
								<th key={group.key} scope='colgroup' colSpan={group.rows.length} className='truncate px-1 pb-1 text-xs font-semibold'>
									{group.label}
								</th>
							))}
						</tr>
					)}
					<tr>
						<td className='w-7' />
						{rows.map((row) => (
							<th key={row.key} scope='col' className='p-px text-2xs font-medium text-muted'>
								<span className='flex justify-center'>{row.head}</span>
							</th>
						))}
					</tr>
				</thead>
				<tbody>
					{types.map((type) => (
						<tr key={type}>
							<th scope='row'>
								<TypeIcon type={type} />
							</th>
							{rows.map((row) => renderCell(row, type))}
						</tr>
					))}
				</tbody>
			</table>
		);
	}
	return (
		<div className='overflow-x-auto'>
			<table aria-label={label} className='w-full table-fixed border-collapse' style={{ minWidth: headWidth + types.length * 22 }}>
				<thead>
					<tr>
						<td style={{ width: headWidth }} className='sticky left-0 bg-bg' />
						{types.map((type) => (
							<th key={type} scope='col' className='pb-1'>
								<span className='flex justify-center'>
									<TypeIcon type={type} />
								</span>
							</th>
						))}
					</tr>
				</thead>
				<tbody>
					{groups.map((group) => (
						<Fragment key={group.key}>
							{group.label && (
								<tr>
									<th scope='rowgroup' colSpan={types.length + 1} className='pb-1 pt-3 text-left text-sm font-semibold'>
										{group.label}
									</th>
								</tr>
							)}
							{group.rows.map((row) => (
								<tr key={row.key}>
									<th scope='row' className='sticky left-0 bg-bg text-left text-xs font-medium text-muted'>
										{row.head}
									</th>
									{types.map((type) => renderCell(row, type))}
								</tr>
							))}
						</Fragment>
					))}
				</tbody>
			</table>
		</div>
	);
};
