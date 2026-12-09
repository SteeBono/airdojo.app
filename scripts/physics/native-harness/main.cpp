// Run JSON scenarios against native RocketSim to generate reference telemetry fixtures.

#include "RocketSim.h"
#include "../common/PhysicsWorldSetup.h"
#include "vendor/json.hpp"
#include <cmath>
#include <cstdio>
#include <fstream>
#include <sstream>
#include <vector>
#include <string>

using namespace RocketSim;
using json = nlohmann::json;

static Vec ReadVec3(const json& arr) {
	return Vec(arr.at(0).get<float>(), arr.at(1).get<float>(), arr.at(2).get<float>());
}

static AirDojoPhysics::WorldBoundsConfig ReadWorldBounds(const json& scenario) {
	AirDojoPhysics::WorldBoundsConfig bounds = AirDojoPhysics::WorldBoundsConfig::Default();
	if (!scenario.contains("worldBounds")) return bounds;
	const json& wb = scenario.at("worldBounds");
	bounds.useCustomBroadphase = wb.value("useCustomBroadphase", bounds.useCustomBroadphase);
	if (wb.contains("min")) {
		Vec min = ReadVec3(wb.at("min"));
		bounds.minX = min.x;
		bounds.minY = min.y;
		bounds.minZ = min.z;
	}
	if (wb.contains("max")) {
		Vec max = ReadVec3(wb.at("max"));
		bounds.maxX = max.x;
		bounds.maxY = max.y;
		bounds.maxZ = max.z;
	}
	bounds.includeDefaultWalls = wb.value("includeDefaultWalls", bounds.includeDefaultWalls);
	bounds.wallExtentX = wb.value("wallExtentX", bounds.wallExtentX);
	bounds.wallHeight = wb.value("wallHeight", bounds.wallHeight);
	return bounds;
}

struct KinematicMover {
	btRigidBody* body;
	Vec basePos;
	Vec axis;
	float amplitudeUU;
	float periodSec;
};

// Returns the shape plus whether its world transform is ALREADY baked into its own geometry
// (true only for triangleMesh — see MakeTriangleMeshShape's comment on PhysicsWorldSetup.h for why
// mesh shapes, uniquely, must bake their placement at construction time rather than via the body).
static std::pair<AirDojoPhysics::ShapeHandle, bool> BuildShapeFromJson(const json& g) {
	std::string type = g.at("type").get<std::string>();
	if (type == "box") {
		Vec h = ReadVec3(g.at("halfExtents"));
		return { AirDojoPhysics::MakeBoxShape(h.x, h.y, h.z), false };
	} else if (type == "triangleMesh") {
		std::vector<float> verts;
		for (const auto& v : g.at("verts")) verts.push_back(v.get<float>());
		std::vector<int32_t> indices;
		for (const auto& i : g.at("indices")) indices.push_back(i.get<int32_t>());
		if (g.contains("kinematic")) {
			fprintf(stderr, "Kinematic triangleMesh is not supported yet (see MakeTriangleMeshShape's comment) — use a kinematic box proxy instead.\n");
			exit(1);
		}
		Vec pos = ReadVec3(g.at("pos"));
		Vec fwd = ReadVec3(g.at("rotForward"));
		Vec right = ReadVec3(g.at("rotRight"));
		Vec up = ReadVec3(g.at("rotUp"));
		return {
			AirDojoPhysics::MakeTriangleMeshShape(
				verts, indices, pos.x, pos.y, pos.z, fwd.x, fwd.y, fwd.z, right.x, right.y, right.z, up.x, up.y, up.z
			),
			true,
		};
	} else if (type == "convexHull") {
		std::vector<float> points;
		for (const auto& v : g.at("verts")) points.push_back(v.get<float>());
		return { AirDojoPhysics::MakeConvexHullShape(points), false };
	}
	fprintf(stderr, "Unknown staticGeometry type: %s\n", type.c_str());
	exit(1);
}

