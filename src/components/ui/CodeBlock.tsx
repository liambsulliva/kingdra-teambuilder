'use client';

import { useEffect, useRef, useState } from 'react';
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

/** How long the check shows before the clipboard comes back. */
const COPIED_MS = 1200;

interface CodeBlockProps {
	code: string;
	copyLabel?: string;
	onCopyFailed?: () => void;
}

/** A JavaScript block highlighted like liambsullivan.com's, with a copy button. Plain text shows until Shiki loads. */
export function CodeBlock({ code, copyLabel = 'Copy code', onCopyFailed }: CodeBlockProps) {
	const [html, setHtml] = useState<string | null>(null);
	const [isCopied, setIsCopied] = useState(false);
	const resetTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
	useEffect(() => () => clearTimeout(resetTimer.current), []);
	useEffect(() => {
		let isLive = true;
		loadHighlighter()
			.then((h) => isLive && setHtml(h.codeToHtml(code, { lang: 'javascript', themes: { light: 'github-light', dark: 'github-dark-default' }, defaultColor: false })))
			.catch(() => undefined);
		return () => {
			isLive = false;
		};
	}, [code]);
	const copy = async () => {
		try {
			await navigator.clipboard.writeText(code);
		} catch {
			onCopyFailed?.();
			return;
		}
		setIsCopied(true);
		clearTimeout(resetTimer.current);
		resetTimer.current = setTimeout(() => setIsCopied(false), COPIED_MS);
	};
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
				<IconButton icon='clipboard' swap={{ icon: 'check', on: isCopied }} label={isCopied ? 'Copied' : copyLabel} tooltipAlign='end' className='bg-bg ring-1 ring-line' onClick={() => void copy()} />
			</span>
		</div>
	);
}
