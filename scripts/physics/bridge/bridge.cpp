// AirDojo Embind bridge for RocketSim. Keep telemetry offsets synchronized with the TypeScript decoder.

#include <emscripten/bind.h>
#include "RocketSim.h"
#include "../common/PhysicsWorldSetup.h"
#include <algorithm>
#include <vector>
#include <cstdint>
#include <cmath>

using namespace emscripten;
using namespace RocketSim;

constexpr int TELEMETRY_FLOATS_PER_CAR = 30;

constexpr int BALL_TELEMETRY_FLOATS = 18;

class PhysicsWorld {
public:
	explicit PhysicsWorld(float tickRate) {
		arena = AirDojoPhysics::CreateVoidArenaWithFloor(tickRate);
		ballTelemetry.resize(BALL_TELEMETRY_FLOATS, 0.f);
		WriteBallTelemetry();
	}

	PhysicsWorld(
		float tickRate,
		bool useCustomBroadphase,
		float minX, float minY, float minZ,
		float maxX, float maxY, float maxZ,
		bool includeDefaultWalls,
		float wallExtentX, float wallHeight
	) {
		AirDojoPhysics::WorldBoundsConfig bounds;
		bounds.useCustomBroadphase = useCustomBroadphase;
		bounds.minX = minX;
		bounds.minY = minY;
		bounds.minZ = minZ;
		bounds.maxX = maxX;
		bounds.maxY = maxY;
		bounds.maxZ = maxZ;
		bounds.includeDefaultWalls = includeDefaultWalls;
		bounds.wallExtentX = wallExtentX;
		bounds.wallHeight = wallHeight;
		arena = AirDojoPhysics::CreateVoidArenaWithFloor(tickRate, bounds);
		ballTelemetry.resize(BALL_TELEMETRY_FLOATS, 0.f);
		WriteBallTelemetry();
	}

	~PhysicsWorld() {
		// MUST run after `delete arena`, not before (this was a real bug, found via a segfault in
		// the triangle-mesh native-harness scenario): Arena::~Arena() iterates every top-level body it
		// owns and calls `dynamic_cast<btBvhTriangleMeshShape*>(rb->getCollisionShape())` to decide
		// whether to skip deleting that body's shape (see the ownership-rule comment on ShapeHandle in
		// PhysicsWorldSetup.h). That dynamic_cast needs the shape pointer to still be valid memory —
		// even though Arena ultimately leaves BVH shapes alone, it still *inspects* them first. Freeing
		// a triangle-mesh shape here before `delete arena` runs leaves Arena's own cleanup loop
		// dereferencing a dangling pointer (undefined behavior — manifested as a segfault, not a clean
		// crash). Freeing our own shapes only after Arena has finished its pass is safe in every case:
		// by then, any BVH shape Arena skipped is still valid memory (never touched), and any non-BVH
		// shape that was never a top-level body (e.g. compound-child-only) was never touched by Arena
		// at all.
		delete arena;
		for (auto& handle : shapes) {
			// getShapeType() tag check, NOT dynamic_cast: a THIRD real bug found empirically
			// (2026-11-29) — dynamic_cast<btBvhTriangleMeshShape*> on a btCollisionShape* crashed
			// under WASM specifically ("segmentation fault" inside Emscripten's own __dynamic_cast,
			// confirmed via a SAFE_HEAP/ASSERTIONS=2 diagnostic build that pinpointed the exact
			// call site) once this loop processed more than one shape — reliable with two or more
			// shapes present, never with exactly one, and never reproduced natively (even under
			// AddressSanitizer). Root cause not fully understood (looks like an Emscripten RTTI
			// limitation/bug, not a bug in this codebase's own memory management — every other
			// explanation was ruled out first: shape-ownership order, uninitialized memory,
			// optimization level all tested and excluded). getShapeType() is the non-RTTI mechanism
			// Bullet's own code already uses for exactly this kind of shape-type check (see
			// btRSBroadphase.cpp's `_UpdateCellsStatic`, which tags triangle meshes via
			// `colObj->m_collisionShape->getShapeType() == TRIANGLE_MESH_SHAPE_PROXYTYPE`, not
			// dynamic_cast) — switching to it avoids whatever the dynamic_cast issue is entirely.
			bool isBvh = handle.shape->getShapeType() == TRIANGLE_MESH_SHAPE_PROXYTYPE;
			if (isBvh || !handle.usedAsTopLevelBody) {
				AirDojoPhysics::FreeShape(handle);
			}
		}
	}

