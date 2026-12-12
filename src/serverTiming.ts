import * as ReactDOM from 'react-dom';
import type {RequestContext} from '@/config/context';
import {isTimingEnabled, TIMING_INTEGRITY, TIMING_PATH} from '@/timingScript';

type TimedCall = {type: 'evaluate'} | {type: 'fetch', slot: string};

export type Timing = TimedCall & {
    elapsedMs: number,
};

/**
 * @internal
 */
export function startTiming(call: TimedCall, target: RequestContext['timing'] | 'static'): (() => void) | undefined {
    if (target === undefined || !isTimingEnabled() || typeof globalThis.performance?.now !== 'function') {
        return undefined;
    }

    const start = performance.now();

    return () => {
        try {
            const timing: Timing = {...call, elapsedMs: Math.round((performance.now() - start) * 10) / 10};

            // Static calls must not read request headers or store timings in a cached page.
            if (target === 'static' || process.env.NEXT_PHASE === 'phase-production-build') {
                console.log(`Croct timing: ${JSON.stringify(timing)}`);

                return;
            }

            if (typeof ReactDOM.preinit !== 'function') {
                return;
            }

            // React can replay the same script during hydration, but distinct calls may have equal timings.
            const fragment = `${crypto.randomUUID()},${encodeURIComponent(JSON.stringify(timing))}`;

            ReactDOM.preinit(`${target.basePath}${TIMING_PATH}#${fragment}`, {
                as: 'script',
                integrity: TIMING_INTEGRITY,
                crossOrigin: 'anonymous',
                fetchPriority: 'low',
                nonce: target.nonce,
            });
        } catch {
            // Diagnostics must never replace a call's result or error.
        }
    };
}
