// Shared arena setup for the WASM bridge and native reference harness.
#pragma once

#include "RocketSim.h"
#include "../../libsrc/bullet3-3.24/BulletCollision/CollisionShapes/btBoxShape.h"
#include "../../libsrc/bullet3-3.24/BulletCollision/CollisionShapes/btBvhTriangleMeshShape.h"
#include "../../libsrc/bullet3-3.24/BulletCollision/CollisionShapes/btTriangleMesh.h"
#include "../../libsrc/bullet3-3.24/BulletCollision/CollisionDispatch/btInternalEdgeUtility.h"
#include "../../libsrc/bullet3-3.24/BulletCollision/CollisionShapes/btConvexHullShape.h"
#include "../../libsrc/bullet3-3.24/BulletCollision/CollisionShapes/btCompoundShape.h"
#include <vector>
#include <cstdint>

namespace AirDojoPhysics {

constexpr float ARENA_EXTENT_X = 4096.f;
constexpr float ARENA_HEIGHT = 2048.f;

// `planeConstantUU` is baked directly into the plane equation (dot(X,normal) <= planeConstant is
// solid), converted to Bullet units via `UU_TO_BT` before being passed to Bullet — the actual
// root cause of two earlier failed attempts (a `pos`-translated plane, then a constant-baked
// plane with no unit conversion) was simpler than either fix addressed:
// `Arena::_AddStaticCollisionShape(shape, btVector3 posBT, ...)` takes its position in BULLET
// units, not UU (confirmed by reading `Arena.cpp` directly — the parameter is literally named
// `posBT`). The floor (constant/position always exactly 0) was accidentally immune to this bug,
// since 0 UU = 0 BT regardless of scale, which is why it worked from the very first attempt
// while the wall/ceiling (genuinely non-zero UU distances) silently placed the plane ~50x
// (1/UU_TO_BT) farther away than intended — far enough that the car never reached it within any
// scenario's simulated duration, which looked exactly like "no collision at all."
inline void AddPlane(RocketSim::Arena* arena, const btVector3& normal, float planeConstantUU) {
	using namespace RocketSim;
	btStaticPlaneShape* shape = new btStaticPlaneShape(normal, planeConstantUU * UU_TO_BT);
	btRigidBody* body = arena->_AddStaticCollisionShape(shape, btVector3(0, 0, 0), 0, 0);
	body->setFriction(RLConst::ARENA_COLLISION_BASE_FRICTION);
	body->setRestitution(RLConst::ARENA_COLLISION_BASE_RESTITUTION);
	body->setRollingFriction(0.f);
}

struct WorldBoundsConfig {
	// Broadphase bounds (uu) — only consulted when useCustomBroadphase is true. Defaults match
	// ArenaConfig{}'s own defaults (confirmed via ArenaConfig.h), i.e. real Rocket League's stadium
	// extents, reproducing this function's pre-Extended-Arena-Support behavior exactly.
	float minX = -5600.f, minY = -6000.f, minZ = 0.f;
	float maxX = 5600.f, maxY = 6000.f, maxZ = 2200.f;
	bool useCustomBroadphase = true;
	// This project's own VOID-arena boundary walls/ceiling (AddPlane calls below) — not a RocketSim
	// limit, this project's own choice (see ARENA_EXTENT_X/ARENA_HEIGHT's original comment above).
	bool includeDefaultWalls = true;
	float wallExtentX = ARENA_EXTENT_X;
	float wallHeight = ARENA_HEIGHT;

