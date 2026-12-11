import type { Side } from '@/lib/draft/analysis';

export const SideNames = ({ left, right }: { left: Side; right: Side }) => (
	<p className='text-xs text-muted'>
		{left.name} on the left, {right.name} on the right.
	</p>
);
