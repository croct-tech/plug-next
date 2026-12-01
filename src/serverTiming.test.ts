import {claimTimings, isTimingRender, shareTimings, startTiming} from '@/serverTiming';

const mockRequest: {timings?: unknown, active: boolean} = {active: false};

jest.mock(
    'react',
    () => ({
        ...jest.requireActual('react'),
        // React only scopes the cache to the request while rendering Server Components.
        cache: (factory: () => unknown) => () => {
            if (!mockRequest.active) {
                return factory();
            }

            mockRequest.timings ??= factory();

            return mockRequest.timings;
        },
    }),
);

describe('serverTiming', () => {
    beforeEach(() => {
        jest.useFakeTimers();

        mockRequest.active = true;
        delete mockRequest.timings;
    });

    afterEach(() => {
        jest.useRealTimers();

        delete process.env.CROCT_SERVER_TIMING;
        Reflect.deleteProperty(globalThis, Symbol.for('@croct/plug-next/server-timing'));
    });

    it('should not time calls when disabled', () => {
        expect(startTiming('Croct evaluate')).toBeUndefined();
        expect(isTimingRender()).toBe(false);
        expect(mockRequest.timings).toBeUndefined();
    });

    it('should not share timings outside of a Server Component render', () => {
        process.env.CROCT_SERVER_TIMING = 'true';

        mockRequest.active = false;

        expect(startTiming('Croct evaluate')).toBeInstanceOf(Function);
        expect(isTimingRender()).toBe(false);
    });

    it('should share the timings of the request, including the ones recorded later', () => {
        process.env.CROCT_SERVER_TIMING = 'true';

        expect(isTimingRender()).toBe(true);

        startTiming('Croct evaluate')?.();

        const id = shareTimings();

        const stop = startTiming('Croct fetch home-hero@1');

        jest.advanceTimersByTime(250);

        stop?.();

        expect(claimTimings(id)).toEqual([
            {name: 'Croct evaluate', duration: 0},
            {name: 'Croct fetch home-hero@1', duration: 250},
        ]);
    });

    it('should keep the timings of each request apart', () => {
        process.env.CROCT_SERVER_TIMING = 'true';

        startTiming('Croct evaluate')?.();

        const firstId = shareTimings();

        delete mockRequest.timings;

        const secondId = shareTimings();

        expect(secondId).not.toBe(firstId);
        expect(claimTimings(firstId)).toHaveLength(1);
        expect(claimTimings(secondId)).toHaveLength(0);
    });

    it('should discard the timings that are never claimed', () => {
        process.env.CROCT_SERVER_TIMING = 'true';

        const id = shareTimings();

        jest.advanceTimersByTime(30_000);

        expect(claimTimings(id)).toBeUndefined();
        expect(claimTimings('unknown')).toBeUndefined();
    });
});
