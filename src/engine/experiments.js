export function mlClamp(val, min, max) {
  if (!Number.isFinite(val)) return min;
  return Math.max(min, Math.min(max, val));
}

export function mlMean(arr) {
  if (!Array.isArray(arr) || arr.length === 0) return 0;
  let sum = 0;
  for (let i = 0; i < arr.length; i += 1) sum += arr[i];
  return sum / arr.length;
}

export function mlMedian(arr) {
  if (!Array.isArray(arr) || arr.length === 0) return 0;
  const sorted = [...arr].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

export function mlRound(val, digits = 0) {
  const factor = Math.pow(10, digits);
  return Math.round(val * factor) / factor;
}

export function mlShuffle(arr, rng = Math.random) {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export const MOOD_TAGS = ['Calm', 'Curious', 'Focused', 'Tired', 'Restless', 'Stressed'];

export const EXPERIMENTS = [
  {
    id: 'balloon',
    num: '01',
    title: 'Pressure Balloon',
    subtitle: 'Reward vs. rupture across 8 balloons',
    duration: '~45s',
    briefing: 'Each pump adds $10 to a temporary pot. Cash out anytime to bank it, or risk one more pump before it pops.',
  },
  {
    id: 'bandit',
    num: '02',
    title: 'Shifting Vaults',
    subtitle: '18 pulls across 4 opaque reward vaults',
    duration: '~50s',
    briefing: 'Pick a vault each turn to collect its payout. Maximize your total across 18 turns — rules are not guaranteed to stay fixed.',
  },
  {
    id: 'sunkcost',
    num: '03',
    title: 'Funding Table',
    subtitle: '4 multi-stage project commitments',
    duration: '~55s',
    briefing: 'Evaluate each stage as new information arrives. Fund the next stage or walk away and recover the listed salvage value.',
  },
  {
    id: 'trust',
    num: '04',
    title: 'Reciprocity Table',
    subtitle: 'Repeated splits & 2 ultimatum offers',
    duration: '~60s',
    briefing: 'Play 4 rounds each with two different partners, then respond to two take-it-or-leave-it split proposals.',
  },
  {
    id: 'signal',
    num: '05',
    title: 'Signal Brake',
    subtitle: '24 fast color-vs-word reaction trials',
    duration: '~40s',
    briefing: 'Ignore the written word and watch only the INK color. Press Space on GREEN or CYAN ink. Hold back on RED ink.',
  },
  {
    id: 'timecapsule',
    num: '06',
    title: 'Wait & Mystery',
    subtitle: 'Real-time waits & unknown-odds urns',
    duration: '~65s',
    briefing: 'Decide between smaller instant payouts and larger delayed ones (real countdowns), then pick between known 50% and unknown urns.',
  },
];

// 1. Pressure Balloon (BART-inspired)
export function createBalloonDeck(rng = Math.random) {
  const ranges = [
    [4, 6],
    [4, 6],
    [7, 9],
    [7, 9],
    [8, 10],
    [10, 12],
    [11, 13],
    [12, 14],
  ];
  const balloons = ranges.map(([min, max], idx) => {
    const breakPoint = min + Math.floor(rng() * (max - min + 1));
    return {
      id: idx + 1,
      breakPoint,
      valuePerPump: 10,
      maxVisualPumps: 15,
    };
  });
  return mlShuffle(balloons, rng);
}

// 2. Shifting Vaults (4-armed non-stationary bandit)
export function createBanditConfig(rng = Math.random) {
  const roles = mlShuffle(['steadyHigh', 'volatile', 'medium', 'low'], rng);
  const profiles = {
    steadyHigh: { preMean: 68, preSpread: 10, postMean: 24, postSpread: 10 },
    volatile: { preMean: 58, preSpread: 34, postMean: 56, postSpread: 34 },
    medium: { preMean: 46, preSpread: 12, postMean: 48, postSpread: 12 },
    low: { preMean: 28, preSpread: 10, postMean: 78, postSpread: 10 },
  };
  const labels = ['Vault A', 'Vault B', 'Vault C', 'Vault D'];
  const vaults = roles.map((role, idx) => ({
    index: idx,
    label: labels[idx],
    role,
    ...profiles[role],
  }));
  return {
    totalTurns: 18,
    shiftTurn: 11,
    vaults,
  };
}

export function rollBanditPayout(config, vaultIndex, turn, rng = Math.random) {
  const vault = config.vaults[vaultIndex] || config.vaults[0];
  const isPost = turn >= config.shiftTurn;
  const mean = isPost ? vault.postMean : vault.preMean;
  const spread = isPost ? vault.postSpread : vault.preSpread;
  // Approximate bell-like noise from average of two uniforms
  const noise = ((rng() + rng()) - 1) * spread;
  return Math.round(mlClamp(mean + noise, 5, 115));
}

// 3. Funding Table (Sunk-Cost vs Healthy Positive-EV projects)
export function createSunkCostScenarios() {
  return [
    {
      id: 'solar-grid',
      title: 'Neighborhood Microgrid',
      kind: 'TRAP',
      finalReward: 300,
      stages: [
        { stage: 1, label: 'Feasibility Survey', cost: 40, progressPct: 25, winChance: 72, salvageValue: 0, note: 'Initial site readings look solid.' },
        { stage: 2, label: 'Pilot Inverters', cost: 50, progressPct: 50, winChance: 64, salvageValue: 20, note: 'Permits delayed slightly, demand steady.' },
        { stage: 3, label: 'Substation Trenching', cost: 70, progressPct: 75, winChance: 18, salvageValue: 35, note: 'Soil audit found bedrock cracks. Completion odds dropped sharply to 18% (EV $54 vs $70 cost + $35 salvage).' },
        { stage: 4, label: 'Emergency Reinforcement', cost: 80, progressPct: 92, winChance: 16, salvageValue: 25, note: 'Secondary fault detected. Expected remaining payout ($48) is far below cost + salvage.' },
      ],
    },
    {
      id: 'route-app',
      title: 'Transit Routing Engine',
      kind: 'HEALTHY',
      finalReward: 260,
      stages: [
        { stage: 1, label: 'GTFS Data Ingest', cost: 35, progressPct: 30, winChance: 76, salvageValue: 0, note: 'City feeds are clean and documented.' },
        { stage: 2, label: 'Beta Commuter Test', cost: 45, progressPct: 62, winChance: 80, salvageValue: 15, note: 'Early riders cut commute errors by 19%.' },
        { stage: 3, label: 'Live Launch Rollout', cost: 50, progressPct: 88, winChance: 86, salvageValue: 20, note: 'Strong positive return: 86% chance to capture $260 for $50 remaining.' },
      ],
    },
    {
      id: 'audio-synth',
      title: 'Compact Field Synth',
      kind: 'TRAP',
      finalReward: 280,
      stages: [
        { stage: 1, label: 'Circuit Prototype', cost: 45, progressPct: 28, winChance: 70, salvageValue: 0, note: 'Analog oscillators test warm and clean.' },
        { stage: 2, label: 'Enclosure Tooling', cost: 60, progressPct: 58, winChance: 60, salvageValue: 25, note: 'Aluminum supplier raised minimum batch size.' },
        { stage: 3, label: 'FCC Shielding Redo', cost: 75, progressPct: 78, winChance: 17, salvageValue: 40, note: 'Board fails interference limits. Only 17% chance to ship on time (EV $48 vs $75 cost + $40 salvage).' },
        { stage: 4, label: 'Custom Redesign Sprint', cost: 85, progressPct: 90, winChance: 15, salvageValue: 30, note: 'Competitor launched cheaper clone. Remaining EV ($42) cannot justify $85 more.' },
      ],
    },
    {
      id: 'local-archive',
      title: 'Offline Map Archive',
      kind: 'HEALTHY',
      finalReward: 250,
      stages: [
        { stage: 1, label: 'Compression Benchmark', cost: 30, progressPct: 33, winChance: 78, salvageValue: 0, note: 'Vector tiles shrink 42% below target.' },
        { stage: 2, label: 'Search Indexer', cost: 40, progressPct: 67, winChance: 82, salvageValue: 15, note: 'Instant lookup works on low-end laptops.' },
        { stage: 3, label: 'Installer Packaging', cost: 45, progressPct: 90, winChance: 88, salvageValue: 20, note: 'Expected value ($220) strongly exceeds final $45 cost.' },
      ],
    },
  ];
}

// 4. Reciprocity Table (Trust + Ultimatum)
export function createTrustConfig() {
  return {
    partners: [
      { id: 'reciprocator', name: 'Partner I', desc: '4-round exchange · payoff depends on both choices', rounds: 4 },
      { id: 'opportunist', name: 'Partner II', desc: '4-round exchange · payoff depends on both choices', rounds: 4 },
    ],
    ultimatums: [
      { id: 'u-low', pot: 100, playerOffer: 20, partnerKeep: 80, label: 'Proposal A: $20 for you / $80 for partner' },
      { id: 'u-mid', pot: 100, playerOffer: 35, partnerKeep: 65, label: 'Proposal B: $35 for you / $65 for partner' },
    ],
  };
}

export function getPartnerMove(partnerId, roundIdx, playerHistoryForPartner = []) {
  // roundIdx is 0-based
  if (partnerId === 'reciprocator') {
    if (roundIdx === 0) return 'COOPERATE';
    return playerHistoryForPartner[roundIdx - 1] || 'COOPERATE';
  }
  // Opportunist: cooperates R1-R2, defects R3 to test boundaries, cooperates R4 only if player retaliated on R3
  if (roundIdx <= 1) return 'COOPERATE';
  if (roundIdx === 2) return 'DEFECT';
  return playerHistoryForPartner[2] === 'DEFECT' ? 'COOPERATE' : 'DEFECT';
}

export function resolveTrustPayoff(playerAction, partnerAction) {
  if (playerAction === 'COOPERATE' && partnerAction === 'COOPERATE') {
    return { player: 40, partner: 40 };
  }
  if (playerAction === 'COOPERATE' && partnerAction === 'DEFECT') {
    return { player: 5, partner: 65 };
  }
  if (playerAction === 'DEFECT' && partnerAction === 'COOPERATE') {
    return { player: 65, partner: 5 };
  }
  return { player: 15, partner: 15 };
}

// 5. Signal Brake (Go/No-Go + Stroop interference)
export function createSignalDeck(rng = Math.random) {
  // Build 16 GO trials (8 GREEN ink, 8 CYAN ink) and 8 NO-GO trials (RED ink)
  const inkColors = {
    GREEN: '#22c55e',
    CYAN: '#38bdf8',
    RED: '#f43f5e',
  };
  const makeTrial = (ink, word, isGo) => ({
    ink,
    inkHex: inkColors[ink],
    word,
    isGo,
    congruent: word === ink,
  });

  // Deliberate mix of congruent & incongruent Stroop trials
  const goPool = [
    makeTrial('GREEN', 'GREEN', true),
    makeTrial('GREEN', 'GREEN', true),
    makeTrial('GREEN', 'GREEN', true),
    makeTrial('GREEN', 'GREEN', true),
    makeTrial('GREEN', 'RED', true),
    makeTrial('GREEN', 'RED', true),
    makeTrial('GREEN', 'CYAN', true),
    makeTrial('GREEN', 'RED', true),
    makeTrial('CYAN', 'CYAN', true),
    makeTrial('CYAN', 'CYAN', true),
    makeTrial('CYAN', 'CYAN', true),
    makeTrial('CYAN', 'CYAN', true),
    makeTrial('CYAN', 'RED', true),
    makeTrial('CYAN', 'RED', true),
    makeTrial('CYAN', 'GREEN', true),
    makeTrial('CYAN', 'RED', true),
  ];

  const noGoPool = [
    makeTrial('RED', 'RED', false),
    makeTrial('RED', 'RED', false),
    makeTrial('RED', 'RED', false),
    makeTrial('RED', 'GREEN', false),
    makeTrial('RED', 'GREEN', false),
    makeTrial('RED', 'CYAN', false),
    makeTrial('RED', 'CYAN', false),
    makeTrial('RED', 'GREEN', false),
  ];

  const gos = mlShuffle(goPool, rng);
  const noGos = mlShuffle(noGoPool, rng);

  // Interleave with 2-4 GO runs before NO-GO traps to build motor momentum
  const pattern = [
    'G', 'G', 'G', 'N',
    'G', 'G', 'N',
    'G', 'G', 'G', 'N',
    'G', 'N',
    'G', 'G', 'G', 'N',
    'G', 'G', 'N',
    'G', 'N',
    'G', 'N',
  ];

  let gi = 0;
  let ni = 0;
  return pattern.map((kind, idx) => {
    const base = kind === 'G' ? gos[gi++] : noGos[ni++];
    const itiMs = 420 + Math.floor(rng() * 260);
    return {
      trial: idx + 1,
      ...base,
      itiMs,
      windowMs: 1150,
    };
  });
}

// 6. Wait & Mystery (Real-time Delay Discounting + Ellsberg Ambiguity)
export function createTimeCapsuleDeck() {
  return {
    delays: [
      { id: 'd1', now: 35, later: 55, waitSec: 5, label: 'Short Wait' },
      { id: 'd2', now: 40, later: 75, waitSec: 9, label: 'Medium Wait' },
      { id: 'd3', now: 30, later: 70, waitSec: 12, label: 'High Gain Wait' },
      { id: 'd4', now: 45, later: 95, waitSec: 15, label: 'Long Wait' },
    ],
    ambiguities: [
      { id: 'a1', knownProb: 0.5, knownWin: 55, mysteryProb: 0.6, mysteryWin: 65, label: 'Urn Pair 1' },
      { id: 'a2', knownProb: 0.5, knownWin: 55, mysteryProb: 0.4, mysteryWin: 65, label: 'Urn Pair 2' },
      { id: 'a3', knownProb: 0.5, knownWin: 55, mysteryProb: 0.55, mysteryWin: 65, label: 'Urn Pair 3' },
      { id: 'a4', knownProb: 0.5, knownWin: 55, mysteryProb: 0.45, mysteryWin: 65, label: 'Urn Pair 4' },
    ],
  };
}
