'use client';

import { forwardRef, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Icon, type IconName } from './Icon';

interface Props extends React.ButtonHTMLAttributes<HTMLButtonElement> {
	icon: IconName;
	label: string;
	selected?: boolean;
	tone?: 'default' | 'accent' | 'danger';
	tooltip?: 'below' | 'above' | 'none';
	/** Anchor the tooltip to the button's right edge so it can't spill past the viewport. */
	tooltipAlign?: 'center' | 'end';
	/** `sm`: a 24 px hit (the touch-target minimum) for rows that must keep a 16 px line, such as a team card's controls. */
	size?: 'md' | 'sm';
}

/** The gap between a button and its tooltip. */
const GAP = 4;
/** The least room a tooltip keeps from either edge of the viewport. */
const EDGE = 4;

interface Anchor {
	x: number;
	y: number;
	above: boolean;
	end: boolean;
}

/** Keyboard focus only, so a click doesn't leave a tooltip up. Environments without :focus-visible show none. */
const isKeyboardFocus = (el: HTMLElement) => {
	try {
		return el.matches(':focus-visible');
	} catch {
		return false;
	}
};

/**
 * personal-website-v3 IconButton: 16 px glyph in a 32 px hit, 80% → 100%
 * on hover with a hover fill, tooltip below.
 *
 * The tooltip is portalled out of the button's wrapper. A scrolling row or panel clips anything inside it, so
 * the tooltip is placed with fixed coordinates in the top layer: the enclosing <dialog> when there is one, or the body.
 */
export const IconButton = forwardRef<HTMLButtonElement, Props>(function IconButton(
	{ icon, label, selected, tone = 'default', tooltip = 'below', tooltipAlign = 'center', size = 'md', className = '', onFocus, onBlur, ...rest },
	ref
) {
	const wrap = useRef<HTMLSpanElement>(null);
	const tip = useRef<HTMLSpanElement>(null);
	const [at, setAt] = useState<Anchor | null>(null);

	const open = () => {
		const r = wrap.current?.getBoundingClientRect();
		if (!r || tooltip === 'none') return;
		const above = tooltip === 'above';
		const end = tooltipAlign === 'end';
		setAt({ x: end ? r.right : r.left + r.width / 2, y: above ? r.top : r.bottom, above, end });
	};
	const close = () => setAt(null);

	// Keeps the tooltip inside the viewport: measured once it is placed, then nudged sideways if it runs over an edge.
	useLayoutEffect(() => {
		const el = tip.current;
		if (!el) return;
		el.style.marginLeft = '0px';
		const r = el.getBoundingClientRect();
		const nudge = r.left < EDGE ? EDGE - r.left : r.right > window.innerWidth - EDGE ? window.innerWidth - EDGE - r.right : 0;
		el.style.marginLeft = `${nudge}px`;
	}, [at]);

	// A scroll or resize moves the button away from the tooltip, so the tooltip closes rather than trails it.
	useEffect(() => {
		if (!at) return;
		window.addEventListener('scroll', close, true);
		window.addEventListener('resize', close);
		return () => {
			window.removeEventListener('scroll', close, true);
			window.removeEventListener('resize', close);
		};
	}, [at]);

	const host = typeof document === 'undefined' ? null : (wrap.current?.closest('dialog') ?? document.body);

	return (
		<span ref={wrap} className='relative inline-flex' onPointerEnter={open} onPointerLeave={close}>
			<button
				ref={ref}
				type='button'
				aria-label={label}
				aria-pressed={selected}
				onFocus={(e) => {
					if (isKeyboardFocus(e.currentTarget)) open();
					onFocus?.(e);
				}}
				onBlur={(e) => {
					close();
					onBlur?.(e);
				}}
				className={`squishy inline-flex ${size === 'sm' ? 'size-[24px] rounded-md max-md:size-7' : 'size-8 rounded-lg'} items-center justify-center transition-colors disabled:pointer-events-none disabled:opacity-30 ${
					selected ? 'bg-accent-soft text-accent' : tone === 'danger' ? 'text-danger ring-1 ring-danger hover:bg-danger-soft' : tone === 'accent' ? 'text-accent hover:bg-hover' : 'text-fg/80 hover:bg-hover hover:text-fg'
				} ${className}`}
				{...rest}
			>
				<Icon name={icon} />
			</button>
			{at &&
				host &&
				createPortal(
					<span
						ref={tip}
						role='tooltip'
						className='pointer-events-none fixed z-[70] whitespace-nowrap rounded bg-fg px-2 py-1 text-sm font-medium text-bg max-md:hidden'
						style={{
							left: at.x,
							top: at.above ? at.y - GAP : at.y + GAP,
							transform: `translate(${at.end ? '-100%' : '-50%'}, ${at.above ? '-100%' : '0'})`,
						}}
					>
						{label}
					</span>,
					host
				)}
		</span>
	);
});
