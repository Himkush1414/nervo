import { randomBytes } from "node:crypto";
/** Crockford base32 alphabet used by ULIDs (no I, L, O, U). */
const ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
const TIME_LEN = 10;
const RANDOM_LEN = 16;
function encodeTime(ms) {
    if (!Number.isInteger(ms) || ms < 0 || ms > 2 ** 48 - 1) {
        throw new RangeError(`ULID time out of range: ${ms}`);
    }
    let out = "";
    let rest = ms;
    for (let i = 0; i < TIME_LEN; i++) {
        out = ALPHABET[rest % 32] + out;
        rest = Math.floor(rest / 32);
    }
    return out;
}
function randomChars() {
    const bytes = randomBytes(RANDOM_LEN);
    return Array.from(bytes, (b) => b % 32);
}
/**
 * Creates ULIDs that sort by creation time, even several in the same
 * millisecond: within one millisecond the random part is incremented, so
 * signals from one process keep their order in the event log.
 */
export function createUlidFactory(now = Date.now) {
    let lastTime = -1;
    let lastRandom = [];
    return () => {
        const time = now();
        if (time === lastTime) {
            lastRandom = increment(lastRandom);
        }
        else {
            lastTime = time;
            lastRandom = randomChars();
        }
        return encodeTime(time) + lastRandom.map((d) => ALPHABET[d]).join("");
    };
}
function increment(digits) {
    const next = [...digits];
    for (let i = next.length - 1; i >= 0; i--) {
        const d = next[i] ?? 0;
        if (d < 31) {
            next[i] = d + 1;
            return next;
        }
        next[i] = 0;
    }
    throw new RangeError("ULID random part overflowed within one millisecond");
}
/** Default process-wide ULID generator. */
export const ulid = createUlidFactory();
/** Reads the creation time (ms since epoch) back out of a ULID. */
export function ulidTime(id) {
    if (!isUlid(id))
        throw new TypeError(`Not a ULID: ${id}`);
    let ms = 0;
    for (const ch of id.slice(0, TIME_LEN)) {
        ms = ms * 32 + ALPHABET.indexOf(ch);
    }
    return ms;
}
/** True when the string has the shape of a ULID. */
export function isUlid(id) {
    return /^[0-9A-HJKMNP-TV-Z]{26}$/.test(id);
}
//# sourceMappingURL=ulid.js.map