static std::vector<KinematicMover> AddStaticGeometryFromScenario(
	RocketSim::Arena* arena, const json& scenario, std::vector<AirDojoPhysics::ShapeHandle>& ownedShapes
) {
	std::vector<KinematicMover> movers;
	for (const auto& g : scenario.value("staticGeometry", json::array())) {
		auto [handle, transformAlreadyBaked] = BuildShapeFromJson(g);
		Vec pos = ReadVec3(g.at("pos"));
		Vec fwd = ReadVec3(g.at("rotForward"));
		Vec right = ReadVec3(g.at("rotRight"));
		Vec up = ReadVec3(g.at("rotUp"));
		bool kinematic = g.contains("kinematic");
		// For a triangleMesh shape, the real transform is already baked into its vertices — the body
		// itself must sit at the identity transform, or the geometry would be placed twice over.
		Vec bodyPos = transformAlreadyBaked ? Vec(0, 0, 0) : pos;
		Vec bodyFwd = transformAlreadyBaked ? Vec(1, 0, 0) : fwd;
		Vec bodyRight = transformAlreadyBaked ? Vec(0, 1, 0) : right;
		Vec bodyUp = transformAlreadyBaked ? Vec(0, 0, 1) : up;
		btRigidBody* body = AirDojoPhysics::AddShapeBody(
			arena, handle.shape,
			bodyPos.x, bodyPos.y, bodyPos.z,
			bodyFwd.x, bodyFwd.y, bodyFwd.z,
			bodyRight.x, bodyRight.y, bodyRight.z,
			bodyUp.x, bodyUp.y, bodyUp.z,
			g.value("friction", 0.6f), g.value("restitution", 0.3f), kinematic
		);
		handle.usedAsTopLevelBody = true;
		ownedShapes.push_back(handle);
		if (kinematic) {
			const json& k = g.at("kinematic");
			movers.push_back(KinematicMover{ body, pos, ReadVec3(k.at("axis")), k.at("amplitudeUU").get<float>(), k.at("periodSec").get<float>() });
		}
	}
	return movers;
}

static void UpdateKinematicMovers(const std::vector<KinematicMover>& movers, float simTimeSec) {
	for (const auto& m : movers) {
		float offset = m.amplitudeUU * sinf(2.0f * 3.14159265f * simTimeSec / m.periodSec);
		Vec pos = m.basePos + m.axis * offset;
		AirDojoPhysics::SetKinematicBodyTransform(
			m.body, pos.x, pos.y, pos.z, 1, 0, 0, 0, 1, 0, 0, 0, 1
		);
	}
}

struct BallConfig {
	bool enabled = false;
	Vec pos = Vec(0, 0, RLConst::BALL_REST_Z);
	Vec vel = Vec(0, 0, 0);
	Vec angVel = Vec(0, 0, 0);
	RotMat rotMat = RotMat(Vec(1, 0, 0), Vec(0, 1, 0), Vec(0, 0, 1)); // identity
};

static BallConfig ReadBallConfig(const json& scenario) {
	BallConfig cfg;
	if (!scenario.contains("ball")) return cfg;
	const json& b = scenario.at("ball");
	cfg.enabled = b.value("enabled", false);
	if (b.contains("pos")) cfg.pos = ReadVec3(b.at("pos"));
	if (b.contains("vel")) cfg.vel = ReadVec3(b.at("vel"));
	if (b.contains("angVel")) cfg.angVel = ReadVec3(b.at("angVel"));
	if (b.contains("rotForward") && b.contains("rotRight") && b.contains("rotUp")) {
		cfg.rotMat = RotMat(ReadVec3(b.at("rotForward")), ReadVec3(b.at("rotRight")), ReadVec3(b.at("rotUp")));
	}
	return cfg;
}

struct ControlSequenceEntry {
	int fromTick;
	CarControls controls;
};

static void WriteVec(std::ostringstream& out, const Vec& v) {
	out << "[" << v.x << ", " << v.y << ", " << v.z << "]";
}

static void WriteBoolArray4(std::ostringstream& out, const bool (&arr)[4]) {
	out << "[";
	for (int i = 0; i < 4; i++) {
		out << (arr[i] ? "true" : "false");
		if (i < 3) out << ", ";
	}
	out << "]";
}

