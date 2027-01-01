import process from 'node:process';
import {isTestMode} from '@/config/testMode';

describe('isTestMode', () => {
    const originalEnv = process.env;

    beforeEach(() => {
        process.env = {...originalEnv};

        delete process.env.NEXT_PUBLIC_CROCT_TEST;
        delete process.env.CROCT_TEST_MODE;

        Object.assign(process.env, {NODE_ENV: 'production'});
    });

    afterEach(() => {
        process.env = originalEnv;
    });

    it('should be disabled outside a test environment', () => {
        expect(isTestMode()).toBe(false);
    });

    it('should be enabled in a test environment', () => {
        Object.assign(process.env, {NODE_ENV: 'test'});

        expect(isTestMode()).toBe(true);
    });

    it('should be enabled when the environment variable is true', () => {
        process.env.NEXT_PUBLIC_CROCT_TEST = 'true';

        expect(isTestMode()).toBe(true);
    });

    it('should be disabled in a test environment when the environment variable is false', () => {
        Object.assign(process.env, {NODE_ENV: 'test'});
        process.env.NEXT_PUBLIC_CROCT_TEST = 'false';

        expect(isTestMode()).toBe(false);
    });

    it('should ignore an empty environment variable', () => {
        Object.assign(process.env, {NODE_ENV: 'test'});
        process.env.NEXT_PUBLIC_CROCT_TEST = '';

        expect(isTestMode()).toBe(true);
    });

    it.each([
        ['true', 'production', true],
        ['false', 'test', false],
    ])('should follow CROCT_TEST_MODE=%s over NODE_ENV=%s', (mode, environment, expected) => {
        process.env.CROCT_TEST_MODE = mode;
        Object.assign(process.env, {NODE_ENV: environment});

        expect(isTestMode()).toBe(expected);
    });
});
