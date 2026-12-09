# Native RocketSim overlay

`fetch-rocketsim.sh` checks out a pinned RocketSim revision, verifies `BASE_COMMIT` and copies the tracked files in this directory over the corresponding upstream files. The fetched `native/rocketsim/` tree is disposable; do not rely on untracked edits there.

The modified Arena sources add optional ball participation, support-aware ball sleeping and custom boost pads in THE_VOID. Disabled balls are removed from the collision world rather than just marked non-responsive: a closer ray hit could otherwise hide the supporting surface from the wheel raycast. An enabled unsupported ball must remain awake even at zero velocity. These are AirDojo modifications to upstream RocketSim; see [third-party notices](../../../THIRD_PARTY_NOTICES.md).

When updating the engine, keep the overlay paths and upstream revision aligned. Re-diff modified files against the new upstream revision before changing the pin. Rebuild the native reference harness and WASM and run regression tests as described in the [physics guide](../../../docs/physics.md).
