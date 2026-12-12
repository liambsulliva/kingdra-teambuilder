'use client';

import { Dialog } from '@/components/shell/Dialogs';
import { TypeBadge } from '@/components/ui/TypeBadge';
import type { SmogonSet } from '@/lib/showdown';

const first = (v?: string | string[]) => (Array.isArray(v) ? v[0] : v) ?? '';

interface SmogonSetDialogProps {
	species: string;
	sets: Record<string, SmogonSet> | null;
	onPick: (name: string, set: SmogonSet) => void;
	onClose: () => void;
}

export function SmogonSetDialog({
	species,
	sets,
	onPick,
	onClose,
}: SmogonSetDialogProps) {
	return (
		<Dialog
			open={!!sets}
			onClose={onClose}
			title={`Smogon sets for ${species}`}
			width={560}
		>
			<ul className='-mx-1 flex max-h-[60vh] flex-col gap-2 overflow-y-auto px-1'>
				{Object.entries(sets ?? {}).map(([name, set]) => {
					const details = [
						first(set.item),
						first(set.ability),
						first(set.nature),
					].filter(Boolean);
					const tera = first(set.teratypes);
					return (
						<li key={name}>
							<button
								type='button'
								onClick={() => onPick(name, set)}
								className='flex w-full flex-col gap-1.5 rounded-lg border border-line px-4 py-3 text-left hover:border-accent hover:bg-fg/[0.03] focus-visible:border-accent focus-visible:outline-none'
							>
								<span className='flex items-center gap-2'>
									<span className='min-w-0 flex-1 truncate text-sm font-semibold'>
										{name}
									</span>
									{tera && <TypeBadge type={tera} small isStatic />}
								</span>
								{details.length > 0 && (
									<span className='text-xs text-muted'>
										{details.join(' - ')}
									</span>
								)}
								<span className='grid grid-cols-2 gap-x-4 gap-y-0.5 text-xs'>
									{(set.moves ?? []).slice(0, 4).map((m, i) => (
										<span key={i} className='truncate'>
											{first(m)}
										</span>
									))}
								</span>
							</button>
						</li>
					);
				})}
			</ul>
		</Dialog>
	);
}
