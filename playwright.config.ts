import {existsSync} from 'node:fs';
import {join, resolve} from 'node:path';
import {defineConfig} from '@playwright/test';

/* Every Wonderland project in examples/demo; each runs the whole suite as its own
 * Playwright project, named after the project (ReactUi_<name>.wlp). */
const demoProjects = [
    'worldspace',
    'screenspace',
    'orthographic_worldspace',
    'orthographic_screenspace',
    'worldspace_physx',
];

/* WLE_DEPLOY_DIR tests one existing package (CI); WLE_PROJECT says which project it is.
 * Otherwise every project packaged into examples/demo/deploy/<name> is tested. */
const packages = process.env.WLE_DEPLOY_DIR
    ? [
          {
              name: process.env.WLE_PROJECT ?? 'worldspace',
              dir: resolve(process.env.WLE_DEPLOY_DIR),
          },
      ]
    : demoProjects
          .map((name) => ({name, dir: resolve('examples', 'demo', 'deploy', name)}))
          .filter(({dir}) => existsSync(join(dir, 'index.html')));

if (packages.length === 0) {
    throw new Error(
        'No packaged Wonderland example in examples/demo/deploy. See the README.'
    );
}
for (const {dir} of packages) {
    if (!existsSync(join(dir, 'index.html'))) {
        throw new Error(`No packaged Wonderland example at ${dir}. See the README.`);
    }
}

const servers = packages.map((pkg, i) => ({...pkg, url: `http://127.0.0.1:${4173 + i}`}));

export default defineConfig({
    testDir: './test/e2e',
    // The canvas is rendered by SwiftShader, so one baseline is shared by every OS.
    snapshotPathTemplate: '{testDir}/__screenshots__/{testFilePath}/{arg}{ext}',
    expect: {
        toHaveScreenshot: {maxDiffPixels: 100},
    },
    use: {
        viewport: {width: 1280, height: 900},
        trace: 'retain-on-failure',
        launchOptions: {args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']},
    },
    projects: servers.map(({name, url}) => ({name, use: {baseURL: url}})),
    webServer: servers.map(({dir, url}) => ({
        command: `http-server . -a 127.0.0.1 -p ${new URL(url).port} -c-1`,
        cwd: dir,
        url,
    })),
});
