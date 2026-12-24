// goap_web.cpp
// Thin browser wrapper around the GOAP Outpost Defense simulation.
// The simulation itself (contract/ and sim/) is compiled unmodified from
// https://github.com/OrianAkash/GOAP. This file only forwards the calls the
// page needs and writes the views the renderer reads as one JSON string.

#include <emscripten/emscripten.h>

#include <cstdio>
#include <string>

#include "contract/Contract.h"
#include "sim/Action.h"

using namespace goap;

namespace {

Simulation* g_sim = nullptr;
std::string g_out;

Simulation& sim()
{
    if (!g_sim)
        g_sim = new Simulation();
    return *g_sim;
}

void num(float v)
{
    char buf[24];
    std::snprintf(buf, sizeof(buf), "%.1f", v);
    g_out += buf;
}

// goal names, action names and log lines are plain ASCII, but escape anyway
void str(const std::string& s)
{
    g_out += '"';
    for (char c : s) {
        if (c == '"' || c == '\\')
            g_out += '\\';
        g_out += c;
    }
    g_out += '"';
}

} // namespace

extern "C" {

EMSCRIPTEN_KEEPALIVE void goap_tick(float dt)            { sim().tick(dt); }
EMSCRIPTEN_KEEPALIVE void goap_reset()                   { sim().reset(); }
EMSCRIPTEN_KEEPALIVE void goap_threat(float x, float y)  { sim().spawnThreat({ x, y }); }
EMSCRIPTEN_KEEPALIVE void goap_weapon(float x, float y)  { sim().spawnWeapon({ x, y }); }
EMSCRIPTEN_KEEPALIVE void goap_disarm()                  { sim().removeAllWeapons(); }
EMSCRIPTEN_KEEPALIVE void goap_injure(float x, float y)  { sim().injureNearestAgent({ x, y }); }
EMSCRIPTEN_KEEPALIVE void goap_melee()                   { sim().toggleMeleeCost(); }
EMSCRIPTEN_KEEPALIVE void goap_rate(float perSecond)     { sim().setThreatSpawnRate(perSecond); }

// {"cheap":0,"hold":0,"agents":[...],"things":[...],"log":[...]}
EMSCRIPTEN_KEEPALIVE const char* goap_state()
{
    Simulation& s = sim();
    const std::vector<Action> actions = buildActionList(s.meleeCheap());

    g_out = "{\"cheap\":";
    g_out += s.meleeCheap() ? "1" : "0";
    g_out += ",\"hold\":";
    g_out += s.holdingLine() ? "1" : "0";

    g_out += ",\"agents\":[";
    bool first = true;
    for (const AgentView& a : s.agents()) {
        if (!first) g_out += ',';
        first = false;
        g_out += "{\"id\":" + std::to_string(a.id) + ",\"x\":";
        num(a.pos.x);
        g_out += ",\"y\":";
        num(a.pos.y);
        g_out += ",\"hp\":";
        num(a.health);
        g_out += ",\"gun\":";
        g_out += a.hasWeapon ? "1" : "0";
        g_out += ",\"phase\":" + std::to_string((int)a.phase) + ",\"goal\":";
        str(a.goalName);
        g_out += ",\"step\":" + std::to_string(a.currentStep) + ",\"plan\":[";
        for (std::size_t i = 0; i < a.plan.size(); i++) {
            int cost = 0;
            for (const Action& act : actions)
                if (act.name == a.plan[i])
                    cost = act.cost;
            if (i) g_out += ',';
            g_out += '[';
            str(a.plan[i]);
            g_out += ',' + std::to_string(cost) + ']';
        }
        g_out += ']';
        if (a.hasTarget) {
            g_out += ",\"tx\":";
            num(a.targetPos.x);
            g_out += ",\"ty\":";
            num(a.targetPos.y);
        }
        g_out += '}';
    }

    g_out += "],\"things\":[";
    first = true;
    for (const EntityView& e : s.entities()) {
        if (!first) g_out += ',';
        first = false;
        g_out += "[" + std::to_string((int)e.type) + ",";
        num(e.pos.x);
        g_out += ',';
        num(e.pos.y);
        g_out += ',';
        num(e.maxHealth > 0.f ? e.health / e.maxHealth * 100.f : 0.f);
        g_out += ',' + std::to_string(e.id) + ']';
    }

    // last few log lines
    g_out += "],\"log\":[";
    const std::vector<std::string>& log = s.eventLog();
    std::size_t from = log.size() > 6 ? log.size() - 6 : 0;
    for (std::size_t i = from; i < log.size(); i++) {
        if (i > from) g_out += ',';
        str(log[i]);
    }
    g_out += "]}";
    return g_out.c_str();
}

} // extern "C"
