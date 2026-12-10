/** Converts string offsets to 1-based line and column numbers. */
export class LineIndex {
    #starts = [0];
    constructor(text) {
        for (let i = 0; i < text.length; i++)
            if (text.charCodeAt(i) === 10)
                this.#starts.push(i + 1);
    }
    at(offset) {
        let lo = 0;
        let hi = this.#starts.length - 1;
        while (lo < hi) {
            const mid = (lo + hi + 1) >> 1;
            if ((this.#starts[mid] ?? 0) <= offset)
                lo = mid;
            else
                hi = mid - 1;
        }
        return { line: lo + 1, col: offset - (this.#starts[lo] ?? 0) + 1 };
    }
}
//# sourceMappingURL=position.js.map