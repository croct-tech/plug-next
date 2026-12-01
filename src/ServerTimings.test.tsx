/**
 * @jest-environment jsdom
 */

import {render, waitFor} from '@testing-library/react';
import {ServerTimings} from './ServerTimings';

describe('<ServerTimings />', () => {
    function addHint(parent: HTMLElement, timing: string, start: number): void {
        const link = document.createElement('link');

        link.rel = 'preload';
        link.type = 'x-croct/timings';
        link.setAttribute('href', `data:x-croct/timings,${encodeURIComponent(timing)}#${start}`);

        parent.append(link);
    }

    it('should move the timings from the document to the window', async () => {
        addHint(document.head, '{"type":"evaluate","elapsedMs":2}', 1);
        addHint(document.body, '{"type":"fetch","slot":"home-hero@1","elapsedMs":1.5}', 2);

        const {unmount} = render(<ServerTimings />);

        expect(Reflect.get(window, 'croctTimings')).toEqual([
            {type: 'evaluate', elapsedMs: 2},
            {type: 'fetch', slot: 'home-hero@1', elapsedMs: 1.5},
        ]);

        // Hydration repeats the hints of the HTML, client-side navigations add new ones.
        addHint(document.head, '{"type":"evaluate","elapsedMs":2}', 1);
        addHint(document.head, '{"type":"evaluate","elapsedMs":2}', 3);

        await waitFor(() => expect(Reflect.get(window, 'croctTimings')).toHaveLength(3));

        addHint(document.body, '{"type":"evaluate","elapsedMs":4}', 4);

        document.dispatchEvent(new Event('DOMContentLoaded'));

        expect(Reflect.get(window, 'croctTimings')).toHaveLength(4);
        expect(document.querySelector('link')).toBeNull();

        unmount();

        addHint(document.head, '{"type":"evaluate","elapsedMs":5}', 5);

        document.dispatchEvent(new Event('DOMContentLoaded'));

        await Promise.resolve();

        expect(Reflect.get(window, 'croctTimings')).toHaveLength(4);
    });
});