static void WriteTickEntry(std::ostringstream& out, int tick, const CarState& s, bool isLast) {
	out << "    {\n";
	out << "      \"tick\": " << tick << ",\n";
	out << "      \"pos\": "; WriteVec(out, s.pos); out << ",\n";
	out << "      \"rotForward\": "; WriteVec(out, s.rotMat.forward); out << ",\n";
	out << "      \"rotRight\": "; WriteVec(out, s.rotMat.right); out << ",\n";
	out << "      \"rotUp\": "; WriteVec(out, s.rotMat.up); out << ",\n";
	out << "      \"vel\": "; WriteVec(out, s.vel); out << ",\n";
	out << "      \"angVel\": "; WriteVec(out, s.angVel); out << ",\n";
	out << "      \"boost\": " << s.boost << ",\n";
	out << "      \"isOnGround\": " << (s.isOnGround ? "true" : "false") << ",\n";
	out << "      \"isSupersonic\": " << (s.isSupersonic ? "true" : "false") << ",\n";
	out << "      \"isJumping\": " << (s.isJumping ? "true" : "false") << ",\n";
	out << "      \"hasJumped\": " << (s.hasJumped ? "true" : "false") << ",\n";
	out << "      \"isFlipping\": " << (s.isFlipping ? "true" : "false") << ",\n";
	out << "      \"hasFlipped\": " << (s.hasFlipped ? "true" : "false") << ",\n";
	out << "      \"hasDoubleJumped\": " << (s.hasDoubleJumped ? "true" : "false") << ",\n";
	out << "      \"wheelsWithContact\": "; WriteBoolArray4(out, s.wheelsWithContact); out << "\n";
	out << "    }" << (isLast ? "\n" : ",\n");
}

static void WriteBallTickEntry(std::ostringstream& out, int tick, const BallState& s, bool isLast) {
	out << "    {\n";
	out << "      \"tick\": " << tick << ",\n";
	out << "      \"pos\": "; WriteVec(out, s.pos); out << ",\n";
	out << "      \"rotForward\": "; WriteVec(out, s.rotMat.forward); out << ",\n";
	out << "      \"rotRight\": "; WriteVec(out, s.rotMat.right); out << ",\n";
	out << "      \"rotUp\": "; WriteVec(out, s.rotMat.up); out << ",\n";
	out << "      \"vel\": "; WriteVec(out, s.vel); out << ",\n";
	out << "      \"angVel\": "; WriteVec(out, s.angVel); out << "\n";
	out << "    }" << (isLast ? "\n" : ",\n");
}

