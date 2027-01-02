import {afterEach, describe, expect, it, vi} from 'vitest';
import {resetWarnings, warnMissingMaterial, warnOnce} from '../../js/components/warn.js';

describe('warnOnce', () => {
    afterEach(() => {
        resetWarnings();
        vi.restoreAllMocks();
    });

    it('logs each key once', () => {
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
        warnOnce('a', 'first');
        warnOnce('a', 'again');
        warnOnce('b', 'other');
        expect(warn.mock.calls).toEqual([['first'], ['other']]);
    });

    it('names the component and the context material it looked for', () => {
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
        warnMissingMaterial('Panel', 'panelMaterial');
        warnMissingMaterial('Panel', 'panelMaterial');
        expect(warn).toHaveBeenCalledOnce();
        expect(warn.mock.calls[0][0]).toMatch(/^Panel has no material.*`panelMaterial`/);
        expect(warn.mock.calls[0][0]).toContain('<MaterialContext.Provider value={this}>');
    });
});
