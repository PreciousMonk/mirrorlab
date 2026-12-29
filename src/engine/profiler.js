import { mlClamp, mlMean, mlMedian, mlRound } from './experiments.js';

export function scoreBalloon(trials = []) {
  if (trials.length === 0) {
    return {
      adjustedPumps: 0,
      meanPumps: 0,
      burstRate: 0,
      postBurstDelta: 0,
      avgPumpMs: 0,
      riskScore: 50,
      lossSensitivity: 50,
      totalBanked: 0,
    };
  }

  const unpopped = trials.filter((t) => !t.popped);
  const adjustedPumps = unpopped.length > 0
    ? mlMean(unpopped.map((t) => t.pumps))
    : mlMean(trials.map((t) => t.pumps));
  const meanPumps = mlMean(trials.map((t) => t.pumps));
  const burstRate = trials.filter((t) => t.popped).length / trials.length;
  const totalBanked = trials.reduce((acc, t) => acc + (t.banked || 0), 0);

  const postBurstPumps = [];
  for (let i = 1; i < trials.length; i += 1) {
    if (trials[i - 1].popped) postBurstPumps.push(trials[i].pumps);
  }
  const postBurstDelta = postBurstPumps.length > 0
    ? mlMean(postBurstPumps) - meanPumps
    : 0;

  const allIntervals = trials.flatMap((t) => t.pumpIntervalsMs || []);
  const avgPumpMs = allIntervals.length > 0 ? mlMean(allIntervals) : 0;

  // Map ~1.5..11 adjusted pumps -> 10..95 risk score, nudged modestly by burst tolerance
  const rawRisk = ((adjustedPumps - 1.5) / 9.5) * 80 + burstRate * 20;
  const riskScore = Math.round(mlClamp(rawRisk, 5, 98));
  const lossSensitivity = Math.round(mlClamp(50 - postBurstDelta * 14, 5, 98));

  return {
    adjustedPumps: mlRound(adjustedPumps, 2),
    meanPumps: mlRound(meanPumps, 2),
    burstRate: mlRound(burstRate, 2),
    postBurstDelta: mlRound(postBurstDelta, 2),
    avgPumpMs: Math.round(avgPumpMs),
    riskScore,
    lossSensitivity,
    totalBanked,
  };
}

export function scoreBandit(trials = [], shiftTurn = 11) {
  if (trials.length === 0) {
    return {
      uniqueVaultsFirst6: 0,
      switchRate: 0,
      switchAfterLowRate: 0,
      postShiftAdaptationTurns: null,
      totalPayout: 0,
      exploreScore: 50,
      adaptScore: 50,
    };
  }

  const first6 = trials.slice(0, 6);
  const uniqueVaultsFirst6 = new Set(first6.map((t) => t.vaultIndex)).size;
  const totalPayout = trials.reduce((acc, t) => acc + (t.payout || 0), 0);

  let switches = 0;
  let lowTrials = 0;
  let switchesAfterLow = 0;
  for (let i = 1; i < trials.length; i += 1) {
    const prev = trials[i - 1];
    const curr = trials[i];
    if (curr.vaultIndex !== prev.vaultIndex) switches += 1;
    if (prev.payout < 40) {
      lowTrials += 1;
      if (curr.vaultIndex !== prev.vaultIndex) switchesAfterLow += 1;
    }
  }
  const switchRate = trials.length > 1 ? switches / (trials.length - 1) : 0;
  const switchAfterLowRate = lowTrials > 0 ? switchesAfterLow / lowTrials : 0.5;

  // Post-shift adaptation: how many turns from shiftTurn onward until player switches away from the degraded steadyHigh vault (or chooses a non-degraded vault)
  const postTrials = trials.filter((t) => t.turn >= shiftTurn);
  let postShiftAdaptationTurns = null;
  if (postTrials.length > 0) {
    const degradedIdx = postTrials[0].degradedVaultIndex;
    if (typeof degradedIdx === 'number') {
      const idx = postTrials.findIndex((t) => t.vaultIndex !== degradedIdx);
      postShiftAdaptationTurns = idx >= 0 ? idx : postTrials.length;
    } else {
      const firstChoice = postTrials[0].vaultIndex;
      const idx = postTrials.findIndex((t) => t.vaultIndex !== firstChoice);
      postShiftAdaptationTurns = idx >= 0 ? idx : postTrials.length;
    }
  }

  const adaptComponent = postShiftAdaptationTurns === null
    ? 50
    : mlClamp(100 - postShiftAdaptationTurns * 14, 10, 100);
  const breadthComponent = (uniqueVaultsFirst6 / 4) * 100;
  const rawExplore = breadthComponent * 0.42 + switchRate * 100 * 0.30 + adaptComponent * 0.28;
  const exploreScore = Math.round(mlClamp(rawExplore, 5, 98));

  return {
    uniqueVaultsFirst6,
    switchRate: mlRound(switchRate, 2),
    switchAfterLowRate: mlRound(switchAfterLowRate, 2),
    postShiftAdaptationTurns,
    totalPayout,
    exploreScore,
    adaptScore: Math.round(adaptComponent),
  };
}

