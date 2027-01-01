import type {Mesh} from '@wonderlandengine/api';

function destroyMesh(mesh: Mesh) {
    if (!mesh.isDestroyed) mesh.destroy();
}

/** A generated mesh and how many owners show it. */
export interface MeshEntry {
    mesh: Mesh;
    key: string;
    owners: number;
}

/**
 * Generated meshes by what they were generated from, so that equal nodes share one mesh.
 * A mesh is destroyed when its last owner releases it.
 */
export class MeshCache {
    private _entries = new Map<string, MeshEntry>();

    get size(): number {
        return this._entries.size;
    }

    /**
     * Get the mesh for `params`, in place of the one that the owner has now.
     *
     * @param current - What the owner got before, `null` or `undefined` if nothing.
     * @param type - Name of the function that `create` calls.
     * @param params - Everything that the mesh depends on, always in the same order.
     * @param create - Creates the mesh, or writes it into the given one if it fits.
     */
    update(
        current: MeshEntry | null | undefined,
        type: string,
        params: Record<string, number | boolean>,
        create: (oldMesh: Mesh | null) => Mesh
    ): MeshEntry {
        const key = `${type}:${Object.values(params).join()}`;
        if (current?.key === key) return current;

        const existing = this._entries.get(key);
        if (existing) {
            existing.owners++;
            this.release(current);
            return existing;
        }

        /* E.g. a panel whose size is animated: write into its mesh instead of a new one. */
        if (current?.owners === 1) {
            const mesh = create(current.mesh);
            if (mesh !== current.mesh) destroyMesh(current.mesh);
            this._entries.delete(current.key);
            current.mesh = mesh;
            current.key = key;
            this._entries.set(key, current);
            return current;
        }

        const entry = {mesh: create(null), key, owners: 1};
        this._entries.set(key, entry);
        this.release(current);
        return entry;
    }

    /** Give up a mesh; the owner must not show it anymore. */
    release(entry: MeshEntry | null | undefined) {
        if (!entry || --entry.owners > 0) return;
        this._entries.delete(entry.key);
        destroyMesh(entry.mesh);
    }
}