	int SpawnCarOctane() {
		Car* car = AirDojoPhysics::SpawnOctaneCar(arena);
		cars.push_back(car);
		int carId = (int)cars.size() - 1;
		liveCarIds.push_back(carId);
		telemetry.resize(cars.size() * TELEMETRY_FLOATS_PER_CAR, 0.f);
		WriteTelemetry();
		return carId;
	}

	bool RemoveCar(int carId) {
		if (carId < 0 || (size_t)carId >= cars.size()) return false;
		Car* car = cars[(size_t)carId];
		if (!car) return false; // already removed, or never valid
		if (!arena->RemoveCar(car)) return false;
		cars[(size_t)carId] = nullptr;
		// Zero this slot's telemetry so any stray read (there should be none once the TS layer has
		// invalidated its own handle) sees deterministic inert values, never stale leftover data.
		float* p = &telemetry[(size_t)carId * TELEMETRY_FLOATS_PER_CAR];
		std::fill(p, p + TELEMETRY_FLOATS_PER_CAR, 0.f);
		// Swap-and-pop out of liveCarIds (iteration order doesn't matter for telemetry writing) — O(1)
		// once found; a linear scan to find it first is fine at this project's live-vehicle-count scale
		// (no additional id->position index is justified without profiling evidence it's needed).
		for (size_t i = 0; i < liveCarIds.size(); i++) {
			if (liveCarIds[i] == carId) {
				liveCarIds[i] = liveCarIds.back();
				liveCarIds.pop_back();
				break;
			}
		}
		return true;
	}

	void SetCarState(
		int carId,
		float posX, float posY, float posZ,
		float fwdX, float fwdY, float fwdZ,
		float rightX, float rightY, float rightZ,
		float upX, float upY, float upZ,
		float velX, float velY, float velZ,
		float angVelX, float angVelY, float angVelZ,
		float boost
	) {

		if (carId < 0 || (size_t)carId >= cars.size() || !cars[(size_t)carId]) return;
		// Reads the car's current full CarState first and overwrites only the fields this
		// method is responsible for (pos/rotMat/vel/angVel/boost) — preserves jump/flip/
		// ground-contact state rather than silently resetting it, matching how the native
		// harness (scripts/physics/native-harness/main.cpp) sets its own initial scenario state.
		Car* car = cars[(size_t)carId];
		CarState s = car->GetState();
		s.pos = Vec(posX, posY, posZ);
		s.rotMat = RotMat(Vec(fwdX, fwdY, fwdZ), Vec(rightX, rightY, rightZ), Vec(upX, upY, upZ));
		s.vel = Vec(velX, velY, velZ);
		s.angVel = Vec(angVelX, angVelY, angVelZ);
		s.boost = boost;
		car->SetState(s);
		WriteTelemetry();
	}

	void SetCarControls(
		int carId, float throttle, float steer, float pitch, float yaw, float roll,
		bool jump, bool boost, bool handbrake
	) {
		if (carId < 0 || (size_t)carId >= cars.size() || !cars[(size_t)carId]) return;
		CarControls controls;
		controls.throttle = throttle;
		controls.steer = steer;
		controls.pitch = pitch;
		controls.yaw = yaw;
		controls.roll = roll;
		controls.jump = jump;
		controls.boost = boost;
		controls.handbrake = handbrake;
		cars[(size_t)carId]->controls = controls;
	}

	// Native pads use RocketSim's own pickup volumes, boost amounts and cooldowns.
	// IDs are stable arena-local indices. No pads are installed by default.
	int AddBoostPad(float x, float y, float z, bool isBig) {
		if (!std::isfinite(x) || !std::isfinite(y) || !std::isfinite(z)) return -1;
		BoostPadConfig config;
		config.pos = Vec(x, y, z);
		config.isBig = isBig;
		return arena->AddVoidBoostPad(config);
	}

	int GetBoostPadCount() const { return static_cast<int>(arena->GetBoostPads().size()); }

	bool IsBoostPadActive(int id) const {
		const auto& pads = arena->GetBoostPads();
		return id >= 0 && static_cast<size_t>(id) < pads.size() && pads[id]->GetState().isActive;
	}

	float GetBoostPadCooldown(int id) const {
		const auto& pads = arena->GetBoostPads();
		return id >= 0 && static_cast<size_t>(id) < pads.size() ? pads[id]->GetState().cooldown : -1.f;
	}

