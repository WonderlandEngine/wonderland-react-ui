import {expect, test} from '@playwright/test';
import {openScenario} from './scenario';
import {clickSceneLabel, readScene} from './scene';

// The Cursor in @wonderlandengine/components casts every ray from the camera position
// with a perspective unprojection, so clicks miss the UI under an orthographic camera.
test.beforeEach(({}, testInfo) => {
    test.fixme(
        testInfo.project.name === 'orthographic_worldspace',
        'Cursor rays are wrong for orthographic views (WonderlandEngine/components#77)'
    );
});

test('updates live text properties and releases a button when the pointer leaves it', async ({
    page,
}) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));

    await openScenario(page, 'renderer-fixes', 'Toggle');
    await expect.poll(async () => (await readScene(page)).labels).toContain('Initial');

    const initialText = await readScene(page, 'Initial');
    expect(initialText.alignment).toBe('Left');
    await clickSceneLabel(page, 'Toggle');

    await expect.poll(async () => (await readScene(page)).labels).toContain('Updated');
    /* Text changes during React's commit; alignment follows in the next layout pass */
    await expect
        .poll(async () => {
            const {alignment, wrapMode, effect} = await readScene(page, 'Updated');
            return {alignment, wrapMode, effect};
        })
        .toEqual({alignment: 'Right', wrapMode: 'Soft', effect: 'Shadow'});

    const canvas = page.locator('#canvas');
    const bounds = await canvas.boundingBox();
    const press = await readScene(page, 'Press');
    expect(bounds).not.toBeNull();
    expect(press.position).not.toBeNull();

    await page.mouse.move(bounds!.x + press.position!.x, bounds!.y + press.position!.y);
    await page.mouse.down();
    await page.mouse.move(bounds!.x + bounds!.width - 2, bounds!.y + bounds!.height - 2, {
        steps: 3,
    });
    await page.mouse.up();

    await expect.poll(async () => (await readScene(page)).labels).toContain('Released');
    expect(errors).toEqual([]);
});
