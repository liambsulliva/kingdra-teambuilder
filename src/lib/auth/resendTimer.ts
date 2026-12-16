import { useEffect, useState } from 'react';

const RESEND_SECONDS = 30;

//* counts down to when another code can go out
export const useResendTimer = () => {
	const [resendAt, setResendAt] = useState(0);
	const [resendIn, setResendIn] = useState(0);

	// counts to a clock time, because a phone pauses timers while its owner is in the mail app
	useEffect(() => {
		if (!resendAt) return;
		const timer = setInterval(() => {
			const left = Math.max(0, Math.ceil((resendAt - Date.now()) / 1000));
			setResendIn(left);
			if (!left) clearInterval(timer);
		}, 1000);
		return () => clearInterval(timer);
	}, [resendAt]);

	return {
		resendIn,
		start: () => {
			setResendAt(Date.now() + RESEND_SECONDS * 1000);
			setResendIn(RESEND_SECONDS);
		},
		stop: () => {
			setResendAt(0);
			setResendIn(0);
		},
	};
};
