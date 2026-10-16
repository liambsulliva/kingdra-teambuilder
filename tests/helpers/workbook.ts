/**
 * A minimal .xlsx writer for the draft tests: stored (uncompressed) zip entries, inline strings and numbers.
 * The league reader checks neither CRCs nor styles, so the writer leaves them out.
 */

export type Cell = string | number | null;

const escape = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const column = (c: number) => {
	let s = '';
	for (let n = c; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
	return s;
};

function sheetXml(rows: Cell[][]) {
	const body = rows
		.map((row, r) => {
			const cells = row
				.map((v, c) => {
					if (v === null || v === '') return '';
					const ref = `${column(c + 1)}${r + 1}`;
					return typeof v === 'number' ? `<c r="${ref}"><v>${v}</v></c>` : `<c r="${ref}" t="inlineStr"><is><t>${escape(v)}</t></is></c>`;
				})
				.join('');
			return `<row r="${r + 1}">${cells}</row>`;
		})
		.join('');
	return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${body}</sheetData></worksheet>`;
}

function zip(files: Map<string, string>): Buffer {
	const parts: Buffer[] = [];
	const central: Buffer[] = [];
	let offset = 0;
	for (const [name, text] of files) {
		const data = Buffer.from(text, 'utf8');
		const nameBuf = Buffer.from(name, 'utf8');
		const local = Buffer.alloc(30);
		local.writeUInt32LE(0x04034b50, 0);
		local.writeUInt16LE(20, 4);
		local.writeUInt32LE(data.length, 18);
		local.writeUInt32LE(data.length, 22);
		local.writeUInt16LE(nameBuf.length, 26);
		parts.push(local, nameBuf, data);
		const dir = Buffer.alloc(46);
		dir.writeUInt32LE(0x02014b50, 0);
		dir.writeUInt16LE(20, 4);
		dir.writeUInt16LE(20, 6);
		dir.writeUInt32LE(data.length, 20);
		dir.writeUInt32LE(data.length, 24);
		dir.writeUInt16LE(nameBuf.length, 28);
		dir.writeUInt32LE(offset, 42);
		central.push(dir, nameBuf);
		offset += 30 + nameBuf.length + data.length;
	}
	const directory = Buffer.concat(central);
	const end = Buffer.alloc(22);
	end.writeUInt32LE(0x06054b50, 0);
	end.writeUInt16LE(files.size, 8);
	end.writeUInt16LE(files.size, 10);
	end.writeUInt32LE(directory.length, 12);
	end.writeUInt32LE(offset, 16);
	return Buffer.concat([...parts, directory, end]);
}

/** A workbook with the named sheets, each a list of rows. */
export function workbook(sheets: Record<string, Cell[][]>): Buffer {
	const names = Object.keys(sheets);
	const files = new Map<string, string>();
	files.set(
		'xl/workbook.xml',
		`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${names
			.map((n, i) => `<sheet name="${escape(n)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`)
			.join('')}</sheets></workbook>`,
	);
	files.set(
		'xl/_rels/workbook.xml.rels',
		`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${names
			.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`)
			.join('')}</Relationships>`,
	);
	names.forEach((n, i) => files.set(`xl/worksheets/sheet${i + 1}.xml`, sheetXml(sheets[n])));
	return zip(files);
}

/**
 * A league sheet in the shape the parser reads, with one tier block per price, a banned block, a complex-ban block,
 * two coaches (Liam is the user's coach), a Rules tab and a Data tab with the budget cells.
 */
export function leagueWorkbook(): Buffer {
	const tiers: Cell[][] = [
		[],
		[],
		// Row 3: a label over each block (a price, Banned, Complex Bans). Row 4: the "Pokémon" headers, "Tera" beside the priced blocks.
		[20, null, null, 8, null, null, 'Banned', null, null, 'Complex Bans'],
		['Pokémon', 'Tera', null, 'Pokémon', 'Tera', null, 'Pokémon', null, null, 'Pokémon', null],
		['Kyurem', 9, null, 'Tyranitar', null, null, 'Calyrex-Shadow', null, null, 'Basculegion', 'Last Respects'],
		['Hoopa-Unbound', 8, null, 'Latias'],
		[null, null, null, 'Zamazenta'],
	];
	const drafts: Cell[][] = [
		['Coach Info', 'Liam', null, null, null, 'Ava'],
		['Pick 1', 'Kyurem', 'T', null, null, 'Zamazenta'],
		['Pick 2', 'Tyranitar', null, null, null, 'Hoopa-Unbound'],
		['Pick 3', 'Latias'],
	];
	const rules: Cell[][] = [
		['Summer League 2026 rules'],
		['You have 40 points to draft 4-6 Pokemon'],
		['Battle Clauses'],
		['Gen 9 OU format'],
		['Level 50'],
		['OHKO Clause is in effect'],
		['Baton Pass is banned'],
		['Mega evolutions are allowed'],
	];
	const data: Cell[][] = [
		['Total Points:', 40],
		['Tera Points:', 12],
	];
	return workbook({ Tiers: tiers, Drafts: drafts, Rules: rules, Data: data });
}
