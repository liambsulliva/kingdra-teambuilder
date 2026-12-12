import { beforeEach, describe, expect, it, vi } from 'vitest';
import { TypeBadge } from '@/components/ui/TypeBadge';
import { typeBreakdown } from '@/components/inspector/TypeView';
import { useStore } from '@/lib/store';
import { resetStore } from '../helpers/env';
import { click, key, render } from '../helpers/render';

const s = () => useStore.getState();
const gen = (n: number) => ({
	mode: 'competitive' as const,
	gen: n,
	format: `gen${n}ou`,
});

describe('type breakdown', () => {
	it('reads the chart for the team’s generation', () => {
		expect(typeBreakdown(gen(9), 'Fairy')).toEqual({
			weak: ['Poison', 'Steel'],
			resists: ['Fighting', 'Bug', 'Dark'],
			immune: ['Dragon'],
			hits: ['Fighting', 'Dragon', 'Dark'],
		});
		// Steel lost its Ghost and Dark resists in Gen 6
		expect(typeBreakdown(gen(5), 'Steel').resists).toEqual(
			expect.arrayContaining(['Ghost', 'Dark'])
		);
		expect(typeBreakdown(gen(6), 'Steel').resists).not.toContain('Ghost');
		// Gen 1 had no Dark, Steel or Fairy to list
		expect(typeBreakdown(gen(1), 'Normal').weak).toEqual(['Fighting']);
		expect(typeBreakdown(gen(1), 'Normal').immune).toEqual(['Ghost']);
	});
});

describe('type badge', () => {
	beforeEach(() => resetStore());

	it('opens its type tab and keeps the click from its parent button', () => {
		const parent = vi.fn();
		const { container } = render(
			<button type='button' onClick={parent}>
				<TypeBadge type='Water' />
			</button>
		);
		click(container.querySelector('[data-type-badge]')!);
		expect(s().typeTab?.type).toBe('Water');
		expect(parent).not.toHaveBeenCalled();
	});

	it('opens from the keyboard without reaching the parent', () => {
		const parent = vi.fn();
		const { container } = render(
			<div onKeyDown={parent}>
				<TypeBadge type='Ice' short />
			</div>
		);
		key(container.querySelector('[data-type-badge]')!, 'Enter');
		expect(s().typeTab?.type).toBe('Ice');
		expect(parent).not.toHaveBeenCalled();
	});

	it('stays plain with the opt-out, or with a type off the chart', () => {
		const { container } = render(
			<>
				<TypeBadge type='Fire' isStatic />
				<TypeBadge type='Stellar' />
			</>
		);
		expect(container.querySelector('[data-type-badge], button')).toBeNull();
	});

	it('keeps a given click, as on the card’s own type pair', () => {
		const onClick = vi.fn();
		const { container } = render(<TypeBadge type='Dragon' onClick={onClick} />);
		click(container.querySelector('button')!);
		expect(onClick).toHaveBeenCalled();
		expect(s().typeTab).toBeNull();
	});
});
