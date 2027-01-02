import {resolve} from 'node:path';
import {expect, type Page} from '@playwright/test';
import {build} from 'esbuild';
import {demoProject, readScene} from './scene';

export async function openScenario(page: Page, name: string, initialLabel: string) {
    const project = demoProject();
    const entry = resolve(`examples/demo/entries/${project}/index.js`);
    const {outputFiles} = await build({
        entryPoints: [entry],
        bundle: true,
        write: false,
        format: 'esm',
        // Use the packaged import map so the runtime and components share one API.
        external: ['@wonderlandengine/api'],
        alias: {
            '@wonderlandengine/components': require.resolve('@wonderlandengine/components'),
            '@wonderlandengine/react-ui/components': resolve(
                'packages/react-ui/js/components.ts'
            ),
            '@wonderlandengine/react-ui': resolve('packages/react-ui/js/index.ts'),
        },
        plugins: [
            {
                name: 'scenario-host',
                setup(build) {
                    // Replace only the component imported by the editor's bootstrap.
                    build.onResolve({filter: /\/js\/react-ui\.tsx$/}, ({importer}) => {
                        if (importer === entry) {
                            return {path: resolve('test/e2e/scenarios', `${name}.tsx`)};
                        }
                    });
                },
            },
        ],
    });

    await page.route(`**/ReactUi_${project}-bundle.js*`, (route) =>
        route.fulfill({contentType: 'text/javascript', body: outputFiles[0].text})
    );
    await page.goto('/');
    await expect
        .poll(async () => (await readScene(page)).labels, {timeout: 15_000})
        .toContain(initialLabel);
}
