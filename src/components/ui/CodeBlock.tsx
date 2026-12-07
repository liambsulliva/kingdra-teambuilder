'use client';

import { useEffect, useState } from 'react';
import type { HighlighterCore } from 'shiki/core';
import { IconButton } from './IconButton';

let highlighter: Promise<HighlighterCore> | null = null;

/** One shared highlighter for JavaScript, loaded on first use so Shiki stays out of the main bundle. */
const loadHighlighter = () =>
	(highlighter ??= Promise.all([import('shiki/core'), import('shiki/engine/javascript')]).then(([{ createHighlighterCore }, { createJavaScriptRegexEngine }]) =>
		createHighlighterCore({
			themes: [import('shiki/themes/github-light.mjs'), import('shiki/themes/github-dark-default.mjs')],
			langs: [import('shiki/langs/javascript.mjs')],
			engine: createJavaScriptRegexEngine(),
		})
	));

interface CodeBlockProps {
	code: string;
	copyLabel?: string;
	onCopyFailed?: () => void;
}

/** A JavaScript block highlighted like liambsullivan.com's, with a copy button. Plain text shows until Shiki loads. */
export function CodeBlock({ code, copyLabel = 'Copy code', onCopyFailed }: CodeBlockProps) {
	const [html, setHtml] = useState<string | null>(null);
	const [isCopied, setIsCopied] = useState(false);
	useEffect(() => {
		let isLive = true;
		loadHighlighter()
			.then((h) => isLive && setHtml(h.codeToHtml(code, { lang: 'javascript', themes: { light: 'github-light', dark: 'github-dark-default' }, defaultColor: false })))
			.catch(() => undefined);
		return () => {
			isLive = false;
		};
	}, [code]);
	const copy = () => navigator.clipboard.writeText(code).then(() => setIsCopied(true), onCopyFailed);
	return (
		<div className='relative'>
			{html ? (
				<div className='code-block' dangerouslySetInnerHTML={{ __html: html }} />
			) : (
				<div className='code-block'>
					<pre>
						<code>{code}</code>
					</pre>
				</div>
			)}
			<span className='absolute right-2 top-2'>
				<IconButton icon={isCopied ? 'check' : 'clipboard'} label={isCopied ? 'Copied' : copyLabel} tooltipAlign='end' className='bg-bg ring-1 ring-line' onClick={() => void copy()} />
			</span>
		</div>
	);
}
