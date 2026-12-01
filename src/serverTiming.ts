import {preload} from 'react-dom';
import {getEnvFlag} from '@/config/env';

type TimedCall = {type: 'evaluate'} | {type: 'fetch', slot: string};

export type Timing = TimedCall & {
    elapsedMs: number,
};

/**
 * @internal
 */
export const TIMING_TYPE = 'x-croct/timings';

/**
 * Starts timing a call, returning the function that reports the elapsed time to the browser.
 *
 * @internal
 */
export function startTiming(call: TimedCall): (() => void) | undefined {
    if (!getEnvFlag(process.env.CROCT_SERVER_TIMING)) {
        return undefined;
    }

    const start = performance.now();

    return () => {
        const timing = JSON.stringify({...call, elapsedMs: Math.round((performance.now() - start) * 10) / 10});

        // shortcut: only detects prerenders at build time, so pages regenerated at runtime still
        // carry their timings. Check Next's work unit store if those need to be told apart.
        if (process.env.NEXT_PHASE === 'phase-production-build') {
            // Visitors get the stored result, so how long it took to produce is irrelevant to them.
            console.log(`Croct timing: ${timing}`);

            return;
        }

        // Unavailable on React versions prior to 19.
        if (typeof preload !== 'function') {
            return;
        }

        // Resource hints are the only data a call can add to the response of a Server Component
        // without rendering, and they reach the document on both page loads and client-side
        // navigations. The media query keeps browsers from ever loading the hint, and the start
        // time keeps React from merging equal timings.
        preload(`data:${TIMING_TYPE},${encodeURIComponent(timing)}#${start}`, {
            as: 'fetch',
            type: TIMING_TYPE,
            media: 'not all',
        });
    };
}