export function scoreSunkCost(projectResults = []) {
  if (projectResults.length === 0) {
    return {
      trapCutRate: 0,
      healthyFinishRate: 0,
      extraTrapStagesFunded: 0,
      detachmentScore: 50,
    };
  }

  const traps = projectResults.filter((p) => p.kind === 'TRAP');
  const healthies = projectResults.filter((p) => p.kind === 'HEALTHY');

  const trapsCut = traps.filter((p) => p.exitedAtTrap).length;
  const trapCutRate = traps.length > 0 ? trapsCut / traps.length : 0.5;
  const extraTrapStagesFunded = traps.reduce((acc, p) => acc + (p.extraTrapStagesFunded || 0), 0);

  const healthyFinished = healthies.filter((p) => p.completed).length;
  const healthyFinishRate = healthies.length > 0 ? healthyFinished / healthies.length : 0.5;

  // Reward cutting traps cleanly and not over-funding negative-EV stages, while gently checking we didn't just abandon healthy positive-EV projects indiscriminately
  const rawDetach = trapCutRate * 75 + (healthyFinishRate * 25) - extraTrapStagesFunded * 14;
  const detachmentScore = Math.round(mlClamp(rawDetach, 5, 98));

  return {
    trapCutRate: mlRound(trapCutRate, 2),
    healthyFinishRate: mlRound(healthyFinishRate, 2),
    extraTrapStagesFunded,
    detachmentScore,
  };
}

export function scoreTrust(trustRounds = [], ultimatumResults = []) {
  if (trustRounds.length === 0 && ultimatumResults.length === 0) {
    return {
      openingTrustRate: 0.5,
      coopRate: 0.5,
      retaliationRate: 0.5,
      forgivenessRate: 0.5,
      unfairRejectRate: 0.5,
      totalPlayerPayoff: 0,
      trustScore: 50,
      boundaryScore: 50,
    };
  }

  const openings = trustRounds.filter((r) => r.roundIdx === 0);
  const openingTrustRate = openings.length > 0
    ? openings.filter((r) => r.playerAction === 'COOPERATE').length / openings.length
    : 0.5;

  const coopRate = trustRounds.length > 0
    ? trustRounds.filter((r) => r.playerAction === 'COOPERATE').length / trustRounds.length
    : 0.5;

  // Retaliation: after partner defected in same partner sequence, did player defect next round?
  let betrayalChances = 0;
  let retaliations = 0;
  let repairChances = 0;
  let forgave = 0;
  for (let i = 1; i < trustRounds.length; i += 1) {
    const prev = trustRounds[i - 1];
    const curr = trustRounds[i];
    if (curr.partnerId !== prev.partnerId) continue;
    if (prev.partnerAction === 'DEFECT') {
      betrayalChances += 1;
      if (curr.playerAction === 'DEFECT') retaliations += 1;
    } else if (prev.partnerAction === 'COOPERATE' && prev.playerAction === 'DEFECT') {
      repairChances += 1;
      if (curr.playerAction === 'COOPERATE') forgave += 1;
    }
  }
  const retaliationRate = betrayalChances > 0 ? retaliations / betrayalChances : 0;
  const forgivenessRate = repairChances > 0 ? forgave / repairChances : coopRate;

  const unfairRejects = ultimatumResults.filter((u) => u.accepted === false).length;
  const unfairRejectRate = ultimatumResults.length > 0 ? unfairRejects / ultimatumResults.length : 0.5;

  const totalPlayerPayoff = trustRounds.reduce((acc, r) => acc + (r.playerPayoff || 0), 0)
    + ultimatumResults.reduce((acc, u) => acc + (u.playerPayoff || 0), 0);

  const rawTrust = openingTrustRate * 38 + coopRate * 42 + forgivenessRate * 20;
  const trustScore = Math.round(mlClamp(rawTrust, 5, 98));
  const boundaryScore = Math.round(mlClamp(retaliationRate * 50 + unfairRejectRate * 50, 5, 98));

  return {
    openingTrustRate: mlRound(openingTrustRate, 2),
    coopRate: mlRound(coopRate, 2),
    retaliationRate: mlRound(retaliationRate, 2),
    forgivenessRate: mlRound(forgivenessRate, 2),
    unfairRejectRate: mlRound(unfairRejectRate, 2),
    totalPlayerPayoff,
    trustScore,
    boundaryScore,
  };
}

