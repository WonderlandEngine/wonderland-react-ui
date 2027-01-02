import {expect, test} from '@playwright/test';
import {clickSceneLabel, openExample, readScene} from './scene';

// The Cursor in @wonderlandengine/components casts every ray from the camera position
// with a perspective unprojection, so clicks miss the UI under an orthographic camera.
test.beforeEach(({}, testInfo) => {
    test.fixme(
        testInfo.project.name === 'orthographic_worldspace',
        'Cursor rays are wrong for orthographic views (WonderlandEngine/components#77)'
    );
});

test('adding an item through the Wonderland canvas updates the scene', async ({page}) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));

    await openExample(page);
    const labels = async () => (await readScene(page)).labels;
    expect(await labels()).not.toContain('Element 2');

    await clickSceneLabel(page, 'Add Item');
    await expect.poll(labels).toContain('Element 2');
    expect(errors).toEqual([]);
});

test('adding multiple items appends each new item in order', async ({page}) => {
    await openExample(page);
    const labels = async () => (await readScene(page)).labels;

    await clickSceneLabel(page, 'Add Item');
    await expect.poll(labels).toContain('Element 2');
    await clickSceneLabel(page, 'Add Item');

    await expect
        .poll(labels)
        .toEqual(
            expect.arrayContaining(['Element 0', 'Element 1', 'Element 2', 'Element 3'])
        );
    expect((await labels()).filter((label) => label.startsWith('Element '))).toEqual([
        'Element 0',
        'Element 1',
        'Element 2',
        'Element 3',
    ]);
});

test('removing an item leaves the other items in the scene', async ({page}) => {
    await openExample(page);
    const labels = async () => (await readScene(page)).labels;

    await clickSceneLabel(page, 'Remove');

    await expect.poll(labels).not.toContain('Element 0');
    expect(await labels()).toContain('Element 1');
    expect(await labels()).toContain('Add Item');
});
