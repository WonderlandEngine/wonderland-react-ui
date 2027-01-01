import type {Material} from '@wonderlandengine/api';
import {useInsertionEffect, useMemo} from 'react';

/* Wonderland Engine can't destroy materials, so clones of unmounted components are kept
 * here, by the material they were cloned from, for the next component that needs one. */
const unused = new WeakMap<Material, Material[]>();

type Accessors = Record<string, ((value?: unknown) => unknown) | undefined>;

/** Names of a material's parameters; `undefined` if it can't be reset. */
function getParameters(material: Material): Set<string> | undefined {
    return (material.constructor as unknown as {Parameters?: Set<string>}).Parameters;
}

/** Give a used clone the parameters that a new one would have. */
function resetClone(clone: Material, base: Material) {
    const [to, from] = [clone, base] as unknown as Accessors[];
    for (const name of getParameters(base) ?? []) {
        const suffix = name[0].toUpperCase() + name.slice(1);
        const value = from[`get${suffix}`]?.();
        /* The engine can't set fonts (no setter) or integer vectors, so those can't have
         * changed either. */
        if (value instanceof Uint32Array || value instanceof Int32Array) continue;
        to[`set${suffix}`]?.(value);
    }
}

function takeClone(base: Material): Material | null {
    const clone = unused.get(base)?.pop();
    if (!clone) return base.clone();
    resetClone(clone, base);
    return clone;
}

/**
 * A clone of `base` that belongs to the calling component until it is unmounted, `base`
 * changes or the clone isn't needed anymore. Then another component can get it.
 *
 * A clone made in a render that React discards is lost, e.g. in the first of the two renders
 * of each new component in strict mode (development only).
 *
 * @param base - The material to clone, e.g. from `MaterialContext`. It is never changed.
 * @param needed - Whether the component uses the clone; without, none is made.
 */
export function useMaterialClone(
    base: Material | null | undefined,
    needed = true
): Material | null {
    const clone = useMemo(() => (needed && base ? takeClone(base) : null), [base, needed]);
    /* Unlike layout effects, insertion effects are cleaned up only when the component is done
     * with the clone, and not also when strict mode runs effects twice or while React hides
     * the component, when another component could take the clone. */
    useInsertionEffect(() => {
        if (!clone || !base || !getParameters(base)) return;
        return () => {
            const clones = unused.get(base);
            if (clones) {
                clones.push(clone);
            } else {
                unused.set(base, [clone]);
            }
        };
    }, [base, clone]);
    return clone;
}
