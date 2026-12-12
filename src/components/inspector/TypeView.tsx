'use client';

import { IconButton } from '@/components/ui/IconButton';
import { TypeBadge } from '@/components/ui/TypeBadge';
import { effectiveness, typesForGen } from '@/lib/dex';
import type { Team } from '@/lib/model';
import { useStore } from '@/lib/store';

type Context = Pick<Team, 'mode' | 'gen' | 'format'>;

/** One type's defensive and offensive matchups in a generation's chart. */
export function typeBreakdown(team: Context, type: string) {
	const types = typesForGen(team.gen);
	const taken = types.map((t) => [t, effectiveness(team, t, [type])] as const);
	return {
		weak: taken.filter(([, x]) => x > 1).map(([t]) => t),
		resists: taken.filter(([, x]) => x > 0 && x < 1).map(([t]) => t),
		immune: taken.filter(([, x]) => x === 0).map(([t]) => t),
		hits: types.filter((t) => effectiveness(team, type, [t]) > 1),
	};
}

export function TypeView({ team, type }: { team: Context; type: string }) {
	const closeTypeTab = useStore((s) => s.closeTypeTab);
	const { weak, resists, immune, hits } = typeBreakdown(team, type);
	const groups: [string, string[]][] = [
		['Weak to', weak],
		['Resists', resists],
		['Immune to', immune],
		['Hits super effectively', hits],
	];
	return (
		<div className='flex flex-col gap-5'>
			<div className='flex items-center gap-2'>
				<IconButton
					icon='arrow-left'
					label='Back'
					onClick={closeTypeTab}
					tooltip='none'
					className='-ml-2'
				/>
				<TypeBadge type={type} isStatic />
			</div>
			{groups.map(([title, list]) =>
				list.length ? (
					<section key={title} className='flex flex-col gap-2.5'>
						<h3 className='text-base font-semibold'>{title}</h3>
						<div className='flex flex-wrap gap-1.5'>
							{list.map((t) => (
								<TypeBadge key={t} type={t} />
							))}
						</div>
					</section>
				) : null
			)}
		</div>
	);
}