	static WorldBoundsConfig Default() { return WorldBoundsConfig{}; }
};

inline RocketSim::Arena* CreateVoidArenaWithFloor(
	float tickRate,
	const WorldBoundsConfig& bounds = WorldBoundsConfig::Default()
) {
	using namespace RocketSim;

	// Note: `useCustomBroadphase=false` was tried as a fix attempt for the wall/ceiling bug
	// documented on `AddPlane` above and made no difference — the real cause was the missing
	// UU_TO_BT conversion, not the broadphase. Reverted to the default custom broadphase at the
	// time (ArenaConfig{}'s own default minPos/maxPos comfortably covers this arena's original
	// fixed ARENA_EXTENT_X=4096/ARENA_HEIGHT=2048), since there was no remaining reason to pay its
	// performance cost for a standard-size arena. `bounds` now makes this fully configurable.
	ArenaConfig config{};
	config.minPos = Vec(bounds.minX, bounds.minY, bounds.minZ);
	config.maxPos = Vec(bounds.maxX, bounds.maxY, bounds.maxZ);
	config.useCustomBroadphase = bounds.useCustomBroadphase;

	// Enable physical ball rotation for visual rendering.
	config.noBallRot = false;

	Arena* arena = Arena::Create(GameMode::THE_VOID, config, tickRate);

	arena->SetBallEnabled(false);

	AddPlane(arena, btVector3(0, 0, 1), 0.f); // floor, z=0, up normal, solid for z<=0

	if (bounds.includeDefaultWalls) {
		AddPlane(arena, btVector3(-1, 0, 0), -bounds.wallExtentX); // +X wall
		AddPlane(arena, btVector3(1, 0, 0), -bounds.wallExtentX);  // -X wall
		AddPlane(arena, btVector3(0, 0, -1), -bounds.wallHeight);  // ceiling
	}

	return arena;
}

inline RocketSim::Car* SpawnOctaneCar(RocketSim::Arena* arena) {
	return arena->AddCar(RocketSim::Team::BLUE, RocketSim::CAR_CONFIG_OCTANE);
}

struct ShapeHandle {
	btCollisionShape* shape = nullptr;
	// Non-null only for triangle-mesh shapes: the striding-mesh-interface btBvhTriangleMeshShape
	// references but does not own. Freed alongside `shape` in FreeShape.
	btTriangleMesh* ownedTriangleMesh = nullptr;
	bool usedAsTopLevelBody = false;
	btTriangleInfoMap* ownedTriangleInfoMap = nullptr;
};

inline ShapeHandle MakeBoxShape(float halfXUU, float halfYUU, float halfZUU) {
	btVector3 halfExtentsBT(halfXUU * UU_TO_BT, halfYUU * UU_TO_BT, halfZUU * UU_TO_BT);
	return ShapeHandle{ new btBoxShape(halfExtentsBT), nullptr, false };
}

inline ShapeHandle MakeTriangleMeshShape(
	const std::vector<float>& vertsLocalUU, const std::vector<int32_t>& indices,
	float posX, float posY, float posZ,
	float fwdX, float fwdY, float fwdZ,
	float rightX, float rightY, float rightZ,
	float upX, float upY, float upZ,
	bool generateInternalEdges = false
) {
	btTriangleMesh* triMesh = new btTriangleMesh();
	auto vertAt = [&](int32_t idx) {
		size_t base = (size_t)idx * 3;
		float lx = vertsLocalUU[base], ly = vertsLocalUU[base + 1], lz = vertsLocalUU[base + 2];
		// local -> world (UU), same RotMat-basis convention as AddShapeBody/SetKinematicBodyTransform.
		float wx = posX + fwdX * lx + rightX * ly + upX * lz;
		float wy = posY + fwdY * lx + rightY * ly + upY * lz;
		float wz = posZ + fwdZ * lx + rightZ * ly + upZ * lz;
		return btVector3(wx * UU_TO_BT, wy * UU_TO_BT, wz * UU_TO_BT);
	};
	for (size_t i = 0; i + 2 < indices.size(); i += 3) {
		triMesh->addTriangle(vertAt(indices[i]), vertAt(indices[i + 1]), vertAt(indices[i + 2]));
	}

	btBvhTriangleMeshShape* shape = new btBvhTriangleMeshShape(triMesh, true);
	btTriangleInfoMap* edgeInfo = nullptr;
	if (generateInternalEdges) {
		edgeInfo = new btTriangleInfoMap();
		btGenerateInternalEdgeInfo(shape, edgeInfo);
		shape->setTriangleInfoMap(edgeInfo);
	}
	return ShapeHandle{ shape, triMesh, false, edgeInfo };
}

// pointsUU: flat xyz triples, local/object space.
inline ShapeHandle MakeConvexHullShape(const std::vector<float>& pointsUU) {
	btConvexHullShape* hull = new btConvexHullShape();
	for (size_t i = 0; i + 2 < pointsUU.size(); i += 3) {
		hull->addPoint(
			btVector3(pointsUU[i] * UU_TO_BT, pointsUU[i + 1] * UU_TO_BT, pointsUU[i + 2] * UU_TO_BT),
			false // recalculateLocalAabb per-point would be wasted work; done once below instead
		);
	}
	hull->recalcLocalAabb();
	hull->optimizeConvexHull();
	return ShapeHandle{ hull, nullptr, false };
}

struct CompoundChild {
	btCollisionShape* shape;
	float posX, posY, posZ;             // local to the compound, UU
	float fwdX, fwdY, fwdZ;              // RocketSim RotMat basis (forward/right/up), local to the compound
	float rightX, rightY, rightZ;
	float upX, upY, upZ;
};

inline ShapeHandle MakeCompoundShape(const std::vector<CompoundChild>& children) {

	btCompoundShape* compound = new btCompoundShape(false);
	for (const auto& c : children) {
		btTransform t;
		t.setIdentity();
		t.setOrigin(btVector3(c.posX * UU_TO_BT, c.posY * UU_TO_BT, c.posZ * UU_TO_BT));
		t.setBasis(btMatrix3x3(
			c.fwdX, c.rightX, c.upX,
			c.fwdY, c.rightY, c.upY,
			c.fwdZ, c.rightZ, c.upZ
		));
		compound->addChildShape(t, c.shape);
	}
	return ShapeHandle{ compound, nullptr, false };
}

// See the ownership-rule comment above this section before calling this directly — prefer going
// through PhysicsWorld's own shape bookkeeping (bridge.cpp) rather than calling this ad hoc.
inline void FreeShape(const ShapeHandle& handle) {
	delete handle.shape;
	delete handle.ownedTriangleInfoMap;
	delete handle.ownedTriangleMesh;
}

inline btRigidBody* AddShapeBody(
	RocketSim::Arena* arena, btCollisionShape* shape,
	float posX, float posY, float posZ,
	float fwdX, float fwdY, float fwdZ,
	float rightX, float rightY, float rightZ,
	float upX, float upY, float upZ,
	float friction, float restitution, bool kinematic
) {
	// Pass the REAL position directly to _AddStaticCollisionShape (not the origin + a later
	// getWorldTransform().setOrigin() mutation) — a second real bug found empirically (2026-11-29):
	// _AddStaticCollisionShape's internal `_bulletWorld.addRigidBody(shapeRB)` call inserts this body
	// into RocketSim's custom btRSBroadphase using whatever transform the body has *at that moment* to
	// compute its initial broadphase-proxy AABB and cell membership. Constructing at the origin and
	// moving the body afterward left the proxy requiring a same-frame remove-from-old-cells/add-to-new-
	// cells correction on the first Step() (via btRSBroadphase::setAabb, triggered by
	// btCollisionWorld::updateAabbs()) — which worked for exactly one such body, but reliably crashed
	// ("memory access out of bounds") under WASM specifically once a SECOND body needed the same
	// correction in the same Step() call (confirmed via isolated diagnostics: one custom static body +
	// step + delete = fine; two = crash, regardless of shape type, box-only included). Passing the real
	// position up front means the initial broadphase insertion already has the correct AABB (for
	// position; rotation is still applied after, see setBasis below — identity-rotation shapes are
	// therefore fully correct from insertion, sidestepping the relocation path entirely for the common
	// case this project needs today).
	btRigidBody* body = arena->_AddStaticCollisionShape(
		shape, btVector3(posX * UU_TO_BT, posY * UU_TO_BT, posZ * UU_TO_BT), 0, 0
	);
	body->getWorldTransform().setBasis(btMatrix3x3(
		fwdX, rightX, upX,
		fwdY, rightY, upY,
		fwdZ, rightZ, upZ
	));
	body->setFriction(friction);
	body->setRestitution(restitution);
	body->setRollingFriction(0.f);
	if (kinematic) {
		// Standard Bullet kinematic setup: OR in CF_KINEMATIC_OBJECT (so the body's transform is taken
		// as externally authoritative rather than solved for) plus DISABLE_DEACTIVATION (otherwise
		// Bullet's own velocity-based sleep heuristic would deactivate a kinematic body whose motion it
		// never sees as "velocity," silently breaking contact response against it).
		//
		// Deliberately NOT clearing CF_STATIC_OBJECT here — a real, empirically-confirmed crash
		// ("null function or function signature mismatch" / "memory access out of bounds" inside
		// PhysicsWorld's own destructor, found via nativeGeometryBridge.test.ts) traced back to exactly
		// that: `btRigidBody::setMassProps(0, ...)` (run inside this body's constructor, since every
		// body here is mass-0) already sets CF_STATIC_OBJECT, and RocketSim's custom
		// `btRSBroadphase::createProxy` (libsrc/.../btRSBroadphase.cpp) reads `obj->isStaticObject()`
		// *at insertion time* (inside `_AddStaticCollisionShape`, which already ran before this branch
		// executes) to decide whether the proxy goes into a cell's `staticHandles` or `dynHandles` list.
		// Clearing CF_STATIC_OBJECT afterward only changes the *live* collision-object flag, not the
		// broadphase proxy's already-cached classification — leaving `obj->isStaticObject()` reporting
		// kinematic-not-static while the proxy itself still lives in `staticHandles`. The standard real
		// Bullet kinematic-body recipe does not clear this flag either (a mass-0 kinematic body is
		// expected to carry both CF_STATIC_OBJECT and CF_KINEMATIC_OBJECT simultaneously) — the earlier
		// masking-out was this project's own mistake, not a documented Bullet requirement.
		body->setCollisionFlags(body->getCollisionFlags() | btCollisionObject::CF_KINEMATIC_OBJECT);
		body->setActivationState(DISABLE_DEACTIVATION);
	}
	return body;
}

inline void SetKinematicBodyTransform(
	btRigidBody* body,
	float posX, float posY, float posZ,
	float fwdX, float fwdY, float fwdZ,
	float rightX, float rightY, float rightZ,
	float upX, float upY, float upZ
) {
	body->getWorldTransform().setOrigin(btVector3(posX * UU_TO_BT, posY * UU_TO_BT, posZ * UU_TO_BT));
	body->getWorldTransform().setBasis(btMatrix3x3(
		fwdX, rightX, upX,
		fwdY, rightY, upY,
		fwdZ, rightZ, upZ
	));
}

} // namespace AirDojoPhysics
