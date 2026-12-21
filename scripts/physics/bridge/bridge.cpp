// AirDojo Embind bridge for RocketSim. Keep telemetry offsets synchronized with the TypeScript decoder.

#include <emscripten/bind.h>
#include "RocketSim.h"
#include "../common/PhysicsWorldSetup.h"
#include <algorithm>
#include <vector>
#include <cstdint>
#include <cmath>
#include <array>

using namespace emscripten;
using namespace RocketSim;

constexpr int TELEMETRY_FLOATS_PER_CAR = 30;

constexpr int BALL_TELEMETRY_FLOATS = 18;
// Independent ABI, does not change the existing 18-float telemetry.
constexpr int BALL_IMPACT_FLOATS = 11; // 10 original floats + native RocketSim car ID (0 = world)
constexpr int BALL_IMPACT_CAPACITY = 64;
constexpr int CAR_SURFACE_IMPACT_FLOATS = 11;
constexpr int CAR_SURFACE_IMPACT_CAPACITY = 64;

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
		// Arena owns top-level non-BVH shapes; the bridge owns BVH meshes and
		// shapes that were never registered as top-level bodies. Keep every
		// shape alive until Arena has inspected its collision bodies.
		delete arena;
		for (const auto& handle : shapes) {
			// Never dereference handle.shape here: Arena may have deleted it.
			// Only BVH shapes carry an owned triangle mesh in ShapeHandle.
			if (handle.ownedTriangleMesh != nullptr || !handle.usedAsTopLevelBody) {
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

	// Isolated single-car forecast worlds only. Reuse the removed slot without
	// changing the stable monotonically allocated IDs used by live gameplay.
	int SpawnPredictionCar() {
		if (!liveCarIds.empty()) return -1;
		if (cars.empty()) return SpawnCarOctane();
		if (cars.size() != 1 || cars[0] != nullptr) return -1;
		cars[0] = AirDojoPhysics::SpawnOctaneCar(arena);
		liveCarIds.push_back(0);
		WriteTelemetry();
		return 0;
	}

	bool RemoveCar(int carId) {
		if (carId < 0 || (size_t)carId >= cars.size()) return false;
		Car* car = cars[(size_t)carId];
		if (!car) return false; // already removed, or never valid
		if (!arena->RemoveCar(car)) return false;
		cars[(size_t)carId] = nullptr;
		carSurfaceImpactCount = 0;
		carSurfaceImpactDropped = 0;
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
		carSurfaceImpactCount = 0;
		carSurfaceImpactDropped = 0;
		WriteTelemetry();
	}

	// Prediction only: seed a freshly spawned car in another world. CarState carries
	// jump/flip timers and flags which are not exposed in the compact telemetry ABI.
	// Like Arena::Clone, copy the controls and cached velocity impulse as well.
	bool CopyCarStateFrom(PhysicsWorld& source, int sourceId, int destinationId) {
		if (&source == this || sourceId < 0 || destinationId < 0 ||
			(size_t)sourceId >= source.cars.size() || (size_t)destinationId >= cars.size())
			return false;
		Car* from = source.cars[(size_t)sourceId];
		Car* to = cars[(size_t)destinationId];
		if (!from || !to) return false;
		// Both cars use the bridge's Octane spawn configuration. Dodge deadzone
		// is applied from the current settings separately by the predictor.
		to->SetState(from->GetState());
		to->controls = from->controls;
		to->_velocityImpulseCache = from->_velocityImpulseCache;
		WriteTelemetry();
		return true;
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
		ballImpactCount = 0;
		ballImpactDropped = 0;
		carSurfaceImpactCount = 0;
		carSurfaceImpactDropped = 0;
		const bool captureBall = captureBallImpacts && arena->IsBallEnabled();
		if (captureBall || captureCarSurfaceImpacts) {
			for (int i = 0; i < ticks; ++i) {
				const btVector3 before = captureBall ? arena->ball->_rigidBody.getLinearVelocity() : btVector3(0, 0, 0);
				SnapshotCarImpactMotion();
				arena->Step(1);
				if (captureBall) CaptureBallImpacts(before, i);
				if (captureCarSurfaceImpacts) CaptureCarSurfaceImpacts(i);
			}
		} else {
			arena->Step(ticks);
		}
		WriteTelemetry();
		WriteBallTelemetry();
	}
	void SetBallImpactCapture(bool enabled) {
		if (captureBallImpacts == enabled) return;
		captureBallImpacts = enabled;
		ballImpactCount = 0;
		ballImpactDropped = 0;
	}
	// Prediction-only opt-in: include gentle chassis contacts rejected by the audio filter.
	void SetBallContactCapture(bool enabled) { captureGentleBallContacts = enabled; }
	uintptr_t GetBallImpactPtr() const { return (uintptr_t)ballImpacts.data(); }
	int GetBallImpactCount() const { return ballImpactCount; }
	int GetBallImpactStride() const { return BALL_IMPACT_FLOATS; }
	int GetBallImpactDropped() const { return ballImpactDropped; }
	void SetCarSurfaceImpactCapture(bool enabled) {
		if (captureCarSurfaceImpacts == enabled) return;
		captureCarSurfaceImpacts = enabled;
		carSurfaceImpactCount = 0;
		carSurfaceImpactDropped = 0;
	}
	uintptr_t GetCarSurfaceImpactPtr() const { return (uintptr_t)carSurfaceImpacts.data(); }
	int GetCarSurfaceImpactCount() const { return carSurfaceImpactCount; }
	int GetCarSurfaceImpactStride() const { return CAR_SURFACE_IMPACT_FLOATS; }
	int GetCarSurfaceImpactDropped() const { return carSurfaceImpactDropped; }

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
		ballImpactCount = ballImpactDropped = 0;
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
		ballImpactCount = ballImpactDropped = 0;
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
		ballImpactCount = ballImpactDropped = 0;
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
	bool captureBallImpacts = false;
	bool captureGentleBallContacts = false;
	bool captureCarSurfaceImpacts = false;
	int carSurfaceImpactCount = 0, carSurfaceImpactDropped = 0;
	std::array<float, CAR_SURFACE_IMPACT_FLOATS * CAR_SURFACE_IMPACT_CAPACITY> carSurfaceImpacts{};
	int ballImpactCount = 0, ballImpactDropped = 0;
	std::array<float, BALL_IMPACT_FLOATS * BALL_IMPACT_CAPACITY> ballImpacts{};

	struct CarImpactMotion {
		const btRigidBody* body;
		uint32_t nativeId;
		btVector3 origin, velocity, angularVelocity;
	};
	std::vector<CarImpactMotion> carImpactMotion;
	void SnapshotCarImpactMotion() {
		carImpactMotion.clear();
		for (const auto* car : arena->GetCars()) {
			const auto& body = car->_rigidBody;
			carImpactMotion.push_back({&body, car->id, body.getCenterOfMassPosition(),
				body.getLinearVelocity(), body.getAngularVelocity()});
		}
	}

	// Read solved world/car contacts; no callback replacement or solver changes.
	// Normal points other -> ball. Point is on world for static hits, on ball for car hits.
	void CaptureBallImpacts(const btVector3& before, int tickOffset) {
		const auto* ball = &arena->ball->_rigidBody;
		if (!ball->isActive() && !captureGentleBallContacts) return;
		const btVector3 delta = ball->getLinearVelocity() - before;
		auto* dispatcher = arena->_bulletWorld.getDispatcher();
		for (int i = 0; i < dispatcher->getNumManifolds(); ++i) {
			const auto* manifold = dispatcher->getManifoldByIndexInternal(i);
			const bool ballA = manifold->getBody0() == ball;
			if (!ballA && manifold->getBody1() != ball) continue;
			const auto* other = ballA ? manifold->getBody1() : manifold->getBody0();
			if (!other->hasContactResponse() || other->isKinematicObject()) continue;
			const CarImpactMotion* carMotion = nullptr;
			if (!other->isStaticObject()) {
				for (const auto& candidate : carImpactMotion) {
					if (candidate.body == other) { carMotion = &candidate; break; }
				}
				if (!carMotion) continue; // Ignore other dynamic bodies.
			}
			for (int j = 0; j < manifold->getNumContacts(); ++j) {
				const auto& cp = manifold->getContactPoint(j);
				if (cp.getDistance() > manifold->getContactProcessingThreshold()) continue;
				if (cp.getDistance() > 25.f * UU_TO_BT) continue;
				btVector3 normal = ballA ? cp.m_normalWorldOnB : -cp.m_normalWorldOnB;
				if (normal.length2() < 0.5f) continue;
				normal.normalize();
				const btVector3 worldPoint = ballA ? cp.getPositionWorldOnB() : cp.getPositionWorldOnA();
				const btVector3 ballPoint = ballA ? cp.getPositionWorldOnA() : cp.getPositionWorldOnB();
				btVector3 relativeBefore = before;
				if (carMotion) {
					// Relative approach at contact, including the car's angular motion.
					relativeBefore -= carMotion->velocity + carMotion->angularVelocity.cross(worldPoint - carMotion->origin);
				}
				const float approach = -relativeBefore.dot(normal) * BT_TO_UU;
				const float change = delta.dot(normal) * BT_TO_UU;
				// Reject persistent rolling/resting contacts. RocketSim's special ball/world
				// solver may apply impulses outside the ordinary manifold impulse field.
				if (carMotion) {
					// Keep soft hits, but not resting contacts or separating manifolds.
					if (captureGentleBallContacts) {
					if (cp.getDistance() > 0.f && cp.getAppliedImpulse() <= 0.f) continue;
				} else if (approach < 25.f || (change < 15.f && cp.getAppliedImpulse() <= 0.f)) continue;
				} else if (approach < 30.f || change < 20.f) continue;
				const btVector3 point = (carMotion ? ballPoint : worldPoint) * BT_TO_UU;
				if (ballImpactCount == BALL_IMPACT_CAPACITY) { ++ballImpactDropped; continue; }
				float* p = ballImpacts.data() + BALL_IMPACT_FLOATS * ballImpactCount++;
				p[0] = point.x(); p[1] = point.y(); p[2] = point.z();
				p[3] = normal.x(); p[4] = normal.y(); p[5] = normal.z();
				p[6] = cp.getAppliedImpulse(); // Bullet impulse units, diagnostic (may be zero).
				p[7] = approach; p[8] = change; p[9] = float(tickOffset);
				p[10] = carMotion ? float(carMotion->nativeId) : 0.f;
			}
		}
	}


	// Read actual solved chassis/static contacts. Wheel suspension raycasts are not manifolds.
	// Never change impulses, callbacks, body state or the physics tick count.
	void CaptureCarSurfaceImpacts(int tickOffset) {
		auto* dispatcher = arena->_bulletWorld.getDispatcher();
		for (int i = 0; i < dispatcher->getNumManifolds(); ++i) {
			const auto* manifold = dispatcher->getManifoldByIndexInternal(i);
			const auto* a = manifold->getBody0();
			const auto* b = manifold->getBody1();
			if (!a->hasContactResponse() || !b->hasContactResponse()) continue;
			if (a->isKinematicObject() || b->isKinematicObject()) continue;
			if (a->isStaticObject() == b->isStaticObject()) continue;
			const bool carA = !a->isStaticObject();
			const auto* dynamicBody = carA ? a : b;
			const CarImpactMotion* motion = nullptr;
			for (const auto& candidate : carImpactMotion) {
				if (candidate.body == dynamicBody) { motion = &candidate; break; }
			}
			if (!motion) continue; // Excludes ball, other dynamic bodies, and car/car contacts.
			for (int j = 0; j < manifold->getNumContacts(); ++j) {
				const auto& cp = manifold->getContactPoint(j);
				if (cp.getDistance() > manifold->getContactProcessingThreshold() || cp.getDistance() > 8.f * UU_TO_BT) continue;
				btVector3 normal = carA ? cp.m_normalWorldOnB : -cp.m_normalWorldOnB;
				if (normal.length2() < 0.5f) continue;
				normal.normalize();
				const btVector3 worldPoint = carA ? cp.getPositionWorldOnB() : cp.getPositionWorldOnA();
				const btVector3 carPoint = carA ? cp.getPositionWorldOnA() : cp.getPositionWorldOnB();
				const btVector3 point = worldPoint * BT_TO_UU;
				// Include hard chassis/floor impacts for audio; frontend suppresses floor rings.
				const btVector3 before = motion->velocity + motion->angularVelocity.cross(carPoint - motion->origin);
				const btVector3 after = motion->body->getLinearVelocity() + motion->body->getAngularVelocity().cross(carPoint - motion->body->getCenterOfMassPosition());
				const float approach = -before.dot(normal) * BT_TO_UU;
				const float change = (after - before).dot(normal) * BT_TO_UU;
				if (approach < 120.f || (change < 55.f && cp.getAppliedImpulse() <= 0.f)) continue;
				if (carSurfaceImpactCount == CAR_SURFACE_IMPACT_CAPACITY) { ++carSurfaceImpactDropped; continue; }
				float* p = carSurfaceImpacts.data() + CAR_SURFACE_IMPACT_FLOATS * carSurfaceImpactCount++;
				p[0] = point.x(); p[1] = point.y(); p[2] = point.z();
				p[3] = normal.x(); p[4] = normal.y(); p[5] = normal.z();
				p[6] = cp.getAppliedImpulse(); p[7] = approach; p[8] = change;
				p[9] = float(tickOffset); p[10] = float(motion->nativeId);
			}
		}
	}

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
		.function("spawnPredictionCar", &PhysicsWorld::SpawnPredictionCar)
		.function("removeCar", &PhysicsWorld::RemoveCar)
		.function("getCarSlotCount", &PhysicsWorld::GetCarSlotCount)
		.function("getActiveCarCount", &PhysicsWorld::GetActiveCarCount)
		.function("setCarState", &PhysicsWorld::SetCarState)
		.function("copyCarStateFrom", &PhysicsWorld::CopyCarStateFrom)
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
		.function("setBallImpactCapture", &PhysicsWorld::SetBallImpactCapture)
		.function("setBallContactCapture", &PhysicsWorld::SetBallContactCapture)
		.function("getBallImpactPtr", &PhysicsWorld::GetBallImpactPtr)
		.function("getBallImpactCount", &PhysicsWorld::GetBallImpactCount)
		.function("getBallImpactStride", &PhysicsWorld::GetBallImpactStride)
		.function("getBallImpactDropped", &PhysicsWorld::GetBallImpactDropped)
		.function("setCarSurfaceImpactCapture", &PhysicsWorld::SetCarSurfaceImpactCapture)
		.function("getCarSurfaceImpactPtr", &PhysicsWorld::GetCarSurfaceImpactPtr)
		.function("getCarSurfaceImpactCount", &PhysicsWorld::GetCarSurfaceImpactCount)
		.function("getCarSurfaceImpactStride", &PhysicsWorld::GetCarSurfaceImpactStride)
		.function("getCarSurfaceImpactDropped", &PhysicsWorld::GetCarSurfaceImpactDropped)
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