int main(int argc, char** argv) {
	if (argc < 2) {
		fprintf(stderr, "Usage: %s <scenario.json>\n", argv[0]);
		return 1;
	}

	std::ifstream scenarioFile(argv[1]);
	if (!scenarioFile.is_open()) {
		fprintf(stderr, "Could not open scenario file: %s\n", argv[1]);
		return 1;
	}
	json scenario;
	scenarioFile >> scenario;

	RocketSim::Init(".", true);

	float tickRate = scenario.value("tickRate", 120.0f);
	int ticks = scenario.at("ticks").get<int>();
	std::string scenarioName = scenario.at("scenario").get<std::string>();

	AirDojoPhysics::WorldBoundsConfig worldBounds = ReadWorldBounds(scenario);
	Arena* arena = AirDojoPhysics::CreateVoidArenaWithFloor(tickRate, worldBounds);

	bool hasCar = scenario.contains("initialCar");
	Car* car = hasCar ? AirDojoPhysics::SpawnOctaneCar(arena) : nullptr;

	std::vector<AirDojoPhysics::ShapeHandle> ownedShapes;
	std::vector<KinematicMover> kinematicMovers = AddStaticGeometryFromScenario(arena, scenario, ownedShapes);

	if (hasCar) {
		const json& ic = scenario.at("initialCar");
		CarState initState = car->GetState();
		initState.pos = ReadVec3(ic.at("pos"));
		initState.vel = ReadVec3(ic.at("vel"));
		initState.angVel = ReadVec3(ic.at("angVel"));
		initState.rotMat = RotMat(ReadVec3(ic.at("rotForward")), ReadVec3(ic.at("rotRight")), ReadVec3(ic.at("rotUp")));
		initState.boost = ic.value("boost", 33.3333f);
		car->SetState(initState);
	}

	BallConfig ballConfig = ReadBallConfig(scenario);
	if (ballConfig.enabled) {
		arena->SetBallEnabled(true);
		BallState bs = arena->ball->GetState();
		bs.pos = ballConfig.pos;
		bs.vel = ballConfig.vel;
		bs.angVel = ballConfig.angVel;
		bs.rotMat = ballConfig.rotMat;
		arena->ball->SetState(bs);
	}

	std::vector<ControlSequenceEntry> seq;
	for (const auto& entry : scenario.value("controlSequence", json::array())) {
		CarControls c;
		c.throttle = entry.value("throttle", 0.0f);
		c.steer = entry.value("steer", 0.0f);
		c.pitch = entry.value("pitch", 0.0f);
		c.yaw = entry.value("yaw", 0.0f);
		c.roll = entry.value("roll", 0.0f);
		c.jump = entry.value("jump", false);
		c.boost = entry.value("boost", false);
		c.handbrake = entry.value("handbrake", false);
		seq.push_back(ControlSequenceEntry{ entry.value("fromTick", 0), c });
	}

	auto applyControlsForTick = [&](int tick) {
		if (!hasCar) return;
		CarControls active;
		for (const auto& e : seq) {
			if (e.fromTick <= tick) active = e.controls; else break;
		}
		car->controls = active;
	};

	applyControlsForTick(0);

	std::ostringstream carTicksOut;
	if (hasCar) WriteTickEntry(carTicksOut, 0, car->GetState(), false);

	std::ostringstream ballTicksOut;
	if (ballConfig.enabled) WriteBallTickEntry(ballTicksOut, 0, arena->ball->GetState(), false);

	for (int tick = 1; tick <= ticks; tick++) {
		applyControlsForTick(tick);
		UpdateKinematicMovers(kinematicMovers, (float)tick / tickRate);
		arena->Step(1); // the ONE step call — both car and ball (if enabled) advance from this same tick
		if (hasCar) WriteTickEntry(carTicksOut, tick, car->GetState(), tick == ticks);
		if (ballConfig.enabled) WriteBallTickEntry(ballTicksOut, tick, arena->ball->GetState(), tick == ticks);
	}

	std::ostringstream out;
	out << "{\n";
	out << "  \"scenario\": \"" << scenarioName << "\",\n";
	out << "  \"rocketSimCommit\": \"c2baacb8f4b441dd8505e63c2aeb5a1679b60b02\",\n";
	out << "  \"tickRate\": " << (int)tickRate << ((hasCar || ballConfig.enabled) ? ",\n" : "\n");
	if (hasCar) {
		out << "  \"ticks\": [\n" << carTicksOut.str() << "  ]" << (ballConfig.enabled ? ",\n" : "\n");
	}
	if (ballConfig.enabled) {
		out << "  \"ballTicks\": [\n" << ballTicksOut.str() << "  ]\n";
	}
	out << "}\n";

	std::string outPath = scenarioName + ".json";
	std::ofstream file(outPath);
	file << out.str();
	file.close();

	printf("Wrote fixture to %s (%d tick entries, tick 0..%d)\n", outPath.c_str(), ticks + 1, ticks);

	if (hasCar) {
		CarState finalState = car->GetState();
		printf(
			"Final car (tick %d): pos=(%.6f, %.6f, %.6f) vel=(%.6f, %.6f, %.6f) isOnGround=%d isSupersonic=%d boost=%.4f\n",
			ticks, finalState.pos.x, finalState.pos.y, finalState.pos.z,
			finalState.vel.x, finalState.vel.y, finalState.vel.z,
			(int)finalState.isOnGround, (int)finalState.isSupersonic, finalState.boost
		);
	}
	if (ballConfig.enabled) {
		BallState finalBall = arena->ball->GetState();
		printf(
			"Final ball (tick %d): pos=(%.6f, %.6f, %.6f) vel=(%.6f, %.6f, %.6f) angVel=(%.6f, %.6f, %.6f)\n",
			ticks, finalBall.pos.x, finalBall.pos.y, finalBall.pos.z,
			finalBall.vel.x, finalBall.vel.y, finalBall.vel.z,
			finalBall.angVel.x, finalBall.angVel.y, finalBall.angVel.z
		);
	}

	// MUST run after `delete arena`, not before — see the matching, corrected comment on
	// bridge.cpp's ~PhysicsWorld() for the full root-cause writeup (a real segfault found running
	// resting-on-triangle-mesh.json): Arena::~Arena() dynamic_casts every top-level body's shape to
	// decide whether to skip deleting it, which needs that shape's memory to still be valid —
	// freeing a triangle-mesh shape before `delete arena` runs left Arena dereferencing a dangling
	// pointer during its own cleanup pass.
	delete arena;
	for (auto& handle : ownedShapes) {

		bool isBvh = handle.shape->getShapeType() == TRIANGLE_MESH_SHAPE_PROXYTYPE;
		if (isBvh || !handle.usedAsTopLevelBody) {
			AirDojoPhysics::FreeShape(handle);
		}
	}
	return 0;
}
