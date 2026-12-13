#!/usr/bin/env python3
"""Opt-in native bridge patch. Refuses unexpected revisions before writing either file."""
import argparse
from pathlib import Path

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('--root', type=Path, default=Path.cwd())
parser.add_argument('--apply', action='store_true', help='write the checked changes; default is dry run')
args = parser.parse_args()

header = Path('scripts/physics/common/PhysicsWorldSetup.h')
bridge = Path('scripts/physics/bridge/bridge.cpp')

def replace_once(text, old, new):
    if text.count(old) != 1:
        raise ValueError(f'expected exactly one anchor: {old[:130]!r}')
    return text.replace(old, new, 1)

def patch_header(s):
    s = replace_once(s, '#include "../../libsrc/bullet3-3.24/BulletCollision/CollisionShapes/btTriangleMesh.h"',
        '#include "../../libsrc/bullet3-3.24/BulletCollision/CollisionShapes/btTriangleMesh.h"\n'
        '#include "../../libsrc/bullet3-3.24/BulletCollision/CollisionDispatch/btInternalEdgeUtility.h"')
    s = replace_once(s, '\tbool usedAsTopLevelBody = false;\n};',
        '\tbool usedAsTopLevelBody = false;\n\tbtTriangleInfoMap* ownedTriangleInfoMap = nullptr;\n};')
    start = s.index('inline ShapeHandle MakeTriangleMeshShape(')
    end = s.index('btTriangleMesh* triMesh', start)
    sig = s[start:end]
    sig = replace_once(sig, 'float upX, float upY, float upZ\n)',
        'float upX, float upY, float upZ,\n\tbool generateInternalEdges = false\n)')
    s = s[:start]+sig+s[end:]
    s = replace_once(s, 'return ShapeHandle{ shape, triMesh, false };', '''btTriangleInfoMap* edgeInfo = nullptr;
\tif (generateInternalEdges) {
\t\tedgeInfo = new btTriangleInfoMap();
\t\tbtGenerateInternalEdgeInfo(shape, edgeInfo);
\t\tshape->setTriangleInfoMap(edgeInfo);
\t}
\treturn ShapeHandle{ shape, triMesh, false, edgeInfo };''')
    s = replace_once(s, '\tdelete handle.shape;\n\tdelete handle.ownedTriangleMesh;',
        '\tdelete handle.shape;\n\tdelete handle.ownedTriangleInfoMap;\n\tdelete handle.ownedTriangleMesh;')
    return s

def patch_bridge(s):
    s = replace_once(s, '\tint AddShapeTriangleMesh(', '''\t// Per-world opt-in, scoped to subsequent triangle-mesh creation.
\tvoid SetTriangleMeshInternalEdges(bool enabled) { triangleMeshInternalEdges = enabled; }
\tint AddShapeTriangleMesh(''')
    start = s.index('shapes.push_back(AirDojoPhysics::MakeTriangleMeshShape(')
    end = s.index('));', start)
    call = replace_once(s[start:end], 'upX, upY, upZ', 'upX, upY, upZ, triangleMeshInternalEdges')
    s = s[:start]+call+s[end:]
    s = replace_once(s, '\tstd::vector<AirDojoPhysics::ShapeHandle> shapes;',
        '\tbool triangleMeshInternalEdges = false;\n\tstd::vector<AirDojoPhysics::ShapeHandle> shapes;')
    s = replace_once(s, '.function("addShapeTriangleMesh", &PhysicsWorld::AddShapeTriangleMesh)',
        '.function("setTriangleMeshInternalEdges", &PhysicsWorld::SetTriangleMeshInternalEdges)\n\t\t.function("addShapeTriangleMesh", &PhysicsWorld::AddShapeTriangleMesh)')
    return s

try:
    changes = []
    for rel, edit in [(header, patch_header), (bridge, patch_bridge)]:
        path = args.root / rel
        raw = path.read_bytes()
        original = raw.decode('utf-8').replace('\r\n', '\n')
        if 'ownedTriangleInfoMap' in original or 'SetTriangleMeshInternalEdges' in original:
            raise ValueError(f'{rel}: native experiment already present or partially applied; inspect git diff')
        updated = edit(original)
        if b'\r\n' in raw:
            updated = updated.replace('\n', '\r\n')
        changes.append((path, updated.encode('utf-8')))
    for path, data in changes:
        if args.apply:
            path.write_bytes(data)
        print(('Patched ' if args.apply else 'Checked ') + str(path))
except (OSError, ValueError) as err:
    raise SystemExit(f'Patch not applied: {err}')
print('Review git diff; rebuild and test WASM separately. No global callback changed.')
