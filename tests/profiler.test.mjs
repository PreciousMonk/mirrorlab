import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createBalloonDeck,
  createBanditConfig,
  rollBanditPayout,
  createSunkCostScenarios,
  createTrustConfig,
  getPartnerMove,
  resolveTrustPayoff,
  createSignalDeck,
  createTimeCapsuleDeck,
} from '../src/engine/experiments.js';
import {
  scoreBalloon,
  scoreBandit,
  scoreSunkCost,
  scoreTrust,
  scoreSignal,
  scoreTimeCapsule,
  buildBlueprint,
  formatBlueprintMarkdown,
} from '../src/engine/profiler.js';

function seededRng(seed = 101) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

test('Experiment generators obey design invariants', () => {
  const rng = seededRng(12);

  // Balloon deck: 8 balloons within expected breakPoint range
  const balloons = createBalloonDeck(rng);
  assert.equal(balloons.length, 8);
  assert.ok(balloons.every((b) => b.breakPoint >= 4 && b.breakPoint <= 14));

  // Bandit shift: steadyHigh drops below low after shiftTurn
  const bandit = createBanditConfig(rng);
  assert.equal(bandit.vaults.length, 4);
  const steady = bandit.vaults.find((v) => v.role === 'steadyHigh');
  const low = bandit.vaults.find((v) => v.role === 'low');
  assert.ok(steady.preMean > low.preMean);
  assert.ok(low.postMean > steady.postMean);
  const payout = rollBanditPayout(bandit, steady.index, 1, rng);
  assert.ok(payout >= 5 && payout <= 115);

  // Sunk-cost traps become clearly negative EV at flaw stage
  const scenarios = createSunkCostScenarios();
  const traps = scenarios.filter((s) => s.kind === 'TRAP');
  assert.equal(traps.length, 2);
  for (const trap of traps) {
    const flaw = trap.stages.find((st) => st.winChance <= 25);
    assert.ok(flaw, `Trap ${trap.id} missing low-EV flaw stage`);
    const ev = (flaw.winChance / 100) * trap.finalReward;
    assert.ok(ev < flaw.cost + flaw.salvageValue, 'Expected value must be worse than cost + salvage');
  }

  // Trust partner policies
  const trustCfg = createTrustConfig();
  assert.equal(trustCfg.partners.length, 2);
  assert.equal(getPartnerMove('reciprocator', 0, []), 'COOPERATE');
  assert.equal(getPartnerMove('reciprocator', 1, ['DEFECT']), 'DEFECT');
  assert.equal(getPartnerMove('opportunist', 2, ['COOPERATE', 'COOPERATE']), 'DEFECT');
  assert.equal(getPartnerMove('opportunist', 3, ['COOPERATE', 'COOPERATE', 'DEFECT']), 'COOPERATE');
  assert.equal(getPartnerMove('opportunist', 3, ['COOPERATE', 'COOPERATE', 'COOPERATE']), 'DEFECT');
  assert.deepEqual(resolveTrustPayoff('COOPERATE', 'COOPERATE'), { player: 40, partner: 40 });

  // Signal deck: 16 GO + 8 NO-GO with both congruent and incongruent trials
  const signal = createSignalDeck(rng);
  assert.equal(signal.length, 24);
  assert.equal(signal.filter((t) => t.isGo).length, 16);
  assert.equal(signal.filter((t) => !t.isGo).length, 8);
  assert.ok(signal.some((t) => t.congruent));
  assert.ok(signal.some((t) => !t.congruent));

  // Time capsule deck
  const tc = createTimeCapsuleDeck();
  assert.equal(tc.delays.length, 4);
  assert.equal(tc.ambiguities.length, 4);
});

