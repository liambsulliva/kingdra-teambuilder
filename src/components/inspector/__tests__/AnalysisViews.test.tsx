import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { newSet, newTeam } from '@/lib/model';
import { useStore } from '@/lib/store';
import { MatchupsView, TeamCoverage } from '../AnalysisViews';

const rotom = newSet('Rotom-Wash', { ability: 'Levitate' });
const team = newTeam({ gen: 9, format: 'gen9ou', members: [rotom] });

let container: HTMLDivElement;
let root: Root;

const render = (node: React.ReactNode, isDraft: boolean) => {
	useStore.setState({ draftMode: isDraft });
	act(() => root.render(node));
};

const section = (title: string) =>
	[...container.querySelectorAll('section')].find(
		(s) => s.querySelector('h3')?.textContent === title
	);
const weakToGround = () =>
	[...section('Weak to')!.querySelectorAll('.grid > div')].find((row) =>
		row.textContent?.startsWith('Ground')
	)?.textContent;

beforeEach(() => {
	(
		globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
	).IS_REACT_ACT_ENVIRONMENT = true;
	container = document.createElement('div');
	root = createRoot(container);
});

afterEach(() => {
	act(() => root.unmount());
	useStore.setState({ draftMode: false });
});

describe('ability-aware matchups stay in Draft Mode', () => {
	it('shows a Levitate Rotom-Wash weak to Ground outside Draft Mode', () => {
		render(<MatchupsView team={team} member={rotom} />, false);
		expect(section('Weak ×2')?.textContent).toContain('Ground');
		expect(section('Immune')?.textContent ?? '').not.toContain('Ground');
		render(<TeamCoverage team={team} />, false);
		expect(weakToGround()).toBe('Ground1');
		expect(container.textContent).toContain('Members weak, after immunities');
	});

	it('shows it immune to Ground in Draft Mode', () => {
		render(<MatchupsView team={team} member={rotom} />, true);
		expect(section('Immune')?.textContent).toContain('Ground');
		expect(section('Weak ×2')?.textContent ?? '').not.toContain('Ground');
		render(<TeamCoverage team={team} />, true);
		expect(weakToGround()).toBe('Ground0');
		expect(container.textContent).toContain(
			'Members weak, after abilities and immunities'
		);
	});
});
