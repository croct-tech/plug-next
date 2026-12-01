'use client';

import {useEffect} from 'react';
import type {Timing} from '@/serverTiming';
import {TIMING_TYPE} from '@/serverTiming';

// The same hint can reach the document twice, in the HTML and in the data used to hydrate it.
const collected = new Set<string>();

function collect(): void {
    const target = window as Window & {croctTimings?: Timing[]};

    document.querySelectorAll(`link[type="${TIMING_TYPE}"]`).forEach(link => {
        const href = link.getAttribute('href') ?? '';

        if (!collected.has(href)) {
            collected.add(href);

            (target.croctTimings ??= []).push(
                JSON.parse(decodeURIComponent(href.slice(href.indexOf(',') + 1, href.lastIndexOf('#')))),
            );
        }

        link.remove();
    });
}

/**
 * Moves the timings reported by the server from the document to `window.croctTimings`.
 *
 * @internal
 */
export function ServerTimings(): null {
    useEffect(
        () => {
            collect();

            // React adds the hints of client-side navigations and hydration to the head.
            const observer = new MutationObserver(collect);

            observer.observe(document.head, {childList: true});

            // Streamed renders also add them to the body until the document is complete.
            document.addEventListener('DOMContentLoaded', collect);

            return () => {
                observer.disconnect();
                document.removeEventListener('DOMContentLoaded', collect);
            };
        },
        [],
    );

    return null;
}