export function scoreSignal(trials = []) {
  if (trials.length === 0) {
    return {
      goAccuracy: 0,
      noGoImpulseControl: 0,
      medianGoMs: 0,
      stroopInterferenceMs: 0,
      postErrorSlowingMs: 0,
      disciplineScore: 50,
    };
  }

  const goTrials = trials.filter((t) => t.isGo);
  const noGoTrials = trials.filter((t) => !t.isGo);

  const goHits = goTrials.filter((t) => t.responded);
  const goAccuracy = goTrials.length > 0 ? goHits.length / goTrials.length : 0;

  const noGoErrors = noGoTrials.filter((t) => t.responded);
  const noGoImpulseControl = noGoTrials.length > 0
    ? 1 - noGoErrors.length / noGoTrials.length
    : 1;

  const validGoRts = goHits.map((t) => t.rtMs).filter((v) => typeof v === 'number' && v > 0);
  const medianGoMs = validGoRts.length > 0 ? mlMedian(validGoRts) : 0;

  const congruentRts = goHits.filter((t) => t.congruent && t.rtMs > 0).map((t) => t.rtMs);
  const incongruentRts = goHits.filter((t) => !t.congruent && t.rtMs > 0).map((t) => t.rtMs);
  const stroopInterferenceMs = (congruentRts.length > 0 && incongruentRts.length > 0)
    ? mlMean(incongruentRts) - mlMean(congruentRts)
    : 0;

  const postErrorRts = [];
  const normalRts = [];
  for (let i = 0; i < trials.length; i += 1) {
    const t = trials[i];
    if (!t.isGo || !t.responded || !(t.rtMs > 0)) continue;
    if (i > 0 && trials[i - 1].isError) postErrorRts.push(t.rtMs);
    else normalRts.push(t.rtMs);
  }
  const postErrorSlowingMs = (postErrorRts.length > 0 && normalRts.length > 0)
    ? mlMean(postErrorRts) - mlMean(normalRts)
    : 0;

  // High impulse control (braking on RED) + accurate GO responses + low Stroop penalty
  const stroopPenalty = mlClamp(Math.max(0, stroopInterferenceMs) / 20, 0, 12);
  const rawDiscipline = noGoImpulseControl * 64 + goAccuracy * 36 - stroopPenalty;
  const disciplineScore = Math.round(mlClamp(rawDiscipline, 5, 98));

  return {
    goAccuracy: mlRound(goAccuracy, 2),
    noGoImpulseControl: mlRound(noGoImpulseControl, 2),
    medianGoMs: Math.round(medianGoMs),
    stroopInterferenceMs: Math.round(stroopInterferenceMs),
    postErrorSlowingMs: Math.round(postErrorSlowingMs),
    disciplineScore,
  };
}

export function scoreTimeCapsule(delayResults = [], ambiguityResults = []) {
  const patienceCompleted = delayResults.filter((d) => d.choseLater && !d.bailedOut).length;
  const bailoutCount = delayResults.filter((d) => d.bailedOut).length;
  const patienceRate = delayResults.length > 0 ? patienceCompleted / delayResults.length : 0.5;

  const mysteryCount = ambiguityResults.filter((a) => a.choseMystery).length;
  const ambiguityRate = ambiguityResults.length > 0 ? mysteryCount / ambiguityResults.length : 0.5;

  const totalEarned = delayResults.reduce((acc, d) => acc + (d.payout || 0), 0)
    + ambiguityResults.reduce((acc, a) => acc + (a.payout || 0), 0);

  const rawHorizon = patienceRate * 58 + ambiguityRate * 42 - bailoutCount * 6;
  const horizonScore = Math.round(mlClamp(rawHorizon, 5, 98));

  return {
    patienceRate: mlRound(patienceRate, 2),
    bailoutCount,
    ambiguityRate: mlRound(ambiguityRate, 2),
    totalEarned,
    horizonScore,
  };
}

