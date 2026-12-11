/** The round HOME type icon, for places too narrow for a TypeBadge. */
export const TypeIcon = ({ type, size = 18 }: { type: string; size?: number }) => (
	// eslint-disable-next-line @next/next/no-img-element
	<img src={`/types/${type}_icon_HOME3.png`} alt={type} title={type} width={size} height={size} className='shrink-0' draggable={false} />
);