	// One boundary call for up to 32 pads, including bit 31 (unsigned).
	uint32_t GetBoostPadActiveMask(int firstId) const {
		const auto& pads = arena->GetBoostPads();
		if (firstId < 0 || static_cast<size_t>(firstId) >= pads.size()) return 0;
		uint32_t mask = 0;
		for (size_t bit = 0; bit < 32 && static_cast<size_t>(firstId) + bit < pads.size(); ++bit)
			if (pads[static_cast<size_t>(firstId) + bit]->GetState().isActive) mask |= uint32_t(1) << bit;
		return mask;
	}

	void ResetBoostPads() {
		for (auto* pad : arena->GetBoostPads()) pad->SetState(BoostPadState());
	}

	void SetBoostPadsSuspended(bool suspended) { arena->SetVoidBoostPadsSuspended(suspended); }

	void Step(int ticks) {
		arena->Step(ticks);
		WriteTelemetry();
		WriteBallTelemetry();
	}

	void SetCarDodgeDeadzone(int carId, float value) {
		if (carId < 0 || (size_t)carId >= cars.size() || !cars[(size_t)carId]) return;
		cars[(size_t)carId]->config.dodgeDeadzone = value;
	}

	int GetCarSlotCount() const {
		return (int)cars.size();
	}

	int GetActiveCarCount() const {
		return (int)liveCarIds.size();
	}

	// Enables unlimited boost by disabling boost consumption at arena level,
	// without overwriting the car's rigid-body state on every simulation frame.
	void SetInfiniteBoost(bool enabled) {
			auto config = arena->GetMutatorConfig();

			config.boostUsedPerSecond = enabled
					? 0.f
					: RLConst::BOOST_USED_PER_SECOND;

			arena->SetMutatorConfig(config);
	}

	uintptr_t GetTelemetryPtr() const {
		return (uintptr_t)telemetry.data();
	}

	int GetTelemetryFloatsPerCar() const {
		return TELEMETRY_FLOATS_PER_CAR;
	}

	void SetBallEnabled(bool enabled) {
		arena->SetBallEnabled(enabled);
		// Immediate coherence (no extra tick required): re-enabling resets to the native default
		// rest state inside Arena::SetBallEnabled itself, and WriteBallTelemetry() here publishes
		// that state (or zeros, if now disabled) into the buffer right away.
		WriteBallTelemetry();
	}

	bool IsBallEnabled() const {
		return arena->IsBallEnabled();
	}

	uintptr_t GetBallTelemetryPtr() const {
		return (uintptr_t)ballTelemetry.data();
	}

	int GetBallTelemetryFloatCount() const {
		return BALL_TELEMETRY_FLOATS;
	}

	// Explicit no-op while disabled (documented behavior, not a silent/ambiguous one): a disabled
	// ball's rigid body is outside the live world, and SetBallEnabled(true) unconditionally resets
	// to BallState() anyway, so a state set while disabled would only ever be discarded the moment
	// the ball is next re-enabled — making it a no-op now avoids a confusing "it appeared to
	// succeed, then silently vanished" sequence. Call setBallState() AFTER enabling if a specific
	// state is needed immediately upon activation.
	void SetBallState(
		float posX, float posY, float posZ,
		float fwdX, float fwdY, float fwdZ,
		float rightX, float rightY, float rightZ,
		float upX, float upY, float upZ,
		float velX, float velY, float velZ,
		float angVelX, float angVelY, float angVelZ
	) {
		if (!arena->IsBallEnabled()) return;
		BallState s = arena->ball->GetState();
		s.pos = Vec(posX, posY, posZ);
		s.rotMat = RotMat(Vec(fwdX, fwdY, fwdZ), Vec(rightX, rightY, rightZ), Vec(upX, upY, upZ));
		s.vel = Vec(velX, velY, velZ);
		s.angVel = Vec(angVelX, angVelY, angVelZ);
		arena->ball->SetState(s);

		arena->ball->_rigidBody.activate(true);
		WriteBallTelemetry(); // immediate coherence — no extra tick needed to observe this write
	}

	// Same explicit-no-op-while-disabled rule as SetBallState (see its own comment).
	void ResetBall() {
		if (!arena->IsBallEnabled()) return;
		arena->ball->SetState(BallState());
		arena->ball->_rigidBody.activate(true); // see SetBallState's identical comment
		WriteBallTelemetry();
	}

