/** Converts string offsets to 1-based line and column numbers. */
export declare class LineIndex {
    #private;
    constructor(text: string);
    at(offset: number): {
        line: number;
        col: number;
    };
}
