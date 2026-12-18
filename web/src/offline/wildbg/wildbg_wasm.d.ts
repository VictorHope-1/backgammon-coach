/* tslint:disable */
/* eslint-disable */

export class Wildbg {
    free(): void;
    [Symbol.dispose](): void;
    analyze(pips: Int8Array, die_one: number, die_two: number, one_pointer: boolean): any;
    cube_info(pips: Int8Array): any;
    evaluate(pips: Int8Array): any;
    constructor();
    result(pips: Int8Array): string;
}

export function starting_position(): Int8Array;

export function wildbg_revision(): string;

export function wildbg_version(): string;

export type InitInput = RequestInfo | URL | Response | BufferSource | WebAssembly.Module;

export interface InitOutput {
    readonly memory: WebAssembly.Memory;
    readonly __wbg_wildbg_free: (a: number, b: number) => void;
    readonly starting_position: (a: number) => void;
    readonly wildbg_analyze: (a: number, b: number, c: number, d: number, e: number, f: number, g: number) => void;
    readonly wildbg_cube_info: (a: number, b: number, c: number, d: number) => void;
    readonly wildbg_evaluate: (a: number, b: number, c: number, d: number) => void;
    readonly wildbg_new: (a: number) => void;
    readonly wildbg_result: (a: number, b: number, c: number, d: number) => void;
    readonly wildbg_revision: (a: number) => void;
    readonly wildbg_version: (a: number) => void;
    readonly __wbindgen_export: (a: number, b: number) => number;
    readonly __wbindgen_export2: (a: number, b: number, c: number, d: number) => number;
    readonly __wbindgen_export3: (a: number, b: number, c: number) => void;
    readonly __wbindgen_export4: (a: number) => void;
    readonly __wbindgen_add_to_stack_pointer: (a: number) => number;
}

export type SyncInitInput = BufferSource | WebAssembly.Module;

/**
 * Instantiates the given `module`, which can either be bytes or
 * a precompiled `WebAssembly.Module`.
 *
 * @param {{ module: SyncInitInput }} module - Passing `SyncInitInput` directly is deprecated.
 *
 * @returns {InitOutput}
 */
export function initSync(module: { module: SyncInitInput } | SyncInitInput): InitOutput;

/**
 * If `module_or_path` is {RequestInfo} or {URL}, makes a request and
 * for everything else, calls `WebAssembly.instantiate` directly.
 *
 * @param {{ module_or_path: InitInput | Promise<InitInput> }} module_or_path - Passing `InitInput` directly is deprecated.
 *
 * @returns {Promise<InitOutput>}
 */
export default function __wbg_init (module_or_path?: { module_or_path: InitInput | Promise<InitInput> } | InitInput | Promise<InitInput>): Promise<InitOutput>;
