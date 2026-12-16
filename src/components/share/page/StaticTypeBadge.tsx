import { TYPE_COLORS, typeText } from '@/lib/typeColors';

const StaticTypeBadge = ({ type }: { type: string }) => (
	<span
		className='inline-flex h-5 shrink-0 items-center rounded px-1.5 text-xs font-medium'
		style={{
			backgroundColor: TYPE_COLORS[type] ?? TYPE_COLORS.Normal,
			color: typeText(type),
		}}
	>
		{type}
	</span>
);

export default StaticTypeBadge;
