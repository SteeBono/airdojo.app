# Orientation and exercise math

`orientation.ts`, `conventions.ts` and `vectorMath.ts` define the orientation and vector helpers shared by trainers. `dynamicRotation.ts`, `targeting.ts`, `exerciseGenerator.ts` and `validation.ts` implement target generation and evaluation. Use these pure functions for new orientation exercises and keep UI or WebGL dependencies out of their tests.

See [coordinate conventions](../../docs/architecture.md#coordinate-boundary) for the physics-to-render conversion and [practice modes](../../docs/practice.md) for integrating a new exercise.
