import {expect, test, type Page} from '@playwright/test';
import type {
    Alignment,
    Object3D,
    TextComponent,
    TextEffect,
    TextWrapMode,
    ViewComponent,
    WonderlandEngine,
} from '@wonderlandengine/api';

declare global {
    interface Window {
        WL?: WonderlandEngine & {
            Alignment: typeof Alignment;
            TextComponent: typeof TextComponent;
            TextEffect: typeof TextEffect;
            TextWrapMode: typeof TextWrapMode;
            ViewComponent: typeof ViewComponent;
        };
    }
}

/** The demo project under test: `ReactUi_<name>.wlp`, the Playwright project's name. */
export function demoProject() {
    return test.info().project.name;
}

export function readScene(page: Page, clickLabel?: string, occurrence = 0) {
    return page.evaluate(
        ({label, labelOccurrence}) => {
            const engine = window.WL;
            // The object carrying the react-ui component; projects name it differently.
            const findUi = (objects: Object3D[]): Object3D | undefined => {
                for (const object of objects) {
                    if (object.getComponent('react-ui')) {
                        return object;
                    }
                    const found = findUi(object.children);
                    if (found) {
                        return found;
                    }
                }
            };
            const root = engine && findUi(engine.scene.children);
            if (!engine || !root) {
                return {
                    labels: [],
                    position: null,
                    alignment: null,
                    wrapMode: null,
                    effect: null,
                };
            }

            const {TextComponent, ViewComponent} = engine;
            const nodes: TextComponent[] = [];
            function visit(object: Object3D) {
                const text = object.getComponent(TextComponent);
                if (text?.active) {
                    nodes.push(text);
                }
                object.children.forEach(visit);
            }
            visit(root);

            const labels = nodes.map((node) => node.text);
            const target = nodes.filter((node) => node.text === label)[labelOccurrence];
            if (!target) {
                return {
                    labels,
                    position: null,
                    alignment: null,
                    wrapMode: null,
                    effect: null,
                };
            }

            const view = engine.scene
                .findByName('NonVrCamera', true)[0]
                ?.getComponent(ViewComponent);
            if (!view) {
                throw new Error('The packaged example has no desktop camera');
            }

            // Project the center of the 3D label into canvas CSS pixels for a real mouse click.
            const [left, bottom, right, top] = target.getBoundingBoxForText(target.text);
            // transformPointWorld applies rotation and translation only, so scale first.
            const [scale] = target.object.getScalingWorld();
            const world = target.object.transformPointWorld(
                new Float32Array([
                    ((left + right) / 2) * scale,
                    ((bottom + top) / 2) * scale,
                    0,
                ])
            );
            const [x, y, z] = view.object.transformPointInverseWorld(world);
            const m = view.projectionMatrix;
            const clipX = m[0] * x + m[4] * y + m[8] * z + m[12];
            const clipY = m[1] * x + m[5] * y + m[9] * z + m[13];
            const clipW = m[3] * x + m[7] * y + m[11] * z + m[15];
            const bounds = engine.canvas.getBoundingClientRect();
            return {
                labels,
                alignment: engine.Alignment[target.alignment],
                wrapMode: engine.TextWrapMode[target.wrapMode],
                effect: engine.TextEffect[target.effect],
                position: {
                    x: ((clipX / clipW + 1) * bounds.width) / 2,
                    y: ((1 - clipY / clipW) * bounds.height) / 2,
                },
            };
        },
        {label: clickLabel, labelOccurrence: occurrence}
    );
}

export async function clickSceneLabel(page: Page, label: string, occurrence = 0) {
    const canvas = page.locator('#canvas');
    const {position} = await readScene(page, label, occurrence);
    if (!position) {
        throw new Error(`"${label}" did not have a projected canvas position`);
    }
    await canvas.hover({position});
    await page.evaluate(
        () =>
            new Promise<void>((resolve) => {
                requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
            })
    );

    const settled = await readScene(page, label, occurrence);
    if (!settled.position) {
        throw new Error(`"${label}" disappeared before the canvas click`);
    }
    await canvas.click({position: settled.position});
}

export async function openExample(page: Page) {
    await page.goto('/');
    await expect(page.locator('#canvas')).toBeVisible();
    await expect
        .poll(() => readScene(page).then((scene) => scene.labels), {timeout: 15_000})
        .toEqual(expect.arrayContaining(['Add Item', 'Element 0', 'Element 1']));
}
