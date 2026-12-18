# wildbg in WebAssembly

Built from https://github.com/carsten-wenderdel/wildbg (commit d000b0e, Nov 2026),
crate `crates/wildbg-wasm`, licensed MIT or Apache-2.0 (copies here). Used only as
the offline fallback engine (`../offline.ts`).

To rebuild (Rust with the `wasm32-unknown-unknown` target, and `wasm-bindgen-cli`
at the version in wildbg's Cargo.lock):

```sh
git clone https://github.com/carsten-wenderdel/wildbg && cd wildbg
CARGO_PROFILE_RELEASE_LTO=true CARGO_PROFILE_RELEASE_OPT_LEVEL=3 \
CARGO_PROFILE_RELEASE_STRIP=true CARGO_PROFILE_RELEASE_CODEGEN_UNITS=1 \
CARGO_PROFILE_RELEASE_PANIC=abort \
  cargo build --release -p wildbg-wasm --target wasm32-unknown-unknown
wasm-bindgen --target web --out-dir out --remove-name-section --remove-producers-section \
  target/wasm32-unknown-unknown/release/wildbg_wasm.wasm
cp out/wildbg_wasm.js out/wildbg_wasm.d.ts out/wildbg_wasm_bg.wasm <this folder>
```
