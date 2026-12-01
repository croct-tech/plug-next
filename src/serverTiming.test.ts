import {preload} from 'react-dom';
import {startTiming} from '@/serverTiming';

jest.mock(
    'react-dom',
    () => ({
        __esModule: true,
        preload: jest.fn(),
    }),
);

describe('serverTiming', () => {
    beforeEach(() => {
        jest.useFakeTimers();
    });

    afterEach(() => {
        jest.useRealTimers();
        jest.restoreAllMocks();
        jest.clearAllMocks();

        delete process.env.CROCT_SERVER_TIMING;
        delete process.env.NEXT_PHASE;
    });

    it('should not time calls when disabled', () => {
        expect(startTiming({type: 'evaluate'})).toBeUndefined();
    });

    it('should report the elapsed time as a resource hint that is never loaded', () => {
        process.env.CROCT_SERVER_TIMING = 'true';

        const stop = startTiming({type: 'fetch', slot: 'home-hero@1'});

        jest.advanceTimersByTime(250);

        stop?.();

        expect(preload).toHaveBeenCalledTimes(1);

        const [href, options] = jest.mocked(preload).mock.calls[0];

        expect(href).not.toContain('"');
        expect(decodeURIComponent(href)).toMatch(
            /^data:x-croct\/timings,\{"type":"fetch","slot":"home-hero@1","elapsedMs":250\}#[\d.]+$/,
        );

        expect(options).toEqual({as: 'fetch', type: 'x-croct/timings', media: 'not all'});
    });

    it('should report equal timings as distinct hints', () => {
        process.env.CROCT_SERVER_TIMING = 'true';

        startTiming({type: 'evaluate'})?.();

        jest.advanceTimersByTime(1);

        startTiming({type: 'evaluate'})?.();

        const [[first], [second]] = jest.mocked(preload).mock.calls;

        expect(first).toContain('%22elapsedMs%22%3A0%7D#');
        expect(second).toContain('%22elapsedMs%22%3A0%7D#');
        expect(second).not.toBe(first);
    });

    it('should log the timings instead of reporting them when prerendering', () => {
        process.env.CROCT_SERVER_TIMING = 'true';
        process.env.NEXT_PHASE = 'phase-production-build';

        const log = jest.spyOn(console, 'log').mockImplementation();

        startTiming({type: 'evaluate'})?.();

        expect(log).toHaveBeenCalledWith('Croct timing: {"type":"evaluate","elapsedMs":0}');
        expect(preload).not.toHaveBeenCalled();
    });
});