function classifyArchetype(axesMap) {
  const sorted = Object.values(axesMap).sort((a, b) => Math.abs(b.score - 50) - Math.abs(a.score - 50));
  const top = sorted[0];
  const second = sorted[1];

  const hi = (id) => (axesMap[id]?.score ?? 50) >= 60;
  const lo = (id) => (axesMap[id]?.score ?? 50) <= 40;

  if (hi('risk') && hi('explore')) {
    return { title: 'Calculated Pioneer', tagline: 'You test unknown territory willingly and adjust quickly when the rules shift.' };
  }
  if (hi('detachment') && hi('discipline')) {
    return { title: 'Cold-Eyed Architect', tagline: 'You separate past effort from future odds and keep motor impulses tightly leashed.' };
  }
  if (lo('risk') && hi('horizon')) {
    return { title: 'Patient Preservator', tagline: 'You guard against preventable drops yet gladly wait for stronger future payoffs.' };
  }
  if (hi('trust') && hi('detachment')) {
    return { title: 'Pragmatic Collaborator', tagline: 'You extend goodwill early, but you cut dead ends without sentimentality.' };
  }
  if (lo('detachment') && hi('trust')) {
    return { title: 'Steadfast Loyalist', tagline: 'You stay committed to people and plans — sometimes past the point where odds turn.' };
  }
  if (hi('risk') && lo('discipline')) {
    return { title: 'Instinctive Sprinter', tagline: 'You lean into momentum and reward fast, occasionally outrunning your own brake pedal.' };
  }
  if (lo('trust') && hi('explore')) {
    return { title: 'Independent Tactician', tagline: 'You prefer sampling systems yourself over relying on another party’s goodwill.' };
  }
  if (top && Math.abs(top.score - 50) >= 12) {
    const pole = top.score >= 50 ? top.highPole : top.lowPole;
    const secondPole = second && Math.abs(second.score - 50) >= 10
      ? ` × ${second.score >= 50 ? second.highPole : second.lowPole}`
      : '';
    return {
      title: `Balanced ${pole.split(' ').slice(-1)[0]}`,
      tagline: `Your clearest behavioral tilt is ${pole}${secondPole}, while most other axes stay adaptable.`,
    };
  }
  return {
    title: 'Adaptive Generalist',
    tagline: 'You stayed near the center across multiple experiments, flexing strategies with the task.',
  };
}