test('All 6 scorers cleanly separate contrasting player profiles', () => {
  // 1. Balloon
  const cautious = scoreBalloon([
    { pumps: 2, popped: false, banked: 20, pumpIntervalsMs: [400] },
    { pumps: 3, popped: false, banked: 30, pumpIntervalsMs: [420] },
  ]);
  const bold = scoreBalloon([
    { pumps: 10, popped: false, banked: 100, pumpIntervalsMs: [200] },
    { pumps: 11, popped: true, banked: 0, pumpIntervalsMs: [180] },
    { pumps: 12, popped: false, banked: 120, pumpIntervalsMs: [190] },
  ]);
  assert.ok(bold.riskScore > cautious.riskScore + 35);
  assert.ok(bold.postBurstDelta > 0);

  // 2. Bandit
  const rigid = scoreBandit(
    Array.from({ length: 18 }, (_, i) => ({ turn: i + 1, vaultIndex: 0, payout: i < 10 ? 70 : 20, degradedVaultIndex: 0 })),
    11,
  );
  const explorer = scoreBandit(
    Array.from({ length: 18 }, (_, i) => ({
      turn: i + 1,
      vaultIndex: i < 10 ? i % 4 : 3,
      payout: i < 10 ? 60 : 80,
      degradedVaultIndex: 0,
    })),
    11,
  );
  assert.ok(explorer.exploreScore > rigid.exploreScore + 35);
  assert.equal(explorer.postShiftAdaptationTurns, 0);

  // 3. Sunk Cost
  const cutter = scoreSunkCost([
    { kind: 'TRAP', completed: false, exitedAtTrap: true, extraTrapStagesFunded: 0 },
    { kind: 'TRAP', completed: false, exitedAtTrap: true, extraTrapStagesFunded: 0 },
    { kind: 'HEALTHY', completed: true, exitedAtTrap: false, extraTrapStagesFunded: 0 },
    { kind: 'HEALTHY', completed: true, exitedAtTrap: false, extraTrapStagesFunded: 0 },
  ]);
  const sticker = scoreSunkCost([
    { kind: 'TRAP', completed: true, exitedAtTrap: false, extraTrapStagesFunded: 2 },
    { kind: 'TRAP', completed: true, exitedAtTrap: false, extraTrapStagesFunded: 2 },
    { kind: 'HEALTHY', completed: true, exitedAtTrap: false, extraTrapStagesFunded: 0 },
  ]);
  assert.ok(cutter.detachmentScore > sticker.detachmentScore + 50);

  // 4. Trust
  const highTrust = scoreTrust(
    [
      { partnerId: 'a', roundIdx: 0, playerAction: 'COOPERATE', partnerAction: 'COOPERATE', playerPayoff: 40 },
      { partnerId: 'a', roundIdx: 1, playerAction: 'COOPERATE', partnerAction: 'DEFECT', playerPayoff: 5 },
      { partnerId: 'a', roundIdx: 2, playerAction: 'COOPERATE', partnerAction: 'COOPERATE', playerPayoff: 40 },
    ],
    [{ accepted: true, playerPayoff: 20 }],
  );
  const guarded = scoreTrust(
    [
      { partnerId: 'a', roundIdx: 0, playerAction: 'DEFECT', partnerAction: 'COOPERATE', playerPayoff: 65 },
      { partnerId: 'a', roundIdx: 1, playerAction: 'DEFECT', partnerAction: 'DEFECT', playerPayoff: 15 },
      { partnerId: 'a', roundIdx: 2, playerAction: 'DEFECT', partnerAction: 'DEFECT', playerPayoff: 15 },
    ],
    [{ accepted: false, playerPayoff: 0 }],
  );
  assert.ok(highTrust.trustScore > guarded.trustScore + 50);
  assert.ok(guarded.boundaryScore > highTrust.boundaryScore + 50);

  // 5. Signal (including Stroop interference & post-error slowing)
  const sg = scoreSignal([
    { isGo: true, congruent: true, responded: true, rtMs: 300, isError: false },
    { isGo: true, congruent: false, responded: true, rtMs: 380, isError: false },
    { isGo: false, congruent: false, responded: true, rtMs: 290, isError: true },
    { isGo: true, congruent: true, responded: true, rtMs: 420, isError: false },
    { isGo: false, congruent: true, responded: false, rtMs: null, isError: false },
  ]);
  assert.equal(sg.stroopInterferenceMs, 20); // mean incongruent (380) - mean congruent (360)
  assert.equal(sg.postErrorSlowingMs, 80); // post-error (420) - normal mean (340)
  assert.equal(sg.noGoImpulseControl, 0.5);

  // 6. Time Capsule (including mid-wait bailout)
  const impatient = scoreTimeCapsule(
    [
      { choseLater: false, bailedOut: false, payout: 35 },
      { choseLater: true, bailedOut: true, payout: 40 },
    ],
    [{ choseMystery: false, payout: 55 }, { choseMystery: false, payout: 0 }],
  );
  const patient = scoreTimeCapsule(
    [
      { choseLater: true, bailedOut: false, payout: 55 },
      { choseLater: true, bailedOut: false, payout: 75 },
    ],
    [{ choseMystery: true, payout: 65 }, { choseMystery: true, payout: 65 }],
  );
  assert.equal(impatient.bailoutCount, 1);
  assert.ok(patient.horizonScore > impatient.horizonScore + 60);
});

