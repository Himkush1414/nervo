/** The package root: two levels up from src/core or dist/core. */
export declare const PACKAGE_ROOT: string;
/** Name and version from package.json, so there's one source of truth. */
export declare function packageInfo(): {
    name: string;
    version: string;
};