export function buildBlueprint(experimentData = {}, moodTag = 'Calm') {
  const b = experimentData.balloon ? scoreBalloon(experimentData.balloon.trials) : null;
  const bn = experimentData.bandit ? scoreBandit(experimentData.bandit.trials, experimentData.bandit.shiftTurn) : null;
  const sc = experimentData.sunkcost ? scoreSunkCost(experimentData.sunkcost.projects) : null;
  const tr = experimentData.trust ? scoreTrust(experimentData.trust.rounds, experimentData.trust.ultimatums) : null;
  const sg = experimentData.signal ? scoreSignal(experimentData.signal.trials) : null;
  const tc = experimentData.timecapsule ? scoreTimeCapsule(experimentData.timecapsule.delays, experimentData.timecapsule.ambiguities) : null;

  const axes = [
    {
      id: 'risk',
      label: 'Risk Appetite',
      lowPole: 'Cautious Preservation',
      highPole: 'Bold Risk-Taking',
      score: b ? b.riskScore : 50,
      measured: Boolean(b),
      summary: b
        ? `${b.adjustedPumps} avg safe pumps · ${Math.round(b.burstRate * 100)}% pop rate`
        : 'Not yet measured',
    },
    {
      id: 'explore',
      label: 'Exploration',
      lowPole: 'Steady Optimizer',
      highPole: 'Curious Explorer',
      score: bn ? bn.exploreScore : 50,
      measured: Boolean(bn),
      summary: bn
        ? `${bn.uniqueVaultsFirst6}/4 vaults sampled early · ${bn.postShiftAdaptationTurns ?? '—'}t shift lag`
        : 'Not yet measured',
    },
    {
      id: 'detachment',
      label: 'Loss Detachment',
      lowPole: 'Committed Finisher',
      highPole: 'Clean Cutter',
      score: sc ? sc.detachmentScore : 50,
      measured: Boolean(sc),
      summary: sc
        ? `${Math.round(sc.trapCutRate * 100)}% traps exited · ${Math.round(sc.healthyFinishRate * 100)}% healthy finished`
        : 'Not yet measured',
    },
    {
      id: 'trust',
      label: 'Cooperative Trust',
      lowPole: 'Guarded Strategist',
      highPole: 'High-Trust Partner',
      score: tr ? tr.trustScore : 50,
      measured: Boolean(tr),
      summary: tr
        ? `${Math.round(tr.openingTrustRate * 100)}% opening trust · ${Math.round(tr.unfairRejectRate * 100)}% unfair reject`
        : 'Not yet measured',
    },
    {
      id: 'discipline',
      label: 'Impulse Control',
      lowPole: 'Rapid Instinct',
      highPole: 'Deliberate Brake',
      score: sg ? sg.disciplineScore : 50,
      measured: Boolean(sg),
      summary: sg
        ? `${Math.round(sg.noGoImpulseControl * 100)}% red-light stops · ${sg.medianGoMs}ms median`
        : 'Not yet measured',
    },
    {
      id: 'horizon',
      label: 'Horizon & Odds',
      lowPole: 'Immediate Certainty',
      highPole: 'Long-Horizon Comfort',
      score: tc ? tc.horizonScore : 50,
      measured: Boolean(tc),
      summary: tc
        ? `${Math.round(tc.patienceRate * 100)}% waits held · ${Math.round(tc.ambiguityRate * 100)}% mystery urns`
        : 'Not yet measured',
    },
  ];

  const axesMap = {};
  for (const ax of axes) axesMap[ax.id] = ax;

  const archetype = classifyArchetype(axesMap);

  // Data-backed observations (1 per completed experiment)
  const observations = [];
  if (b) {
    const reboundText = b.postBurstDelta <= -0.8
      ? `After a pop, you pulled back by ${Math.abs(b.postBurstDelta).toFixed(1)} pumps (strong loss sensitivity).`
      : b.postBurstDelta >= 0.8
        ? `After a pop, you pumped ${b.postBurstDelta.toFixed(1)} times MORE on the next balloon (chasing recovery).`
        : 'A pop barely shifted your pacing on the next balloon.';
    observations.push({
      expId: 'balloon',
      title: 'Pressure Balloon',
      text: `You averaged ${b.adjustedPumps} pumps on cashed-out balloons and popped ${Math.round(b.burstRate * 100)}% of them, banking $${b.totalBanked}. ${reboundText}`,
    });
  }
  if (bn) {
    const shiftText = bn.postShiftAdaptationTurns === 0
      ? 'When payouts shifted on Turn 11, you left the degraded vault immediately.'
      : bn.postShiftAdaptationTurns === 1
        ? 'When payouts shifted on Turn 11, you spotted the drop and moved within 1 turn.'
        : `When payouts shifted on Turn 11, it took ${bn.postShiftAdaptationTurns} turns before you moved off the degraded vault.`;
    observations.push({
      expId: 'bandit',
      title: 'Shifting Vaults',
      text: `In the first 6 turns you sampled ${bn.uniqueVaultsFirst6} of 4 vaults (overall switch rate ${Math.round(bn.switchRate * 100)}%). ${shiftText}`,
    });
  }
  if (sc) {
    observations.push({
      expId: 'sunkcost',
      title: 'Funding Table',
      text: `You walked away from ${Math.round(sc.trapCutRate * 100)}% of failing sunk-cost traps (${sc.extraTrapStagesFunded} extra negative-EV stages funded) and finished ${Math.round(sc.healthyFinishRate * 100)}% of healthy projects.`,
    });
  }
  if (tr) {
    observations.push({
      expId: 'trust',
      title: 'Reciprocity Table',
      text: `You opened with cooperation ${Math.round(tr.openingTrustRate * 100)}% of the time, retaliated ${Math.round(tr.retaliationRate * 100)}% after a betrayal, and rejected ${Math.round(tr.unfairRejectRate * 100)}% of lopsided ultimatum splits.`,
    });
  }
  if (sg) {
    observations.push({
      expId: 'signal',
      title: 'Signal Brake',
      text: `Median GO speed was ${sg.medianGoMs}ms with ${Math.round(sg.noGoImpulseControl * 100)}% successful braking on RED ink. Word-vs-color Stroop interference was ${sg.stroopInterferenceMs >= 0 ? '+' : ''}${sg.stroopInterferenceMs}ms, and post-error slowing was ${sg.postErrorSlowingMs >= 0 ? '+' : ''}${sg.postErrorSlowingMs}ms.`,
    });
  }
  if (tc) {
    const bailNote = tc.bailoutCount > 0 ? ` (bailing out mid-wait ${tc.bailoutCount} time${tc.bailoutCount > 1 ? 's' : ''})` : '';
    observations.push({
      expId: 'timecapsule',
      title: 'Wait & Mystery',
      text: `You completed ${Math.round(tc.patienceRate * 100)}% of real-time waits for larger payouts${bailNote}, and chose the unknown-odds Mystery Urn on ${Math.round(tc.ambiguityRate * 100)}% of draws.`,
    });
  }

  // Strengths (pick 3 grounded strengths based on actual poles)
  const strengths = [];
  if (axesMap.detachment.score >= 60) strengths.push('Able to cut losing commitments cleanly based on forward odds rather than pride.');
  if (axesMap.discipline.score >= 65) strengths.push('Strong inhibitory braking under pressure — resists misleading cues and false triggers.');
  if (axesMap.explore.score >= 60) strengths.push('Fast updater when environments change; avoids getting stuck in stale routines.');
  if (axesMap.trust.score >= 60) strengths.push('Builds positive-sum rapport early instead of assuming bad intent by default.');
  if (axesMap.horizon.score >= 60) strengths.push('Comfortable sitting through real delay and incomplete odds for higher upside.');
  if (axesMap.risk.score <= 42) strengths.push('Protects hard-won gains reliably instead of donating them back to variance.');
  if (axesMap.risk.score >= 65) strengths.push('Willing to lean into calculated variance when small safe steps under-deliver.');
  if (axesMap.trust.score <= 42) strengths.push('Naturally skeptical of naive exploitation; holds firm against asymmetric deals.');
  if (axesMap.explore.score <= 42) strengths.push('Good at extracting steady value once a reliable option is found.');
  while (strengths.length < 3) {
    const fallbacks = [
      'Balanced enough across tasks to adapt strategy when stakes shift.',
      'Self-monitoring under feedback — pauses to recalibrate instead of freezing.',
      'Consistent trade-off logic without erratic swings between extremes.',
    ];
    strengths.push(fallbacks[strengths.length]);
  }

  // Blindspots (pick 3 honest blindspots based on actual poles)
  const blindspots = [];
  if (axesMap.risk.score >= 65) blindspots.push('One-more-pump drift: easy to stay a turn too long chasing peak payoff right before failure.');
  if (axesMap.risk.score <= 40) blindspots.push('Premature cash-out: playing too safely can silently cap long-term upside.');
  if (axesMap.detachment.score <= 45) blindspots.push('Sunk-cost gravity: past money or effort makes walking away feel harder than the math warrants.');
  if (axesMap.detachment.score >= 78) blindspots.push('May exit promising efforts too sharply if a short-term setback looks like a trend.');
  if (axesMap.discipline.score <= 48) blindspots.push('Motor/mental momentum can trigger snap responses before full verification.');
  if (axesMap.explore.score <= 45) blindspots.push('Late shift detection: loyalty to a once-good habit can delay noticing it stopped working.');
  if (axesMap.explore.score >= 72) blindspots.push('Over-switching can leak steady value when normal noise looks like a downturn.');
  if (axesMap.trust.score >= 68) blindspots.push('Giving the benefit of the doubt too long can reward repeat opportunists.');
  if (axesMap.trust.score <= 38) blindspots.push('Pre-emptive guarding can miss cooperative wins with partners who would have matched you.');
  if (axesMap.horizon.score <= 42) blindspots.push('Real-time friction and unknown odds can pull you toward smaller, immediate comfort choices.');
  while (blindspots.length < 3) {
    const fallbacks = [
      'Mid-range choices can mask strong hidden triggers when stakes get personally meaningful.',
      'Context matters — fatigue or stress can pull calm habits toward extremes unexpectedly.',
      'Watch which single experiment felt most uncomfortable; discomfort usually points straight at a habit.',
    ];
    blindspots.push(fallbacks[blindspots.length]);
  }

  // Tailored contrast reflections (2–3 probing questions grounded in actual behavioral tensions)
  const reflections = [];
  if (b && tc && b.riskScore >= 60 && tc.ambiguityRate <= 0.4) {
    reflections.push('You pushed hard on the Balloon (where you knew a pop was coming), yet avoided the Mystery Urn when odds were hidden. Is uncertainty actually scarier to you than risk?');
  }
  if (tr && tr.openingTrustRate >= 0.5 && tr.unfairRejectRate >= 0.5) {
    reflections.push('You offered trust early in repeated rounds, yet rejected lopsided ultimatum splits even at a personal cost. Where in real life does fairness override pure gain for you?');
  }
  if (sc && bn && bn.exploreScore >= 58 && sc.detachmentScore <= 48) {
    reflections.push('You freely explored new Vaults, yet kept funding failing projects once money was already in. What makes a personal commitment feel harder to drop than an anonymous slot?');
  }
  if (sg && sg.noGoImpulseControl < 0.78 && sg.postErrorSlowingMs >= 35) {
    reflections.push(`You slipped on a few RED traps, then slowed by +${sg.postErrorSlowingMs}ms immediately afterward. Do you tend to rely on correction after mistakes rather than slowing down first?`);
  }
  if (b && b.postBurstDelta <= -1) {
    reflections.push(`After a Balloon popped, you pulled back by ${Math.abs(b.postBurstDelta).toFixed(1)} pumps. When a loss stings in daily life, do you protect too tightly on the very next try?`);
  }
  if (tc && tc.bailoutCount > 0) {
    reflections.push(`You chose to wait for a bigger payoff, then bailed out mid-countdown ${tc.bailoutCount} time(s). Notice the difference between wanting patience and tolerating the actual empty seconds.`);
  }
  if (reflections.length < 2) {
    reflections.push('Which experiment created the strongest urge to rush or "win back" a bad turn — and where does that exact urge show up outside a browser?');
  }
  if (reflections.length < 3) {
    reflections.push(`You tagged your state as "${moodTag}". If you replayed this exact lab when tired or stressed, which axis do you predict would swing farthest?`);
  }

  const completedCount = [b, bn, sc, tr, sg, tc].filter(Boolean).length;

  return {
    version: 1,
    moodTag,
    completedCount,
    totalExperiments: 6,
    archetype,
    axes,
    observations,
    strengths: strengths.slice(0, 3),
    blindspots: blindspots.slice(0, 3),
    reflections: reflections.slice(0, 3),
    metrics: { balloon: b, bandit: bn, sunkcost: sc, trust: tr, signal: sg, timecapsule: tc },
  };
}

