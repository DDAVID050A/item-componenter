// Messages are written in English; ko.json translates them.
import ko from './ko.json';

export type Language = 'en' | 'ko';
const BUNDLES: Partial<Record<Language, Record<string, string>>> = { ko };
let current: Language = 'en';

export function setLanguage(l: string | undefined): void { current = l === 'ko' ? 'ko' : 'en'; }
export const language = (): Language => current;

/** Translates a message and fills in `{0}`, `{1}` … Do not call it while a module is loading. */
export function tr(message: string, ...args: unknown[]): string {
	return (BUNDLES[current]?.[message] ?? message).replace(/\{(\d+)\}/g, (m, i) => (Number(i) < args.length ? String(args[Number(i)]) : m));
}
