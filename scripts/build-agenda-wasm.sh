#!/bin/sh
set -eu
cd "$(dirname "$0")/.."

rustc --edition=2024 --crate-type=cdylib --target=wasm32-unknown-unknown \
  -C opt-level=3 -C panic=abort -C strip=symbols -C link-arg=-zstack-size=32768 \
  native/agenda-dates/lib.rs -o native/agenda-dates/agenda-dates.wasm
