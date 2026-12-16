'use client';

import { useStore } from '@/lib/store';
import { TYPE_COLORS, typeText } from '@/lib/typeColors';

export { TYPE_COLORS, typeText };

// Stellar and ??? have no row in the type chart, so their badges have no tab to open
const isCharted = (type: string) => type in TYPE_COLORS && type !== 'Stellar' && type !== '???';

interface TypeBadgeProps {
	type: string;
	/** Replaces the default click, which opens the type's own tab in the side panel. */
	onClick?: () => void;
	small?: boolean;
	/** The first three letters, small, for a cell too narrow for the name. */
	short?: boolean;
	/** Plain label with no click, such as the type tab's own heading. */
	isStatic?: boolean;
}

export function TypeBadge({ type, onClick, small, short, isStatic = false }: TypeBadgeProps) {
	const openTypeTab = useStore((s) => s.openTypeTab);
	const style = { backgroundColor: TYPE_COLORS[type] ?? '#9FA19F', color: typeText(type) };
	const cls = `inline-flex shrink-0 items-center rounded font-medium ${small || short ? 'h-4 px-1 text-2xs' : 'h-5 px-1.5 text-xs'}`;
	const label = short ? (
		<>
			<span aria-hidden>{type.slice(0, 3)}</span>
			<span className='sr-only'>{type}</span>
		</>
	) : (
		type
	);
	if (onClick)
		return (
			<button type='button' onClick={onClick} className={`squishy ${cls} hover:brightness-95`} style={style} title={`${type} matchups`}>
				{label}
			</button>
		);
	if (isStatic || !isCharted(type))
		return (
			<span className={cls} style={style} title={short ? type : undefined}>
				{label}
			</span>
		);
	//! a span, not a button, since badges sit inside move cells, picker rows and draggable cards, and it stops the click so the parent doesn't act too
	const open = (e: React.SyntheticEvent) => {
		e.stopPropagation();
		e.preventDefault();
		openTypeTab(type);
	};
	return (
		<span
			role='button'
			tabIndex={0}
			data-type-badge={type}
			onClick={open}
			onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && open(e)}
			className={`squishy cursor-pointer ${cls} hover:brightness-95`}
			style={style}
			title={short ? type : undefined}
		>
			{label}
		</span>
	);
}
