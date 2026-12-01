/**
 * @jest-environment jsdom
 */

import {render} from '@testing-library/react';
import {renderToStaticMarkup} from 'react-dom/server';
import {useServerInsertedHTML} from 'next/navigation';
import {ServerTimings} from './ServerTimings';
import {claimTimings} from '@/serverTiming';

jest.mock(
    'next/navigation',
    () => ({
        __esModule: true,
        useServerInsertedHTML: jest.fn(),
    }),
);

jest.mock(
    '@/serverTiming',
    () => ({
        __esModule: true,
        claimTimings: jest.fn(),
    }),
);

describe('<ServerTimings />', () => {
    afterEach(() => {
        jest.resetAllMocks();
        document.body.innerHTML = '';
        Reflect.deleteProperty(window, 'croctTimings');
    });

    it('should write the timings recorded since the last flush as inert scripts', () => {
        const timings = [{name: 'Croct fetch </script>', duration: 1.5}];

        jest.mocked(claimTimings).mockReturnValue(timings);

        render(<ServerTimings id="1" />);

        expect(claimTimings).toHaveBeenCalledWith('1');

        const [flush] = jest.mocked(useServerInsertedHTML).mock.calls[0];

        expect(renderToStaticMarkup(flush())).toBe(
            '<script type="x-croct/timings">{"name":"Croct fetch \\u003c/script>","duration":1.5}</script>',
        );

        expect(renderToStaticMarkup(flush())).toBe('');

        timings.push({name: 'Croct evaluate', duration: 2});

        expect(renderToStaticMarkup(flush())).toBe(
            '<script type="x-croct/timings">{"name":"Croct evaluate","duration":2}</script>',
        );
    });

    it('should write nothing if the timings are no longer available', () => {
        render(<ServerTimings id="1" />);

        const [flush] = jest.mocked(useServerInsertedHTML).mock.calls[0];

        expect(flush()).toBeUndefined();
    });

    it('should move the timings from the document to the window', () => {
        const addScript = (content: string): void => {
            const script = document.createElement('script');

            script.type = 'x-croct/timings';
            script.textContent = content;

            document.body.append(script);
        };

        addScript('{"name":"Croct evaluate","duration":2}');

        const {unmount} = render(<ServerTimings id="1" />);

        addScript('{"name":"Croct fetch home-hero@1","duration":1.5}');

        document.dispatchEvent(new Event('DOMContentLoaded'));

        expect(Reflect.get(window, 'croctTimings')).toEqual([
            {name: 'Croct evaluate', duration: 2},
            {name: 'Croct fetch home-hero@1', duration: 1.5},
        ]);

        expect(document.querySelector('script')).toBeNull();

        unmount();

        addScript('{"name":"Croct evaluate","duration":3}');

        document.dispatchEvent(new Event('DOMContentLoaded'));

        expect(Reflect.get(window, 'croctTimings')).toHaveLength(2);
    });
});
