import {Object3D, Texture} from '@wonderlandengine/api';
import React, {forwardRef, useContext, useLayoutEffect} from 'react';
import {MaterialContext, FlatMaterial} from './component-types.js';
import {Panel, PanelProps} from './Panel.js';
import {useMaterialClone} from './use-material-clone.js';

/**
 * An Image component that renders a textured panel with an image source.
 * Supports both URL strings and Texture objects as image sources.
 *
 * @component
 * @example
 * ```tsx
 * // Using a URL
 * <Image src="/path/to/image.png" width={100} height={100} />
 *
 * // Using a Texture object
 * <Image src={myTexture} width={100} height={100} />
 * ```
 *
 * @param {Object} props - The component props
 * @param {string | Texture} props.src - The image source, either a URL string or a Texture object
 * @param {Material | null} [props.material] - Optional custom material. If not provided, uses cloned textured panel material from context
 * @param {React.ReactNode} props.children - Child elements to render on top of the image
 * @param {React.Ref<Object3D>} ref - Forward ref to access the underlying 3D object
 * @returns {React.ReactElement} An image panel element
 */

export const Image = forwardRef<
    Object3D,
    React.PropsWithChildren<{src: string | Texture} & PanelProps>
>((props, ref) => {
    const context = useContext(MaterialContext);
    const clonedMaterial = useMaterialClone(context.panelMaterialTextured, !props.material);
    const mat = props.material ?? clonedMaterial;

    useLayoutEffect(() => {
        if (!mat) {
            throw new Error(
                'Image requires a textured material from props or MaterialContext.'
            );
        }

        let cancelled = false;
        const texture =
            typeof props.src === 'string'
                ? mat.engine.textures.load(props.src)
                : Promise.resolve(props.src);
        texture.then(
            (loadedTexture) => {
                if (!cancelled) {
                    (mat as unknown as FlatMaterial).flatTexture = loadedTexture;
                }
            },
            (error: unknown) => {
                if (!cancelled) {
                    console.error(`Failed to load image texture "${props.src}".`, error);
                }
            }
        );

        return () => {
            cancelled = true;
        };
    }, [mat, props.src]);

    return (
        <Panel {...props} material={mat} ref={ref}>
            {props.children}
        </Panel>
    );
});

Image.displayName = 'Image';
