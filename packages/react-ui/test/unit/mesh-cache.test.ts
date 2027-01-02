import {describe, expect, it, vi} from 'vitest';
import type {Mesh} from '@wonderlandengine/api';
import {MeshCache} from '../../js/helpers/mesh-cache.js';

const createMesh = () => ({destroy: vi.fn(), isDestroyed: false}) as unknown as Mesh;

describe('MeshCache', () => {
    it('shares equal meshes and destroys them with their last owner', () => {
        const cache = new MeshCache();
        const create = vi.fn(createMesh);
        const a = cache.update(null, 'panel', {w: 1}, create);
        const b = cache.update(null, 'panel', {w: 1}, create);
        expect(b.mesh).toBe(a.mesh);
        expect(create).toHaveBeenCalledOnce();
        expect(cache.update(null, 'outline', {w: 1}, create).mesh).not.toBe(a.mesh);

        cache.release(a);
        expect(a.mesh.destroy).not.toHaveBeenCalled();
        cache.release(b);
        expect(a.mesh.destroy).toHaveBeenCalledOnce();
        expect(cache.size).toBe(1);
    });

    it('writes into the old mesh only if nothing else shows it', () => {
        const cache = new MeshCache();
        const create = vi.fn((old: Mesh | null) => old ?? createMesh());
        const a = cache.update(null, 'panel', {w: 1}, create);
        const first = a.mesh;
        const resized = cache.update(a, 'panel', {w: 2}, create);
        expect(resized.mesh).toBe(first);

        const b = cache.update(null, 'panel', {w: 2}, create);
        const changed = cache.update(b, 'panel', {w: 3}, create);
        expect(changed.mesh).not.toBe(first);
        expect(first.destroy).not.toHaveBeenCalled();
        /* The old size is not in the cache anymore */
        expect(cache.update(null, 'panel', {w: 1}, create).mesh).not.toBe(first);
    });

    it('destroys a mesh that can not be written into', () => {
        const cache = new MeshCache();
        const a = cache.update(null, 'panel', {segments: 1}, createMesh);
        const first = a.mesh;
        cache.update(a, 'panel', {segments: 2}, createMesh);
        expect(first.destroy).toHaveBeenCalledOnce();
        expect(cache.size).toBe(1);
    });
});
