import {expect, test, type Page} from '@playwright/test';
import {clickSceneLabel, demoProject, openExample, readScene} from './scene';

test.beforeEach(async ({page}) => {
    // Keep the last presented frame readable. Otherwise the compositor can capture a
    // cleared WebGL buffer, which looks like a stable (but empty) canvas.
    await page.addInitScript(() => {
        const getContext = HTMLCanvasElement.prototype.getContext;
        HTMLCanvasElement.prototype.getContext = function (
            this: HTMLCanvasElement,
            type: string,
            attributes?: object
        ) {
            if (type === 'webgl' || type === 'webgl2') {
                attributes = {...attributes, preserveDrawingBuffer: true};
            }
            return getContext.call(this, type, attributes);
        } as typeof getContext;
    });
});

async function expectCanvasScreenshot(page: Page, name: string) {
    // Park the pointer away from the UI so hover styling doesn't leak into the image.
    await page.mouse.move(0, 0);
    await page.addStyleTag({content: '.xr-button-container, #version { display: none; }'});

    // Under SwiftShader, Wonderland keeps showing its loading screen after the scene
    // activates until the canvas is resized. Real GPUs don't need this nudge.
    const viewport = page.viewportSize()!;
    for (const height of [viewport.height + 1, viewport.height]) {
        await page.setViewportSize({...viewport, height});
        await page.waitForFunction((h) => window.WL!.canvas.clientHeight === h, height);
        await page.evaluate(
            () => new Promise((resolve) => window.WL!.scene.onPostRender.once(resolve))
        );
    }

    // The loading screen is animated and the scene is static, so the stability check in
    // toHaveScreenshot only passes once the real scene is on the canvas.
    await expect(page.locator('#canvas')).toHaveScreenshot(name);
}

test('initial UI matches the baseline', async ({page}) => {
    await openExample(page);
    await expectCanvasScreenshot(page, `${demoProject()}-initial.png`);
});

test('UI after adding an item matches the baseline', async ({page}) => {
    test.fixme(
        test.info().project.name === 'orthographic_worldspace',
        'Cursor rays are wrong for orthographic views (WonderlandEngine/components#77)'
    );
    await openExample(page);
    await clickSceneLabel(page, 'Add Item');
    await expect.poll(async () => (await readScene(page)).labels).toContain('Element 2');
    await expectCanvasScreenshot(page, `${demoProject()}-added-item.png`);
});
