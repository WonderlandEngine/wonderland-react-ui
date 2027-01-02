import {expect, test, type Page} from '@playwright/test';
import type {Object3D} from '@wonderlandengine/api';
import {openScenario} from './scenario';
import {readScene} from './scene';
import type {MountedGroup} from './scenarios/mount-cycles';

/** Mount each group in turn, waiting for a frame so that it is laid out and drawn. */
function mountGroups(page: Page, groups: MountedGroup[]) {
    return page.evaluate(async (groups) => {
        const engine = window.WL!;
        const counts: {meshes: number; materials: number}[] = [];
        for (const group of groups) {
            window.mountGroup!(group);
            await new Promise<void>((resolve) =>
                requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
            );
            counts.push({meshes: engine.meshes.count, materials: engine.materials.count});
        }
        return counts;
    }, groups);
}

test('mounting and unmounting components repeatedly keeps no meshes or materials', async ({
    page,
}) => {
    await openScenario(page, 'mount-cycles', 'Ready');
    const [initial] = await mountGroups(page, [null]);
    const [mounted, warm] = await mountGroups(page, ['styled', null]);
    expect((await readScene(page)).labels).toEqual(['Ready']);

    const cycles = 10;
    const counts = await mountGroups(
        page,
        Array.from({length: cycles}, () => ['styled', null] as const).flat()
    );
    test.info().annotations.push({
        type: 'counts',
        description: JSON.stringify({initial, mounted, warm, last: counts.at(-1)}),
    });

    expect(mounted.meshes).toBeGreaterThan(initial.meshes);
    expect(counts.filter((_, i) => i % 2 === 0)).toEqual(Array(cycles).fill(mounted));
    expect(counts.filter((_, i) => i % 2 === 1)).toEqual(Array(cycles).fill(warm));
    /* Unused materials stay allocated for reuse, but no mesh does. */
    expect(warm.meshes).toBe(initial.meshes);
});

test('reused materials do not show the style of their previous component', async ({
    page,
}) => {
    await openScenario(page, 'mount-cycles', 'Ready');
    /* The material parameters of the text and the 9-slice in the plain group. */
    const readPlain = () =>
        page.evaluate(() => {
            const engine = window.WL!;
            const found: {index: number; values: Record<string, unknown>}[] = [];
            const read = (material: any) => {
                const values: Record<string, unknown> = {};
                for (const name of material.constructor.Parameters as Set<string>) {
                    const value = material[`get${name[0].toUpperCase()}${name.slice(1)}`]();
                    values[name] = ArrayBuffer.isView(value)
                        ? Array.from(value as Float32Array)
                        : (value?.index ?? value);
                }
                found.push({index: material.index, values});
            };
            const visit = (object: Object3D) => {
                const text = object.getComponent(engine.TextComponent);
                if (text?.text === 'Plain') {
                    read(text.material);
                    const slice = object.parent!.children[0];
                    read(slice.findByNameDirect('mesh')[0].getComponent('mesh')!.material);
                }
                object.children.forEach(visit);
            };
            engine.scene.children.forEach(visit);
            return found;
        });

    await mountGroups(page, ['plain']);
    const fresh = await readPlain();
    expect(fresh).toHaveLength(2);

    await mountGroups(page, [null, 'styled', null, 'plain']);
    const reused = await readPlain();
    expect(reused.map(({values}) => values)).toEqual(fresh.map(({values}) => values));
});
