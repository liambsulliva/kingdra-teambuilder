import { act } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { TypeGrid } from '@/components/draft/analysis/TypeGrid';
import { byLabel, render } from '../helpers/render';

/** A ResizeObserver the test drives by hand. */
const observers: { callback: ResizeObserverCallback; targets: Element[] }[] = [];
class ManualObserver {
	targets: Element[] = [];
	constructor(public callback: ResizeObserverCallback) {
		observers.push(this);
	}
	observe(target: Element) {
		this.targets.push(target);
	}
	unobserve() {}
	disconnect() {
		this.targets = [];
	}
}

const resize = (width: number) =>
	act(() =>
		observers.forEach(({ callback, targets }) =>
			targets.forEach((target) => callback([{ target, contentRect: { width } } as unknown as ResizeObserverEntry], {} as ResizeObserver))
		)
	);

const row = { key: 'kingdra', head: 'Kingdra', cell: (type: string) => ({ text: '', tone: 'none' as const, title: `Kingdra takes 1× from ${type}` }) };
// the types run across the top only when they are the column headers
const typesAcross = () => byLabel('Type matchups').querySelectorAll('thead th[scope="col"]').length === 18;

describe('type grid', () => {
	it('turns its types down the side when it gets narrow, and back across when it widens again', () => {
		observers.length = 0;
		vi.stubGlobal('ResizeObserver', ManualObserver);
		render(<TypeGrid gen={9} label='Type matchups' groups={[{ key: 'picks', rows: [row] }]} />);
		resize(900);
		expect(typesAcross()).toBe(true);
		resize(300);
		expect(typesAcross()).toBe(false);
		resize(900);
		expect(typesAcross()).toBe(true);
		// still measuring the element on screen, not one a flip left behind
		expect(observers.flatMap((o) => o.targets).every((target) => target.isConnected)).toBe(true);
	});
});