	// Native physical radius (uu) — Ball::GetRadius() already exists; this just exposes it. Valid
	// regardless of enabled state (it's a configured constant, not part of the live telemetry that
	// gets zeroed while disabled), so a caller can size a (not-yet-rendered) ball model correctly
	// before ever enabling it.
	float GetBallRadius() const {
		return arena->ball->GetRadius();
	}

	uintptr_t GetScratchPtr() const {
		return (uintptr_t)scratch.data();
	}

	// Grows the scratch buffer to at least `count` floats if it isn't already that large. May
	// reallocate — callers must re-read GetScratchPtr() after calling this, never cache the pointer
	// across a call to EnsureScratchFloats.
	void EnsureScratchFloats(int count) {
		if ((int)scratch.size() < count) scratch.resize((size_t)count, 0.f);
	}

	int AddShapeBox(float halfX, float halfY, float halfZ) {
		shapes.push_back(AirDojoPhysics::MakeBoxShape(halfX, halfY, halfZ));
		return (int)shapes.size() - 1;
	}

	// Reads vertFloatCount floats (vertFloatCount/3 verts, LOCAL space) starting at scratch[0], then
	// triIndexCount more floats (cast to int — exact for any triangle count this engine will
	// realistically see) as the triangle index list, immediately following the vertex floats in the
	// same scratch buffer. posX..upZ bakes the world transform directly into the output vertices — see
	// AirDojoPhysics::MakeTriangleMeshShape's comment for why this is mandatory for mesh shapes
	// specifically (a real RocketSim broadphase bug, not a style choice): the resulting shape must be
	// added via AddStaticBody/AddKinematicBody at the IDENTITY transform, never a real one.
	// Per-world opt-in, scoped to subsequent triangle-mesh creation.
	void SetTriangleMeshInternalEdges(bool enabled) { triangleMeshInternalEdges = enabled; }
	int AddShapeTriangleMesh(
		int vertFloatCount, int triIndexCount,
		float posX, float posY, float posZ,
		float fwdX, float fwdY, float fwdZ,
		float rightX, float rightY, float rightZ,
		float upX, float upY, float upZ
	) {
		std::vector<float> verts(scratch.begin(), scratch.begin() + vertFloatCount);
		std::vector<int32_t> indices((size_t)triIndexCount);
		for (int i = 0; i < triIndexCount; i++) {
			indices[(size_t)i] = (int32_t)scratch[(size_t)vertFloatCount + (size_t)i];
		}
		shapes.push_back(AirDojoPhysics::MakeTriangleMeshShape(
			verts, indices, posX, posY, posZ, fwdX, fwdY, fwdZ, rightX, rightY, rightZ, upX, upY, upZ, triangleMeshInternalEdges
		));
		return (int)shapes.size() - 1;
	}

	int AddShapeConvexHull(int pointFloatCount) {
		std::vector<float> points(scratch.begin(), scratch.begin() + pointFloatCount);
		shapes.push_back(AirDojoPhysics::MakeConvexHullShape(points));
		return (int)shapes.size() - 1;
	}

	// Reads childCount entries from scratch[0..childCount*13): each entry is
	// [shapeId, posX,posY,posZ, fwdX,fwdY,fwdZ, rightX,rightY,rightZ, upX,upY,upZ] (13 floats; shapeId
	// stored as a float, exact for any shape count this engine will realistically see).
	int AddCompoundShape(int childCount) {
		std::vector<AirDojoPhysics::CompoundChild> children;
		children.reserve((size_t)childCount);
		for (int i = 0; i < childCount; i++) {
			size_t base = (size_t)i * 13;
			int shapeId = (int)scratch[base];
			children.push_back(AirDojoPhysics::CompoundChild{
				shapes[(size_t)shapeId].shape,
				scratch[base + 1], scratch[base + 2], scratch[base + 3],
				scratch[base + 4], scratch[base + 5], scratch[base + 6],
				scratch[base + 7], scratch[base + 8], scratch[base + 9],
				scratch[base + 10], scratch[base + 11], scratch[base + 12],
			});
		}
		shapes.push_back(AirDojoPhysics::MakeCompoundShape(children));
		return (int)shapes.size() - 1;
	}

