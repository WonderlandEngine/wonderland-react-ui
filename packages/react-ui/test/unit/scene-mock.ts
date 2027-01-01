import {
    MeshAttribute,
    TextComponent,
    type Mesh,
    type Object3D,
    type Scene,
    type WonderlandEngine,
} from '@wonderlandengine/api';
import {vi} from 'vitest';
import {mock} from 'vitest-mock-extended';
import type {ReactComp} from '../../js/renderer.js';

/** An object that keeps its children and components like the engine does. */
export function createSceneObject() {
    const components = new Map<unknown, any[]>();
    const children: any[] = [];
    let parent: any = null;
    const object: any = {
        isDestroyed: false,
        children,
        resetPositionRotation: vi.fn(),
        resetScaling: vi.fn(),
        setPositionLocal: vi.fn(),
        setScalingLocal: vi.fn(),
        destroy: vi.fn(() => {
            object.isDestroyed = true;
            children.forEach((child) => child.destroy());
        }),
        findByNameDirect: vi.fn((name: string) =>
            children.filter((child) => child.name === name)
        ),
        getComponent: vi.fn((type: unknown, index = 0) => components.get(type)?.[index]),
        addComponent: vi.fn((type: unknown, options: Record<string, any> = {}) => {
            const values = components.get(type) ?? [];
            const component =
                type === TextComponent
                    ? {
                          ...options,
                          getBoundingBox: vi.fn(() => new Float32Array(4)),
                          getBoundingBoxForText: vi.fn(() => new Float32Array(4)),
                      }
                    : {mesh: null, material: null, active: true};
            values.push(component);
            components.set(type, values);
            return component;
        }),
    };
    Object.defineProperty(object, 'parent', {
        get: () => parent,
        set: (value) => {
            if (parent) {
                const index = parent.children.indexOf(object);
                if (index >= 0) parent.children.splice(index, 1);
            }
            parent = value;
            if (parent && !parent.children.includes(object)) parent.children.push(object);
        },
    });
    return object as Object3D;
}

/** A UI component whose engine creates the above objects, and meshes that can be destroyed. */
export function createOwner() {
    const owner = mock<ReactComp>();
    const engine = mock<WonderlandEngine>();
    const scene = mock<Scene>();
    scene.addObject = vi.fn((parent?: Object3D) => {
        const object = createSceneObject();
        if (parent) object.parent = parent;
        return object;
    });
    engine.scene = scene;
    engine.meshes.create = vi.fn(({vertexCount}: {vertexCount: number}) => {
        const positions = {set: vi.fn(), get: vi.fn()};
        const mesh = {
            vertexCount,
            isDestroyed: false,
            attribute: vi.fn((attribute: MeshAttribute) =>
                attribute === MeshAttribute.Position ? positions : undefined
            ),
            update: vi.fn(),
            destroy: vi.fn(() => (mesh.isDestroyed = true)),
        };
        return mesh as unknown as Mesh;
    });
    owner.engine = engine;
    owner.object = createSceneObject();
    owner.scaling = [1, 1];
    owner.needsUpdate = false;
    owner.renderCallback = vi.fn();
    owner.setContext = vi.fn();
    return owner;
}
