import { NextResponse } from 'next/server';

export const fail = (status: number, message: string) =>
	NextResponse.json({ message }, { status });