	int AddStaticBody(
		int shapeId,
		float posX, float posY, float posZ,
		float fwdX, float fwdY, float fwdZ,
		float rightX, float rightY, float rightZ,
		float upX, float upY, float upZ,
		float friction, float restitution
	) {
		shapes[(size_t)shapeId].usedAsTopLevelBody = true;
		btRigidBody* body = AirDojoPhysics::AddShapeBody(
			arena, shapes[(size_t)shapeId].shape,
			posX, posY, posZ, fwdX, fwdY, fwdZ, rightX, rightY, rightZ, upX, upY, upZ,
			friction, restitution, false
		);
		bodies.push_back(body);
		return (int)bodies.size() - 1;
	}

	int AddKinematicBody(
		int shapeId,
		float posX, float posY, float posZ,
		float fwdX, float fwdY, float fwdZ,
		float rightX, float rightY, float rightZ,
		float upX, float upY, float upZ,
		float friction, float restitution
	) {
		shapes[(size_t)shapeId].usedAsTopLevelBody = true;
		btRigidBody* body = AirDojoPhysics::AddShapeBody(
			arena, shapes[(size_t)shapeId].shape,
			posX, posY, posZ, fwdX, fwdY, fwdZ, rightX, rightY, rightZ, upX, upY, upZ,
			friction, restitution, true
		);
		bodies.push_back(body);
		return (int)bodies.size() - 1;
	}

	void SetKinematicTransform(
		int bodyId,
		float posX, float posY, float posZ,
		float fwdX, float fwdY, float fwdZ,
		float rightX, float rightY, float rightZ,
		float upX, float upY, float upZ
	) {
		AirDojoPhysics::SetKinematicBodyTransform(
			bodies[(size_t)bodyId], posX, posY, posZ, fwdX, fwdY, fwdZ, rightX, rightY, rightZ, upX, upY, upZ
		);
	}

private:

	void WriteTelemetry() {
		for (int carId : liveCarIds) {
			size_t i = (size_t)carId;
			CarState s = cars[i]->GetState();
			float* p = &telemetry[i * TELEMETRY_FLOATS_PER_CAR];
			p[0] = s.pos.x;         p[1] = s.pos.y;         p[2] = s.pos.z;
			p[3] = s.rotMat.forward.x; p[4] = s.rotMat.forward.y; p[5] = s.rotMat.forward.z;
			p[6] = s.rotMat.right.x;   p[7] = s.rotMat.right.y;   p[8] = s.rotMat.right.z;
			p[9] = s.rotMat.up.x;      p[10] = s.rotMat.up.y;     p[11] = s.rotMat.up.z;
			p[12] = s.vel.x;        p[13] = s.vel.y;        p[14] = s.vel.z;
			p[15] = s.angVel.x;     p[16] = s.angVel.y;     p[17] = s.angVel.z;
			p[18] = s.isOnGround ? 1.f : 0.f;
			p[19] = s.boost;
			p[20] = s.isSupersonic ? 1.f : 0.f;
			p[21] = s.wheelsWithContact[0] ? 1.f : 0.f;
			p[22] = s.wheelsWithContact[1] ? 1.f : 0.f;
			p[23] = s.wheelsWithContact[2] ? 1.f : 0.f;
			p[24] = s.wheelsWithContact[3] ? 1.f : 0.f;
			p[25] = s.isJumping ? 1.f : 0.f;
			p[26] = s.hasJumped ? 1.f : 0.f;
			p[27] = s.isFlipping ? 1.f : 0.f;
			p[28] = s.hasFlipped ? 1.f : 0.f;
			p[29] = s.hasDoubleJumped ? 1.f : 0.f;
		}
	}

	void WriteBallTelemetry() {
		if (!arena->IsBallEnabled()) {
			std::fill(ballTelemetry.begin(), ballTelemetry.end(), 0.f);
			return;
		}
		BallState s = arena->ball->GetState();
		float* p = ballTelemetry.data();
		p[0] = s.pos.x;            p[1] = s.pos.y;            p[2] = s.pos.z;
		p[3] = s.rotMat.forward.x; p[4] = s.rotMat.forward.y; p[5] = s.rotMat.forward.z;
		p[6] = s.rotMat.right.x;   p[7] = s.rotMat.right.y;   p[8] = s.rotMat.right.z;
		p[9] = s.rotMat.up.x;      p[10] = s.rotMat.up.y;     p[11] = s.rotMat.up.z;
		p[12] = s.vel.x;           p[13] = s.vel.y;           p[14] = s.vel.z;
		p[15] = s.angVel.x;        p[16] = s.angVel.y;        p[17] = s.angVel.z;
	}