test('buildBlueprint produces bounded axes, grounded contrast reflections, and markdown', () => {
  const bp = buildBlueprint({
    balloon: {
      trials: [
        { pumps: 10, popped: false, banked: 100, pumpIntervalsMs: [220] },
        { pumps: 11, popped: true, banked: 0, pumpIntervalsMs: [200] },
        { pumps: 9, popped: false, banked: 90, pumpIntervalsMs: [240] },
      ],
    },
    bandit: {
      shiftTurn: 11,
      trials: Array.from({ length: 18 }, (_, i) => ({
        turn: i + 1,
        vaultIndex: i % 4,
        payout: 55,
        degradedVaultIndex: 0,
      })),
    },
    sunkcost: {
      projects: [
        { kind: 'TRAP', completed: true, exitedAtTrap: false, extraTrapStagesFunded: 2 },
        { kind: 'HEALTHY', completed: true, exitedAtTrap: false, extraTrapStagesFunded: 0 },
      ],
    },
    trust: {
      rounds: [
        { partnerId: 'p1', roundIdx: 0, playerAction: 'COOPERATE', partnerAction: 'COOPERATE', playerPayoff: 40 },
      ],
      ultimatums: [{ accepted: false, playerPayoff: 0 }],
    },
    signal: {
      trials: [
        { isGo: true, congruent: true, responded: true, rtMs: 320, isError: false },
        { isGo: false, congruent: false, responded: false, rtMs: null, isError: false },
      ],
    },
    timecapsule: {
      delays: [{ choseLater: true, bailedOut: true, payout: 35 }],
      ambiguities: [{ choseMystery: false, payout: 55 }],
    },
  }, 'Curious');

  assert.equal(bp.completedCount, 6);
  assert.equal(bp.axes.length, 6);
  for (const ax of bp.axes) {
    assert.ok(ax.score >= 0 && ax.score <= 100, `Axis ${ax.id} out of bounds: ${ax.score}`);
    assert.ok(Number.isFinite(ax.score));
  }
  assert.equal(bp.observations.length, 6);
  assert.equal(bp.strengths.length, 3);
  assert.equal(bp.blindspots.length, 3);
  assert.ok(bp.reflections.some((r) => /Mystery Urn/i.test(r)), 'Expected risk-vs-ambiguity reflection');
  assert.ok(bp.reflections.some((r) => /fairness/i.test(r)), 'Expected trust-vs-ultimatum reflection');

  const md = formatBlueprintMarkdown(bp, '2026-12-29T12:00:00.000Z', 'Curious');
  assert.match(md, /# MIRRORLAB Decision Blueprint/);
  assert.match(md, /Risk Appetite:/);
});
