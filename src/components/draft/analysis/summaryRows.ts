import type { TypeSummary } from '@/lib/draft/analysis';
import type { GridRow } from './TypeGrid';

const signed = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '0');

//* builds the totals under a matchup grid, or the rows that compare two sides
export const summaryRows = (key: string, summary: TypeSummary[], rows: ('weak' | 'resist' | 'net' | 'count')[]): GridRow[] => {
	const of = (type: string) => summary.find((s) => s.type === type)!;
	const all: Record<(typeof rows)[number], GridRow> = {
		weak: {
			key: `${key}:weak`,
			head: 'Weak',
			cell: (type) => ({ text: String(of(type).weak || ''), tone: of(type).weak > 2 ? 'bad' : 'none', title: `${of(type).weak} weak to ${type}` }),
		},
		resist: {
			key: `${key}:resist`,
			head: 'Resist',
			cell: (type) => ({ text: String(of(type).resist || ''), tone: 'none', title: `${of(type).resist} resist or are immune to ${type}` }),
		},
		net: {
			key: `${key}:net`,
			head: 'Net',
			cell: (type) => {
				const { net } = of(type);
				return { text: signed(net), tone: net > 0 ? 'good' : net < 0 ? 'bad' : 'none', title: `${type} net ${signed(net)}, resistances minus weaknesses` };
			},
		},
		count: {
			key: `${key}:count`,
			head: 'Has',
			cell: (type) => ({ text: String(of(type).count || ''), tone: 'none', title: `${of(type).count} ${type} types` }),
		},
	};
	return rows.map((row) => all[row]);
};
