import {cache} from 'react';
import {getEnvFlag} from '@/config/env';

export type Timing = {
    name: string,
    duration: number,
};

type Registry = {
    count: number,
    timings: Map<string, Timing[]>,
};

// Server Components and the HTML render run in separate bundles of the same process,
// so the timings collected by one are handed over to the other through a global.
const REGISTRY_KEY = Symbol.for('@croct/plug-next/server-timing');

// Scoped to the current request by React. Outside of a Server Component render, as well
// as on React versions prior to 19, every call gets a new list that is never shared.
const getRequestTimings: () => Timing[] = typeof cache === 'function' ? cache(() => []) : () => [];

/**
 * Starts timing a call, returning the function that records the elapsed time.
 *
 * @internal
 */
export function startTiming(name: string): (() => void) | undefined {
    if (!getEnvFlag(process.env.CROCT_SERVER_TIMING)) {
        return undefined;
    }

    const timings = getRequestTimings();
    const start = performance.now();

    return () => {
        timings.push({name: name, duration: Math.round((performance.now() - start) * 10) / 10});
    };
}

/**
 * Checks whether the timings of the current render can be shared, which is only the
 * case while rendering Server Components.
 *
 * @internal
 */
export function isTimingRender(): boolean {
    if (!getEnvFlag(process.env.CROCT_SERVER_TIMING)) {
        return false;
    }

    const timings = getRequestTimings();

    return timings === getRequestTimings();
}

/**
 * Shares the timings of the current request with the HTML render, returning the ID to claim them.
 *
 * @internal
 */
export function shareTimings(): string {
    const timings = getRequestTimings();
    const registry = (Reflect.get(globalThis, REGISTRY_KEY) ?? {count: 0, timings: new Map()}) as Registry;

    Reflect.set(globalThis, REGISTRY_KEY, registry);

    // Sequential because random values are not allowed while prerendering.
    const id = `${++registry.count}`;

    registry.timings.set(id, timings);

    // The HTML render claims the timings within milliseconds, this only discards the
    // ones of renders that produce no HTML. Edge timers have no unref().
    (setTimeout(() => registry.timings.delete(id), 30_000) as {unref?: () => void}).unref?.();

    return id;
}

/**
 * Returns the timings shared under the given ID, if still available.
 *
 * @internal
 */
export function claimTimings(id: string): Timing[] | undefined {
    return (Reflect.get(globalThis, REGISTRY_KEY) as Registry | undefined)?.timings.get(id);
}
