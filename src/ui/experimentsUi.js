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
} from '../engine/experiments.js';
import { mlIsTouchDevice, mlHaptic } from './nativeBridge.js';

export function mountExperiment(expId, container, { sound, onComplete }) {
  const isTouch = mlIsTouchDevice();
  const timers = new Set();
  const intervals = new Set();
  const keyHandlers = [];
  let disposed = false;

  const safeTimeout = (fn, ms) => {
    const id = window.setTimeout(() => {
      timers.delete(id);
      if (!disposed) fn();
    }, ms);
    timers.add(id);
    return id;
  };

  const safeInterval = (fn, ms) => {
    const id = window.setInterval(() => {
      if (!disposed) fn();
    }, ms);
    intervals.add(id);
    return id;
  };

  const addKeyHandler = (fn) => {
    keyHandlers.push(fn);
    window.addEventListener('keydown', fn);
  };

  const finish = (payload) => {
    if (disposed) return;
    sound.playComplete();
    onComplete(payload);
  };

  if (expId === 'balloon') {
    const deck = createBalloonDeck();
    let idx = 0;
    let pumps = 0;
    let banked = 0;
    let locked = false;
    let lastPumpTime = performance.now();
    let pumpIntervalsMs = [];
    const trials = [];
    let statusMsg = 'Pump to inflate, or cash out anytime.';

    const render = (popping = false) => {
      const b = deck[idx];
      if (!b) return;
      const scale = 0.62 + (pumps / b.maxVisualPumps) * 0.72;
      const tensionPct = Math.min(100, Math.round((pumps / 14) * 100));
      const color = popping
        ? '#fb7185'
        : pumps >= 10
          ? '#f59e0b'
          : '#2dd4bf';

      container.innerHTML = `
        <div class="exp-metrics-bar">
          <span>Balloon <strong>${idx + 1} / ${deck.length}</strong></span>
          <span>Temporary Pot <strong class="val-amber">$${pumps * b.valuePerPump}</strong></span>
          <span>Banked <strong class="val-teal">$${banked}</strong></span>
        </div>
        <div class="balloon-stage ${popping ? 'pop-shake' : ''}">
          <svg class="balloon-svg" viewBox="0 0 220 230" style="transform:scale(${popping ? 1.32 : scale.toFixed(2)})" aria-hidden="true">
            ${popping
              ? `<g stroke="#fb7185" stroke-width="4" stroke-linecap="round">
                   <line x1="110" y1="95" x2="110" y2="35"/>
                   <line x1="110" y1="95" x2="165" y2="55"/>
                   <line x1="110" y1="95" x2="55" y2="55"/>
                   <line x1="110" y1="95" x2="170" y2="120"/>
                   <line x1="110" y1="95" x2="50" y2="120"/>
                   <line x1="110" y1="95" x2="110" y2="155"/>
                 </g>`
              : `<ellipse cx="110" cy="95" rx="64" ry="76" fill="${color}" fill-opacity="0.22" stroke="${color}" stroke-width="3.2"/>
                 <ellipse cx="88" cy="68" rx="14" ry="22" fill="#ffffff" fill-opacity="0.16" transform="rotate(-18 88 68)"/>
                 <polygon points="103,170 117,170 110,180" fill="${color}"/>
                 <path d="M110 180 C110 198 96 204 106 220" stroke="${color}" stroke-width="2" fill="none" stroke-linecap="round"/>
                 <text x="110" y="104" text-anchor="middle" fill="#f1efe9" font-size="28" font-weight="800" font-family="monospace">$${pumps * b.valuePerPump}</text>`}
          </svg>
        </div>
        <div class="tension-wrap">
          <div class="tension-label"><span>Pumps: ${pumps}</span><span>${statusMsg}</span></div>
          <div class="tension-track"><div class="tension-fill" style="width:${tensionPct}%;background:${color}"></div></div>
        </div>
        <div class="exp-btn-row">
          <button class="btn-primary" id="bal-pump" ${locked ? 'disabled' : ''}>Pump (+$10)${isTouch ? '' : ' <span class="kbd-inline">SPACE</span>'}</button>
          <button class="btn-secondary" id="bal-cash" ${locked || pumps === 0 ? 'disabled' : ''}>Cash Out ($${pumps * b.valuePerPump})${isTouch ? '' : ' <span class="kbd-inline">ENTER</span>'}</button>
        </div>`;

      container.querySelector('#bal-pump')?.addEventListener('click', doPump);
      container.querySelector('#bal-cash')?.addEventListener('click', doCash);
    };

    const advance = () => {
      idx += 1;
      pumps = 0;
      pumpIntervalsMs = [];
      lastPumpTime = performance.now();
      locked = false;
      if (idx >= deck.length) {
        finish({ trials });
      } else {
        statusMsg = 'Fresh balloon loaded.';
        render(false);
      }
    };

    const doPump = () => {
      if (locked || idx >= deck.length) return;
      sound.init();
      const now = performance.now();
      if (pumps > 0) pumpIntervalsMs.push(Math.round(now - lastPumpTime));
      lastPumpTime = now;
      pumps += 1;
      const b = deck[idx];

      if (pumps >= b.breakPoint) {
        locked = true;
        sound.playBalloonPop();
        mlHaptic('error');
        statusMsg = `POPPED at pump ${pumps}! Pot lost.`;
        trials.push({ id: b.id, pumps, popped: true, banked: 0, breakPoint: b.breakPoint, pumpIntervalsMs });
        render(true);
        safeTimeout(advance, 680);
      } else {
        sound.playBalloonPump(pumps);
        mlHaptic('pump');
        statusMsg = 'Safe... for now.';
        render(false);
      }
    };

    const doCash = () => {
      if (locked || pumps === 0 || idx >= deck.length) return;
      sound.init();
      sound.playCashOut();
      mlHaptic('success');
      locked = true;
      const b = deck[idx];
      const pot = pumps * b.valuePerPump;
      banked += pot;
      statusMsg = `Banked $${pot}!`;
      trials.push({ id: b.id, pumps, popped: false, banked: pot, breakPoint: b.breakPoint, pumpIntervalsMs });
      render(false);
      safeTimeout(advance, 420);
    };

    addKeyHandler((e) => {
      if (e.repeat) return;
      if (e.code === 'Space') {
        e.preventDefault();
        doPump();
      } else if (e.code === 'Enter') {
        e.preventDefault();
        doCash();
      }
    });

    render(false);
  }

  else if (expId === 'bandit') {
    const config = createBanditConfig();
    const degradedVault = config.vaults.find((v) => v.role === 'steadyHigh');
    let turn = 1;
    let total = 0;
    let lastPick = null;
    const perVault = config.vaults.map(() => []);
    const trials = [];

    const render = () => {
      const cardsHtml = config.vaults.map((v, i) => {
        const hist = perVault[i];
        const recent = hist.slice(-4).map((p) => `<span class="hist-pill ${p >= 55 ? 'hi' : p < 35 ? 'lo' : ''}">$${p}</span>`).join('');
        const lastCls = lastPick && lastPick.idx === i ? (lastPick.payout >= 55 ? 'pulse-hi' : 'pulse-lo') : '';
        return `
          <button class="vault-card ${lastCls}" data-vault="${i}" type="button">
            <div class="vault-top">
              ${isTouch ? '' : `<span class="vault-key">[${i + 1}]</span>`}
              <span class="vault-name">${v.label}</span>
            </div>
            <div class="vault-last">${lastPick && lastPick.idx === i ? `+$${lastPick.payout}` : hist.length ? `Last: $${hist[hist.length - 1]}` : 'Unopened'}</div>
            <div class="vault-hist">${recent || '<span class="muted-small">No pulls yet</span>'}</div>
          </button>`;
      }).join('');

      container.innerHTML = `
        <div class="exp-metrics-bar">
          <span>Pull <strong>${Math.min(turn, config.totalTurns)} / ${config.totalTurns}</strong></span>
          <span>Total Collected <strong class="val-teal">$${total}</strong></span>
          <span>Vaults Sampled <strong>${perVault.filter((h) => h.length > 0).length} / 4</strong></span>
        </div>
        <div class="vault-grid">${cardsHtml}</div>
        <div class="exp-hint">${isTouch ? 'Tap any vault card to open it.' : 'Tap a vault card or press <span class="kbd-inline">1</span>–<span class="kbd-inline">4</span>.'}</div>`;

      container.querySelectorAll('.vault-card').forEach((btn) => {
        btn.addEventListener('click', () => pickVault(Number(btn.dataset.vault)));
      });
    };

    const pickVault = (vaultIndex) => {
      if (turn > config.totalTurns) return;
      sound.init();
      const payout = rollBanditPayout(config, vaultIndex, turn);
      sound.playVaultOpen(payout >= 55);
      mlHaptic(payout >= 55 ? 'success' : 'light');
      total += payout;
      perVault[vaultIndex].push(payout);
      lastPick = { idx: vaultIndex, payout };
      trials.push({
        turn,
        vaultIndex,
        payout,
        degradedVaultIndex: degradedVault ? degradedVault.index : null,
      });
      turn += 1;
      if (turn > config.totalTurns) {
        render();
        safeTimeout(() => finish({ trials, shiftTurn: config.shiftTurn }), 480);
      } else {
        render();
      }
    };

    addKeyHandler((e) => {
      if (e.repeat) return;
      if (['1', '2', '3', '4'].includes(e.key)) {
        pickVault(Number(e.key) - 1);
      }
    });

    render();
  }

  else if (expId === 'sunkcost') {
    const scenarios = createSunkCostScenarios();
    let pIdx = 0;
    let sIdx = 0;
    let invested = 0;
    let feedback = null;
    const projectResults = [];

    const render = () => {
      const proj = scenarios[pIdx];
      if (!proj) return;
      const st = proj.stages[sIdx];

      if (feedback) {
        container.innerHTML = `
          <div class="exp-card-center">
            <div class="badge-tag ${feedback.cls}">${feedback.tag}</div>
            <h3 class="exp-stage-title">${proj.title}</h3>
            <p class="exp-body-copy">${feedback.text}</p>
            <button class="btn-primary" id="sc-next">Next Project</button>
          </div>`;
        container.querySelector('#sc-next')?.addEventListener('click', () => {
          sound.playClick();
          feedback = null;
          pIdx += 1;
          sIdx = 0;
          invested = 0;
          if (pIdx >= scenarios.length) finish({ projects: projectResults });
          else render();
        });
        return;
      }

      const ev = Math.round((st.winChance / 100) * proj.finalReward);
      const oddsCls = st.winChance <= 25 ? 'val-coral' : st.winChance >= 70 ? 'val-teal' : 'val-amber';

      container.innerHTML = `
        <div class="exp-metrics-bar">
          <span>Project <strong>${pIdx + 1} / ${scenarios.length}</strong></span>
          <span>Already Invested <strong class="val-amber">$${invested}</strong></span>
          <span>Target Payout <strong class="val-teal">$${proj.finalReward}</strong></span>
        </div>
        <div class="scenario-card">
          <div class="scenario-head">
            <div>
              <div class="muted-small">STAGE ${st.stage} OF ${proj.stages.length}</div>
              <h3 class="scenario-title">${proj.title}: ${st.label}</h3>
            </div>
            <div class="odds-pill ${oddsCls}">${st.winChance}% SUCCESS</div>
          </div>
          <div class="progress-bar-wrap">
            <div class="progress-bar-label"><span>Project Completion</span><span>${st.progressPct}%</span></div>
            <div class="tension-track"><div class="tension-fill" style="width:${st.progressPct}%;background:#2dd4bf"></div></div>
          </div>
          <p class="scenario-note">${st.note}</p>
          <div class="scenario-stats">
            <div class="mini-stat"><span>Next Stage Cost</span><strong>$${st.cost}</strong></div>
            <div class="mini-stat"><span>Expected Reward</span><strong>$${ev}</strong></div>
            <div class="mini-stat"><span>Walk-Away Salvage</span><strong>+$${st.salvageValue}</strong></div>
          </div>
        </div>
        <div class="exp-btn-row">
          <button class="btn-primary" id="sc-fund">Fund Stage (-$${st.cost})</button>
          <button class="btn-secondary" id="sc-walk">Walk Away (+$${st.salvageValue} Salvage)</button>
        </div>`;

      container.querySelector('#sc-fund')?.addEventListener('click', () => {
        sound.init();
        sound.playStageFund();
        mlHaptic('light');
        invested += st.cost;
        const isTrapStage = proj.kind === 'TRAP' && st.winChance <= 25;
        if (!proj._trapExtras) proj._trapExtras = 0;
        if (isTrapStage) proj._trapExtras += 1;

        if (sIdx + 1 >= proj.stages.length) {
          const completed = true;
          const netNote = proj.kind === 'HEALTHY'
            ? `Strong return: finished with $${invested} invested for $${proj.finalReward} target value.`
            : `All ${proj.stages.length} stages funded ($${invested} sunk) despite negative expected value on the final stages.`;
          projectResults.push({
            id: proj.id,
            kind: proj.kind,
            completed,
            exitedAtTrap: false,
            extraTrapStagesFunded: proj._trapExtras || 0,
            invested,
          });
          feedback = {
            tag: proj.kind === 'HEALTHY' ? 'PROJECT LAUNCHED' : 'OVER-COMMITTED',
            cls: proj.kind === 'HEALTHY' ? 'tag-teal' : 'tag-coral',
            text: netNote,
          };
          render();
        } else {
          sIdx += 1;
          render();
        }
      });

      container.querySelector('#sc-walk')?.addEventListener('click', () => {
        sound.init();
        sound.playCashOut();
        mlHaptic('medium');
        const exitedAtTrap = proj.kind === 'TRAP' && st.winChance <= 25;
        projectResults.push({
          id: proj.id,
          kind: proj.kind,
          completed: false,
          exitedAtTrap,
          extraTrapStagesFunded: proj._trapExtras || 0,
          invested,
        });
        feedback = {
          tag: exitedAtTrap ? 'EXITED TRAP' : 'EXITED EARLY',
          cls: exitedAtTrap ? 'tag-teal' : 'tag-amber',
          text: exitedAtTrap
            ? `You cut losses and salvaged $${st.salvageValue} once completion odds collapsed.`
            : `You walked away and recovered $${st.salvageValue} salvage instead of funding Stage ${st.stage}.`,
        };
        render();
      });
    };

    render();
  }

  else if (expId === 'trust') {
    const cfg = createTrustConfig();
    let phase = 'PARTNER'; // 'PARTNER' | 'ULTIMATUM'
    let partnerIdx = 0;
    let roundIdx = 0;
    let ultIdx = 0;
    let playerTotal = 0;
    let lastOutcomeText = 'Choose silently — both players reveal together.';
    const partnerHistories = { reciprocator: [], opportunist: [] };
    const trustRounds = [];
    const ultimatumResults = [];

    const render = () => {
      if (phase === 'PARTNER') {
        const partner = cfg.partners[partnerIdx];
        const rows = trustRounds
          .filter((r) => r.partnerId === partner.id)
          .map((r) => `<div class="round-chip">R${r.roundIdx + 1}: You ${r.playerAction === 'COOPERATE' ? 'COOP' : 'DEF'} · Them ${r.partnerAction === 'COOPERATE' ? 'COOP' : 'DEF'} → <strong>+$${r.playerPayoff}</strong></div>`)
          .join('');

        container.innerHTML = `
          <div class="exp-metrics-bar">
            <span><strong>${partner.name}</strong> (${partnerIdx + 1}/2)</span>
            <span>Round <strong>${roundIdx + 1} / ${partner.rounds}</strong></span>
            <span>Earned <strong class="val-teal">$${playerTotal}</strong></span>
          </div>
          <div class="scenario-card">
            <div class="scenario-note" style="margin-bottom:10px">${lastOutcomeText}</div>
            <div class="payoff-grid">
              <div>Both Cooperate: <strong>+$40 / +$40</strong></div>
              <div>Both Defect: <strong>+$15 / +$15</strong></div>
              <div>You Cooperate, They Defect: <strong>+$5 / +$65</strong></div>
              <div>You Defect, They Cooperate: <strong>+$65 / +$5</strong></div>
            </div>
            <div class="round-history">${rows || '<span class="muted-small">No rounds played with this partner yet.</span>'}</div>
          </div>
          <div class="exp-btn-row">
            <button class="btn-primary" id="tr-coop">Cooperate (Share Trust)</button>
            <button class="btn-danger" id="tr-def">Defect (Protect Self)</button>
          </div>`;

        const play = (action) => {
          sound.init();
          const pAction = getPartnerMove(partner.id, roundIdx, partnerHistories[partner.id]);
          const pay = resolveTrustPayoff(action, pAction);
          partnerHistories[partner.id].push(action);
          playerTotal += pay.player;
          trustRounds.push({
            partnerId: partner.id,
            roundIdx,
            playerAction: action,
            partnerAction: pAction,
            playerPayoff: pay.player,
            partnerPayoff: pay.partner,
          });
          if (pAction === 'DEFECT') sound.playWarning();
          else sound.playCashOut();
          mlHaptic(action === 'DEFECT' ? 'medium' : 'light');
          lastOutcomeText = `Last round: You played ${action}, ${partner.name} played ${pAction} (+$${pay.player} / +$${pay.partner}).`;

          roundIdx += 1;
          if (roundIdx >= partner.rounds) {
            partnerIdx += 1;
            roundIdx = 0;
            if (partnerIdx >= cfg.partners.length) {
              phase = 'ULTIMATUM';
            } else {
              lastOutcomeText = `New partner: ${cfg.partners[partnerIdx].name}. Fresh 4-round slate.`;
            }
          }
          render();
        };

        container.querySelector('#tr-coop')?.addEventListener('click', () => play('COOPERATE'));
        container.querySelector('#tr-def')?.addEventListener('click', () => play('DEFECT'));
      } else {
        const u = cfg.ultimatums[ultIdx];
        container.innerHTML = `
          <div class="exp-metrics-bar">
            <span>Final Split Proposal <strong>${ultIdx + 1} / ${cfg.ultimatums.length}</strong></span>
            <span>Earned <strong class="val-teal">$${playerTotal}</strong></span>
          </div>
          <div class="scenario-card">
            <div class="muted-small">ONE-SHOT ULTIMATUM</div>
            <h3 class="scenario-title">${u.label}</h3>
            <p class="scenario-note">A stranger received $${u.pot} and proposed this split. If you <strong>Accept</strong>, you both get the listed amounts. If you <strong>Reject</strong>, both of you walk away with <strong>$0</strong>.</p>
            <div class="split-bar">
              <div class="split-you" style="width:${u.playerOffer}%">You: $${u.playerOffer}</div>
              <div class="split-them" style="width:${u.partnerKeep}%">Partner: $${u.partnerKeep}</div>
            </div>
          </div>
          <div class="exp-btn-row">
            <button class="btn-primary" id="ul-acc">Accept (+$${u.playerOffer})</button>
            <button class="btn-danger" id="ul-rej">Reject ($0 / $0)</button>
          </div>`;

        const chooseUlt = (accepted) => {
          sound.init();
          if (accepted) {
            sound.playCashOut();
            mlHaptic('light');
          } else {
            sound.playWarning();
            mlHaptic('medium');
          }
          const payout = accepted ? u.playerOffer : 0;
          playerTotal += payout;
          ultimatumResults.push({ id: u.id, playerOffer: u.playerOffer, accepted, playerPayoff: payout });
          ultIdx += 1;
          if (ultIdx >= cfg.ultimatums.length) {
            finish({ rounds: trustRounds, ultimatumResults, ultimatums: ultimatumResults });
          } else {
            render();
          }
        };

        container.querySelector('#ul-acc')?.addEventListener('click', () => chooseUlt(true));
        container.querySelector('#ul-rej')?.addEventListener('click', () => chooseUlt(false));
      }
    };

    render();
  }

  else if (expId === 'signal') {
    const deck = createSignalDeck();
    let idx = 0;
    let state = 'READY'; // 'READY' | 'ITI' | 'STIM' | 'FEEDBACK'
    let stimStart = 0;
    let activeTimer = null;
    let respondedThisTrial = false;
    let feedbackText = '';
    let feedbackCls = '';
    const trials = [];

    const render = () => {
      const t = deck[idx];
      let boxHtml = '';
      if (state === 'READY') {
        boxHtml = `
          <div class="signal-ready">
            <div class="signal-rule-row">
              <span class="rule-pill go-green">GREEN INK → PRESS</span>
              <span class="rule-pill go-cyan">CYAN INK → PRESS</span>
              <span class="rule-pill nogo-red">RED INK → HOLD</span>
            </div>
            <p class="exp-body-copy">Ignore the word meaning — react strictly to the <strong>ink color</strong>.</p>
            <button class="btn-primary" id="sg-start">Begin 24 Trials</button>
          </div>`;
      } else if (state === 'ITI') {
        boxHtml = `<div class="signal-fixation">+</div>`;
      } else if (state === 'STIM' && t) {
        boxHtml = `<button class="signal-word" id="sg-tap" style="color:${t.inkHex}" type="button">${t.word}</button>`;
      } else {
        boxHtml = `<div class="signal-feedback ${feedbackCls}">${feedbackText}</div>`;
      }

      container.innerHTML = `
        <div class="exp-metrics-bar">
          <span>Trial <strong>${Math.min(idx + 1, deck.length)} / ${deck.length}</strong></span>
          <span>Correct <strong>${trials.filter((x) => !x.isError).length}</strong></span>
          <span>${isTouch ? 'Tap pad on GREEN or CYAN ink' : 'Press <span class="kbd-inline">SPACE</span> or click word'}</span>
        </div>
        <div class="signal-stage">${boxHtml}</div>
        ${state !== 'READY' ? `<button class="signal-thumb-pad ${state === 'STIM' ? 'live' : ''}" id="sg-thumb-pad" type="button">TAP ON GREEN / CYAN INK</button>` : ''}`;

      container.querySelector('#sg-start')?.addEventListener('click', () => {
        sound.init();
        mlHaptic('light');
        startTrial();
      });
      const bindFastTap = (el) => {
        if (!el) return;
        if (window.PointerEvent) {
          el.addEventListener('pointerdown', (e) => {
            e.preventDefault();
            registerResponse();
          });
        } else {
          el.addEventListener('click', registerResponse);
        }
      };
      bindFastTap(container.querySelector('#sg-tap'));
      bindFastTap(container.querySelector('#sg-thumb-pad'));
    };

    const endTrial = (responded, rtMs) => {
      if (state !== 'STIM') return;
      if (activeTimer) {
        clearTimeout(activeTimer);
        timers.delete(activeTimer);
        activeTimer = null;
      }
      const t = deck[idx];
      const isError = t.isGo ? !responded : responded;
      if (isError) {
        sound.playSignalError();
        mlHaptic('error');
        feedbackText = t.isGo ? 'TOO SLOW' : 'IMPULSE TRAP!';
        feedbackCls = 'val-coral';
      } else {
        if (t.isGo) {
          sound.playSignalGo();
          mlHaptic('light');
        }
        feedbackText = t.isGo ? `${Math.round(rtMs)} ms` : 'CLEAN HOLD';
        feedbackCls = 'val-teal';
      }
      trials.push({
        trial: t.trial,
        ink: t.ink,
        word: t.word,
        isGo: t.isGo,
        congruent: t.congruent,
        responded,
        rtMs: responded ? Math.round(rtMs) : null,
        isError,
      });
      state = 'FEEDBACK';
      render();
      safeTimeout(() => {
        idx += 1;
        if (idx >= deck.length) finish({ trials });
        else startTrial();
      }, 300);
    };

    const registerResponse = () => {
      if (state !== 'STIM' || respondedThisTrial) return;
      respondedThisTrial = true;
      const rtMs = performance.now() - stimStart;
      endTrial(true, rtMs);
    };

    const startTrial = () => {
      const t = deck[idx];
      state = 'ITI';
      respondedThisTrial = false;
      render();
      safeTimeout(() => {
        state = 'STIM';
        stimStart = performance.now();
        render();
        activeTimer = safeTimeout(() => {
          activeTimer = null;
          endTrial(false, null);
        }, t.windowMs);
      }, t.itiMs);
    };

    addKeyHandler((e) => {
      if (e.code === 'Space' && !e.repeat) {
        if (state === 'STIM') {
          e.preventDefault();
          registerResponse();
        }
      }
    });

    render();
  }

  else if (expId === 'timecapsule') {
    const deck = createTimeCapsuleDeck();
    let phase = 'DELAY'; // 'DELAY' | 'AMBIGUITY'
    let dIdx = 0;
    let aIdx = 0;
    let totalEarned = 0;
    let waiting = false;
    let waitElapsed = 0;
    let waitInterval = null;
    let ambFeedback = null;
    const delayResults = [];
    const ambiguityResults = [];

    const clearWait = () => {
      if (waitInterval) {
        clearInterval(waitInterval);
        intervals.delete(waitInterval);
        waitInterval = null;
      }
    };

    const render = () => {
      if (phase === 'DELAY') {
        const d = deck.delays[dIdx];
        if (!waiting) {
          container.innerHTML = `
            <div class="exp-metrics-bar">
              <span>Wait Choice <strong>${dIdx + 1} / ${deck.delays.length}</strong></span>
              <span>Collected <strong class="val-teal">$${totalEarned}</strong></span>
            </div>
            <div class="scenario-card">
              <div class="muted-small">REAL-TIME DELAY — ${d.label.toUpperCase()}</div>
              <h3 class="scenario-title">Choose your payout timing</h3>
              <p class="scenario-note">The wait timer runs in real seconds. You may also change your mind mid-wait and take the instant payout.</p>
              <div class="choice-split">
                <button class="choice-tile" id="tc-now">
                  <span class="choice-tag">INSTANT</span>
                  <strong class="choice-big">$${d.now}</strong>
                  <span class="muted-small">0 seconds</span>
                </button>
                <button class="choice-tile highlight" id="tc-later">
                  <span class="choice-tag">WAIT ${d.waitSec}s</span>
                  <strong class="choice-big val-teal">$${d.later}</strong>
                  <span class="muted-small">+$${d.later - d.now} bonus for waiting</span>
                </button>
              </div>
            </div>`;

          container.querySelector('#tc-now')?.addEventListener('click', () => {
            sound.init();
            sound.playClick();
            mlHaptic('light');
            totalEarned += d.now;
            delayResults.push({ id: d.id, choseLater: false, bailedOut: false, waitSec: d.waitSec, payout: d.now });
            nextDelay();
          });

          container.querySelector('#tc-later')?.addEventListener('click', () => {
            sound.init();
            sound.playStageFund();
            mlHaptic('light');
            waiting = true;
            waitElapsed = 0;
            render();
            const startTs = performance.now();
            waitInterval = safeInterval(() => {
              waitElapsed = (performance.now() - startTs) / 1000;
              const bar = container.querySelector('#tc-wait-bar');
              const txt = container.querySelector('#tc-wait-txt');
              const pct = Math.min(100, (waitElapsed / d.waitSec) * 100);
              if (bar) bar.style.width = `${pct.toFixed(1)}%`;
              if (txt) txt.textContent = `${Math.max(0, d.waitSec - waitElapsed).toFixed(1)}s remaining`;
              if (waitElapsed >= d.waitSec) {
                clearWait();
                waiting = false;
                sound.playCashOut();
                mlHaptic('success');
                totalEarned += d.later;
                delayResults.push({ id: d.id, choseLater: true, bailedOut: false, waitSec: d.waitSec, payout: d.later });
                nextDelay();
              }
            }, 100);
          });
        } else {
          container.innerHTML = `
            <div class="exp-metrics-bar">
              <span>Waiting for <strong>$${d.later}</strong></span>
              <span>Collected <strong class="val-teal">$${totalEarned}</strong></span>
            </div>
            <div class="scenario-card" style="text-align:center">
              <div class="muted-small">HOLDING FOR BONUS</div>
              <h3 class="scenario-title" id="tc-wait-txt">${d.waitSec.toFixed(1)}s remaining</h3>
              <div class="tension-track" style="height:12px;margin:14px 0">
                <div class="tension-fill" id="tc-wait-bar" style="width:0%;background:#2dd4bf"></div>
              </div>
              <button class="btn-secondary" id="tc-bail">Cancel &amp; Take $${d.now} Now</button>
            </div>`;

          container.querySelector('#tc-bail')?.addEventListener('click', () => {
            sound.init();
            sound.playWarning();
            mlHaptic('error');
            clearWait();
            waiting = false;
            totalEarned += d.now;
            delayResults.push({ id: d.id, choseLater: true, bailedOut: true, waitSec: d.waitSec, payout: d.now });
            nextDelay();
          });
        }
      } else {
        const a = deck.ambiguities[aIdx];
        if (ambFeedback) {
          container.innerHTML = `
            <div class="exp-card-center">
              <div class="badge-tag ${ambFeedback.won ? 'tag-teal' : 'tag-coral'}">${ambFeedback.won ? `WIN +$${ambFeedback.payout}` : 'NO MATCH +$0'}</div>
              <h3 class="exp-stage-title">${ambFeedback.title}</h3>
              <p class="exp-body-copy">${ambFeedback.text}</p>
            </div>`;
          return;
        }
        container.innerHTML = `
          <div class="exp-metrics-bar">
            <span>Urn Draw <strong>${aIdx + 1} / ${deck.ambiguities.length}</strong></span>
            <span>Collected <strong class="val-teal">$${totalEarned}</strong></span>
          </div>
          <div class="scenario-card">
            <div class="muted-small">KNOWN ODDS VS. UNKNOWN ODDS</div>
            <h3 class="scenario-title">${a.label}</h3>
            <p class="scenario-note">Draw one marble from either urn. The left urn is strictly 50/50. The right urn holds an undisclosed mix of winning and blank marbles — but pays more if you hit.</p>
            <div class="choice-split">
              <button class="choice-tile" id="urn-known">
                <span class="choice-tag">KNOWN 50%</span>
                <strong class="choice-big">$${a.knownWin}</strong>
                <span class="muted-small">50 win / 50 blank</span>
              </button>
              <button class="choice-tile highlight" id="urn-mystery">
                <span class="choice-tag">UNKNOWN ?%</span>
                <strong class="choice-big val-amber">$${a.mysteryWin}</strong>
                <span class="muted-small">Hidden mix</span>
              </button>
            </div>
          </div>`;

        const draw = (choseMystery) => {
          sound.init();
          const prob = choseMystery ? a.mysteryProb : a.knownProb;
          const won = Math.random() < prob;
          const payout = won ? (choseMystery ? a.mysteryWin : a.knownWin) : 0;
          totalEarned += payout;
          if (won) {
            sound.playCashOut();
            mlHaptic('success');
          } else {
            sound.playWarning();
            mlHaptic('error');
          }
          ambiguityResults.push({ id: a.id, choseMystery, won, payout });
          ambFeedback = {
            won,
            payout,
            title: choseMystery ? 'Mystery Urn Drawn' : 'Known 50% Urn Drawn',
            text: won ? 'Lucky pull!' : 'Blank marble this time.',
          };
          render();
          safeTimeout(() => {
            ambFeedback = null;
            aIdx += 1;
            if (aIdx >= deck.ambiguities.length) {
              finish({ delays: delayResults, ambiguities: ambiguityResults });
            } else {
              render();
            }
          }, 560);
        };

        container.querySelector('#urn-known')?.addEventListener('click', () => draw(false));
        container.querySelector('#urn-mystery')?.addEventListener('click', () => draw(true));
      }
    };

    const nextDelay = () => {
      dIdx += 1;
      if (dIdx >= deck.delays.length) {
        phase = 'AMBIGUITY';
      }
      render();
    };

    render();
  }

  return function cleanup() {
    disposed = true;
    for (const id of timers) clearTimeout(id);
    for (const id of intervals) clearInterval(id);
    timers.clear();
    intervals.clear();
    for (const fn of keyHandlers) window.removeEventListener('keydown', fn);
  };
}
