const warned = new Set<string>();

/**
 * Log a warning once per `key`, to point out setup mistakes without flooding the console
 * on every render.
 */
export function warnOnce(key: string, message: string) {
    if (warned.has(key)) return;
    warned.add(key);
    console.warn(message);
}

/**
 * Warn once that a component has no material to draw with: it got none in its props and
 * found none in `MaterialContext`, so it renders nothing visible.
 */
export function warnMissingMaterial(component: string, contextMaterial: string) {
    warnOnce(
        `missing-material:${component}`,
        `${component} has no material and renders nothing visible. Pass \`material\`, or ` +
            `wrap the tree returned by render() in ` +
            `<MaterialContext.Provider value={this}> so it can use \`${contextMaterial}\`.`
    );
}

/** Forget which warnings were logged. For tests. */
export function resetWarnings() {
    warned.clear();
}