	Arena* arena;
	std::vector<Car*> cars;      // dense, tombstoned (nulled, never erased) — carId = index
	std::vector<int> liveCarIds; // ids of currently-live cars only, for O(active) iteration
	std::vector<float> telemetry;
	std::vector<float> ballTelemetry; // fixed BALL_TELEMETRY_FLOATS size

	bool triangleMeshInternalEdges = false;
	std::vector<AirDojoPhysics::ShapeHandle> shapes; // shapeId = index
	std::vector<btRigidBody*> bodies;                // bodyId = index; owned by Arena, not freed here
	std::vector<float> scratch;
};

EMSCRIPTEN_BINDINGS(AirDojo_rocketsim_bridge) {
	class_<PhysicsWorld>("PhysicsWorld")
		.constructor<float>()
		.constructor<float, bool, float, float, float, float, float, float, bool, float, float>()
		.function("spawnCarOctane", &PhysicsWorld::SpawnCarOctane)
		.function("removeCar", &PhysicsWorld::RemoveCar)
		.function("getCarSlotCount", &PhysicsWorld::GetCarSlotCount)
		.function("getActiveCarCount", &PhysicsWorld::GetActiveCarCount)
		.function("setCarState", &PhysicsWorld::SetCarState)
		.function("setCarControls", &PhysicsWorld::SetCarControls)
		.function("setCarDodgeDeadzone", &PhysicsWorld::SetCarDodgeDeadzone)
		.function("setInfiniteBoost", &PhysicsWorld::SetInfiniteBoost)
		.function("addBoostPad", &PhysicsWorld::AddBoostPad)
		.function("getBoostPadCount", &PhysicsWorld::GetBoostPadCount)
		.function("isBoostPadActive", &PhysicsWorld::IsBoostPadActive)
		.function("getBoostPadCooldown", &PhysicsWorld::GetBoostPadCooldown)
		.function("getBoostPadActiveMask", &PhysicsWorld::GetBoostPadActiveMask)
		.function("resetBoostPads", &PhysicsWorld::ResetBoostPads)
		.function("setBoostPadsSuspended", &PhysicsWorld::SetBoostPadsSuspended)
		.function("step", &PhysicsWorld::Step)
		.function("getTelemetryPtr", &PhysicsWorld::GetTelemetryPtr)
		.function("getTelemetryFloatsPerCar", &PhysicsWorld::GetTelemetryFloatsPerCar)
		.function("setBallEnabled", &PhysicsWorld::SetBallEnabled)
		.function("isBallEnabled", &PhysicsWorld::IsBallEnabled)
		.function("getBallTelemetryPtr", &PhysicsWorld::GetBallTelemetryPtr)
		.function("getBallTelemetryFloatCount", &PhysicsWorld::GetBallTelemetryFloatCount)
		.function("setBallState", &PhysicsWorld::SetBallState)
		.function("resetBall", &PhysicsWorld::ResetBall)
		.function("getBallRadius", &PhysicsWorld::GetBallRadius)
		.function("getScratchPtr", &PhysicsWorld::GetScratchPtr)
		.function("ensureScratchFloats", &PhysicsWorld::EnsureScratchFloats)
		.function("addShapeBox", &PhysicsWorld::AddShapeBox)
		.function("setTriangleMeshInternalEdges", &PhysicsWorld::SetTriangleMeshInternalEdges)
		.function("addShapeTriangleMesh", &PhysicsWorld::AddShapeTriangleMesh)
		.function("addShapeConvexHull", &PhysicsWorld::AddShapeConvexHull)
		.function("addCompoundShape", &PhysicsWorld::AddCompoundShape)
		.function("addStaticBody", &PhysicsWorld::AddStaticBody)
		.function("addKinematicBody", &PhysicsWorld::AddKinematicBody)
		.function("setKinematicTransform", &PhysicsWorld::SetKinematicTransform)
		;
}

// Embind needs RocketSim::Init() called once before any Arena is created. Embind doesn't run
// arbitrary module-load code for us, so this runs via Emscripten's EM_JS-free __attribute__
// constructor mechanism — simplest reliable place is a static initializer here, since this
// translation unit is always linked into the bridge module and only ever needs to run once.
struct RocketSimInitOnce {
	RocketSimInitOnce() { RocketSim::Init(".", true); }
};
static RocketSimInitOnce g_rocketSimInitOnce;
