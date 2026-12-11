'use client';

import { Fragment, useEffect, useRef, useState } from 'react';
import { TypeBadge } from '@/components/ui/TypeBadge';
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

// the narrowest cell that still fits a short badge
const CELL = 30;
// cells stop growing here, so a wide pane keeps them close to square
const MAX_CELL = 36;

/** The width of an element, or null before the first measurement. */
const useWidth = () => {
	const ref = useRef<HTMLDivElement>(null);
	const [width, setWidth] = useState<number | null>(null);
	useEffect(() => {
		const node = ref.current;
		if (!node) return;
		const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
		observer.observe(node);
		return () => observer.disconnect();
	}, []);
	return [ref, width] as const;
};

/** Rows against the 18 types. Where a row of 18 cells won't fit, the types run down the side instead. `isStretched` lets the rows grow to fill the parent's height. */
export const TypeGrid = ({ gen, groups, label, headWidth = 36, isStretched = false }: { gen: number; groups: GridGroup[]; label: string; headWidth?: number; isStretched?: boolean }) => {
	const isMobile = useIsMobile();
	const [ref, width] = useWidth();
	const types = typesForGen(gen);
	const isVertical = width === null ? isMobile : width < headWidth + types.length * CELL;
	const renderCell = (row: GridRow, type: string) => {
		const { text, tone, title } = row.cell(type);
		return (
			<td key={`${row.key}:${type}`} title={title} className='p-px'>
				<span aria-hidden className={`flex ${isStretched ? 'h-full min-h-[22px]' : 'h-[22px]'} items-center justify-center rounded-sm text-xs font-semibold tabular-nums ${TONES[tone]}`}>
					{text}
				</span>
				<span className='sr-only'>{title}</span>
			</td>
		);
	};
	const rows = groups.flatMap((group) => group.rows);
	// one wrapper for both layouts, so the observer keeps measuring after a flip
	const grid = isVertical ? (
		<table aria-label={label} className='w-full table-fixed border-collapse' style={{ maxWidth: 56 + rows.length * MAX_CELL }}>
			<thead>
				{groups.some((group) => group.label) && (
					<tr>
						<td className='w-16' />
						{groups.map((group) => (
							<th key={group.key} scope='colgroup' colSpan={group.rows.length} className='truncate px-1 pb-1 text-xs font-semibold'>
								{group.label}
							</th>
						))}
					</tr>
				)}
				<tr>
					<td className='w-16' />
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
						<th scope='row' className='pr-1 text-left'>
							<TypeBadge type={type} small />
						</th>
						{rows.map((row) => renderCell(row, type))}
					</tr>
				))}
			</tbody>
		</table>
	) : (
		<div className='h-full overflow-x-auto'>
			<table aria-label={label} className='h-full w-full table-fixed border-collapse' style={{ minWidth: headWidth + types.length * CELL, maxWidth: headWidth + types.length * MAX_CELL }}>
				<thead>
					<tr>
						<td style={{ width: headWidth }} className='sticky left-0 bg-bg' />
						{types.map((type) => (
							<th key={type} scope='col' className='pb-1'>
								<span className='flex justify-center'>
									<TypeBadge type={type} short />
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
	return (
		<div ref={ref} className={isStretched ? 'h-full' : undefined}>
			{grid}
		</div>
	);
};