export function formatBlueprintMarkdown(blueprint, timestamp = new Date().toISOString(), moodTag = blueprint.moodTag) {
  const dateStr = timestamp.slice(0, 10);
  const lines = [
    `# MIRRORLAB Decision Blueprint`,
    ``,
    `- **Date:** ${dateStr}`,
    `- **Mood Tag:** ${moodTag}`,
    `- **Archetype:** ${blueprint.archetype.title} — ${blueprint.archetype.tagline}`,
    `- **Experiments Completed:** ${blueprint.completedCount} / ${blueprint.totalExperiments}`,
    ``,
    `## 6-Axis Profile`,
    ...blueprint.axes.map((a) => `- **${a.label}:** ${a.score}/100 (${a.lowPole} ↔ ${a.highPole}) — ${a.summary}`),
    ``,
    `## Data-Backed Observations`,
    ...blueprint.observations.map((o) => `- **${o.title}:** ${o.text}`),
    ``,
    `## Strengths`,
    ...blueprint.strengths.map((s) => `- ${s}`),
    ``,
    `## Watch-Outs / Blindspots`,
    ...blueprint.blindspots.map((b) => `- ${b}`),
    ``,
    `## Reflection Prompts`,
    ...blueprint.reflections.map((r, i) => `${i + 1}. ${r}`),
    ``,
  ];
  return lines.join('\n');
}
