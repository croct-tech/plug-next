'use client';

import type {ReactNode} from 'react';
import {useEffect} from 'react';
// eslint-disable-next-line import-x/extensions -- Extension needed to work on both CJS and ESM
import {useServerInsertedHTML} from 'next/navigation.js';
import type {Timing} from '@/serverTiming';
import {claimTimings} from '@/serverTiming';

const SCRIPT_TYPE = 'x-croct/timings';

function collect(): void {
    const target = window as Window & {croctTimings?: Timing[]};

    document.querySelectorAll(`script[type="${SCRIPT_TYPE}"]`).forEach(script => {
        (target.croctTimings ??= []).push(JSON.parse(script.textContent ?? ''));
        script.remove();
    });
}

/**
 * Writes the timings of the current request to the HTML stream as inert scripts, outside
 * of the React tree, then moves them to `window.croctTimings` in the browser.
 *
 * @internal
 */
export function ServerTimings({id}: {id: string}): ReactNode {
    // Claimed while rendering so that the timings outlive the registry entry.
    const timings = claimTimings(id);

    useServerInsertedHTML(
        () => timings?.splice(0).map(
            (timing, index) => (
                <script
                    // eslint-disable-next-line react/no-array-index-key -- Rendered once, never reordered.
                    key={index}
                    type={SCRIPT_TYPE}
                    // eslint-disable-next-line react/no-danger -- Escaped, as slot IDs are caller input.
                    dangerouslySetInnerHTML={{__html: JSON.stringify(timing).replace(/</g, '\\u003c')}}
                />
            ),
        ),
    );

    useEffect(
        () => {
            collect();

            // Streamed renders keep adding timings until the document is complete.
            document.addEventListener('DOMContentLoaded', collect);

            return () => document.removeEventListener('DOMContentLoaded', collect);
        },
        [],
    );

    return null;
}
