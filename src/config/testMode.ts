import {getEnvValue} from '@/config/env';

/**
 * Checks whether test mode is enabled, in which case no event is sent.
 *
 * It follows the same rule as the browser SDK: the `NEXT_PUBLIC_CROCT_TEST` variable
 * when set, or else whether the code runs in a test environment.
 *
 * @internal
 */
export function isTestMode(): boolean {
    const flag = getEnvValue(process.env.NEXT_PUBLIC_CROCT_TEST);

    if (flag !== undefined) {
        return flag === 'true';
    }

    if (process.env.CROCT_TEST_MODE !== undefined) {
        return process.env.CROCT_TEST_MODE === 'true';
    }

    return process.env.NODE_ENV === 'test';
}
