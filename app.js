/* Day 1: Loot Box Simulator & Expected Value Dashboard - JavaScript Logic */

document.addEventListener("DOMContentLoaded", () => {
  
  // ==========================================================================
  // 1. DATA MODEL & APPLICATION STATE
  // ==========================================================================
  
  // Excel Model state (Default matching the Mentor Excel sheet)
  const excelModel = {
    costToPlay: 100.0, // Cell F8
    items: [
      { id: "legendary", name: "Legendary Skin", cellVal: "D11", cellProb: "E11", cellEV: "F11", value: 500.0, probability: 0.10, color: "var(--accent-gold)", rarity: "legendary", icon: "👑" },
      { id: "rare", name: "Rare Weapon", cellVal: "D12", cellProb: "E12", cellEV: "F12", value: 150.0, probability: 0.30, color: "var(--accent-purple)", rarity: "rare", icon: "⚔️" },
      { id: "common", name: "Common Emote", cellVal: "D13", cellProb: "E13", cellEV: "F13", value: 20.0, probability: 0.60, color: "var(--color-text-secondary)", rarity: "common", icon: "🎨" }
    ],
    // Computed values
    grossExpectedValue: 107.0, // Cell F15
    netExpectedValue: 7.0 // Cell F17
  };

  // Keep a backup of the model for canceling Goal Seek or resets
  let originalModelBackup = null;

  // Simulator Runs state
  const simStats = {
    openedCount: 0,
    moneySpent: 0,
    valueWon: 0,
    netReturns: 0,
    roiPct: 0,
    tallies: {
      legendary: 0,
      rare: 0,
      common: 0
    },
    // Historical arrays for charting
    history: {
      opened: [],      // indices [1, 2, 3, ...]
      legendaryRate: [], // actual cumulative % of legendary
      netReturns: []    // cumulative profit/loss
    }
  };

  // Sound Engine state
  let soundEnabled = true;
  let audioCtx = null;

  // Auto-Open Loop state
  let autoOpenIntervalId = null;
  let activeTab = "simulator-view";
  let activeChartTab = "chart-tab-convergence"; // 'chart-tab-convergence' or 'chart-tab-ledger'

  // Excel active cell selection
  let selectedExcelCell = null;

  // Goal Seek state variables
  let goalSeekRunning = false;
  let goalSeekSolverTimer = null;
  let goalSeekBackup = null; // backup before solving

  // ==========================================================================
  // 2. AUDIO SYNTHESIZER (WEB AUDIO API)
  // ==========================================================================
  function initAudio() {
    if (!audioCtx) {
      audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    }
    if (audioCtx.state === "suspended") {
      audioCtx.resume();
    }
  }

  function playSynthSound(type) {
    if (!soundEnabled) return;
    try {
      initAudio();
      
      const osc = audioCtx.createOscillator();
      const gainNode = audioCtx.createGain();
      osc.connect(gainNode);
      gainNode.connect(audioCtx.destination);
      
      const now = audioCtx.currentTime;

      if (type === "click") {
        osc.type = "sine";
        osc.frequency.setValueAtTime(400, now);
        osc.frequency.exponentialRampToValueAtTime(80, now + 0.1);
        gainNode.gain.setValueAtTime(0.15, now);
        gainNode.gain.exponentialRampToValueAtTime(0.01, now + 0.1);
        osc.start(now);
        osc.stop(now + 0.1);
      } 
      else if (type === "shake") {
        osc.type = "sawtooth";
        osc.frequency.setValueAtTime(60, now);
        osc.frequency.linearRampToValueAtTime(30, now + 0.25);
        
        // Low pass filter to make it rumble
        const filter = audioCtx.createBiquadFilter();
        filter.type = "lowpass";
        filter.frequency.setValueAtTime(120, now);
        
        osc.disconnect(gainNode);
        osc.connect(filter);
        filter.connect(gainNode);
        
        gainNode.gain.setValueAtTime(0.2, now);
        gainNode.gain.linearRampToValueAtTime(0.01, now + 0.25);
        osc.start(now);
        osc.stop(now + 0.25);
      } 
      else if (type === "tick") {
        // Goal seek solve tick
        osc.type = "sine";
        osc.frequency.setValueAtTime(800, now);
        gainNode.gain.setValueAtTime(0.05, now);
        gainNode.gain.exponentialRampToValueAtTime(0.001, now + 0.05);
        osc.start(now);
        osc.stop(now + 0.05);
      }
      else if (type === "flip_common") {
        osc.type = "triangle";
        osc.frequency.setValueAtTime(261.63, now); // C4
        osc.frequency.exponentialRampToValueAtTime(392.00, now + 0.15); // G4
        gainNode.gain.setValueAtTime(0.1, now);
        gainNode.gain.exponentialRampToValueAtTime(0.01, now + 0.2);
        osc.start(now);
        osc.stop(now + 0.25);
      } 
      else if (type === "flip_rare") {
        osc.type = "triangle";
        osc.frequency.setValueAtTime(329.63, now); // E4
        osc.frequency.setValueAtTime(440.00, now + 0.08); // A4
        osc.frequency.exponentialRampToValueAtTime(659.25, now + 0.22); // E5
        gainNode.gain.setValueAtTime(0.12, now);
        gainNode.gain.exponentialRampToValueAtTime(0.01, now + 0.3);
        osc.start(now);
        osc.stop(now + 0.35);
      } 
      else if (type === "flip_legendary") {
        // Glorious arpeggio chime!
        const frequencies = [523.25, 659.25, 783.99, 1046.50, 1318.51]; // C5, E5, G5, C6, E6
        frequencies.forEach((f, idx) => {
          const noteOsc = audioCtx.createOscillator();
          const noteGain = audioCtx.createGain();
          noteOsc.connect(noteGain);
          noteGain.connect(audioCtx.destination);
          
          noteOsc.type = "sine";
          noteOsc.frequency.setValueAtTime(f, now + (idx * 0.06));
          
          noteGain.gain.setValueAtTime(0.0, now);
          noteGain.gain.linearRampToValueAtTime(0.15, now + (idx * 0.06) + 0.02);
          noteGain.gain.exponentialRampToValueAtTime(0.001, now + (idx * 0.06) + 0.4);
          
          noteOsc.start(now + (idx * 0.06));
          noteOsc.stop(now + (idx * 0.06) + 0.55);
        });
      }
      else if (type === "goal_seek_done") {
        // Upward sound
        osc.type = "sine";
        osc.frequency.setValueAtTime(523.25, now);
        osc.frequency.exponentialRampToValueAtTime(1046.50, now + 0.25);
        gainNode.gain.setValueAtTime(0.15, now);
        gainNode.gain.exponentialRampToValueAtTime(0.01, now + 0.3);
        osc.start(now);
        osc.stop(now + 0.3);
      }
    } catch (e) {
      console.warn("Web Audio failed to execute sound:", e);
    }
  }

  // ==========================================================================
  // 3. TAB CONTROLS & EVENT BINDINGS
  // ==========================================================================
  const tabs = document.querySelectorAll(".tab-btn");
  const tabContents = document.querySelectorAll(".tab-content");

  tabs.forEach(tab => {
    tab.addEventListener("click", () => {
      tabs.forEach(t => t.classList.remove("active"));
      tabContents.forEach(tc => tc.classList.remove("active-content"));
      
      tab.classList.add("active");
      const contentId = tab.getAttribute("data-tab");
      document.getElementById(contentId).classList.add("active-content");
      
      activeTab = contentId;
      playSynthSound("click");

      // Pause auto open loop if switching tabs
      if (activeTab !== "simulator-view") {
        stopAutoOpen();
      }

      // Redraw canvas chart if tab is visible
      if (activeTab === "simulator-view") {
        drawCharts();
      }
    });
  });

  // Sound Toggle Button
  const soundToggleBtn = document.getElementById("sound-toggle-btn");
  const soundIcon = document.getElementById("sound-icon");
  const soundText = soundToggleBtn.querySelector(".text");
  
  soundToggleBtn.addEventListener("click", () => {
    soundEnabled = !soundEnabled;
    if (soundEnabled) {
      soundIcon.textContent = "🔊";
      soundText.textContent = "Sound On";
      soundToggleBtn.classList.remove("muted");
      playSynthSound("click");
    } else {
      soundIcon.textContent = "🔇";
      soundText.textContent = "Muted";
      soundToggleBtn.classList.add("muted");
    }
  });

  // ==========================================================================
  // 4. MATHEMATICAL COMPUTATIONS (EXCEL ENGINE)
  // ==========================================================================
  
  // Calculate and refresh the formulas in the Excel sheet
  function recalculateModel() {
    // Calculate probability of common emote as 1 - legendary - rare
    excelModel.items[2].probability = Math.max(0, 1.0 - excelModel.items[0].probability - excelModel.items[1].probability);
    
    let probSum = 0;
    
    excelModel.items.forEach(item => {
      // EV Contribution = Value * Probability
      const evContr = item.value * item.probability;
      item.evContribution = evContr;
      
      // Update cell in DOM (F11, F12, F13)
      const evCell = document.getElementById(`cell-${item.cellEV.toLowerCase()}`);
      if (evCell) {
        evCell.textContent = evContr.toFixed(2);
      }
      
      probSum += item.probability;
    });
    
    // F15 = F11 + F12 + F13 (Gross Expected Value)
    excelModel.grossExpectedValue = excelModel.items.reduce((sum, item) => sum + item.evContribution, 0);
    const grossEvCell = document.getElementById("cell-f15");
    if (grossEvCell) {
      grossEvCell.textContent = excelModel.grossExpectedValue.toFixed(2);
    }
    
    // F17 = F15 - F8 (Net Expected Value)
    excelModel.netExpectedValue = excelModel.grossExpectedValue - excelModel.costToPlay;
    const netEvCell = document.getElementById("cell-f17");
    if (netEvCell) {
      netEvCell.textContent = excelModel.netExpectedValue.toFixed(2);
      
      // Apply positive/negative coloring classes dynamically
      if (excelModel.netExpectedValue > 0) {
        netEvCell.className = "excel-cell formula-cell font-bold text-right color-green-bg";
      } else if (excelModel.netExpectedValue < 0) {
        netEvCell.className = "excel-cell formula-cell font-bold text-right";
        netEvCell.style.background = "rgba(255, 56, 56, 0.15)";
        netEvCell.style.color = "#ff8888";
      } else {
        netEvCell.className = "excel-cell formula-cell font-bold text-right";
        netEvCell.style.background = "rgba(241, 196, 15, 0.15)";
        netEvCell.style.color = "#f1c40f";
      }
    }

    // Update the visual simulator parameters labels
    const configCostLbl = document.getElementById("config-cost-lbl");
    if (configCostLbl) {
      configCostLbl.textContent = `$${excelModel.costToPlay.toFixed(2)}`;
    }
    
    // Update the button cost subtexts dynamically
    const btnOpen1Sub = document.getElementById("btn-open-1-sub");
    const btnOpen100Sub = document.getElementById("btn-open-100-sub");
    const btnOpen10000Sub = document.getElementById("btn-open-10000-sub");
    
    if (btnOpen1Sub) btnOpen1Sub.textContent = `Costs $${excelModel.costToPlay.toLocaleString(undefined, {minimumFractionDigits: 0, maximumFractionDigits: 0})}`;
    if (btnOpen100Sub) btnOpen100Sub.textContent = `Costs $${(excelModel.costToPlay * 100).toLocaleString(undefined, {minimumFractionDigits: 0, maximumFractionDigits: 0})}`;
    if (btnOpen10000Sub) btnOpen10000Sub.textContent = `Costs $${(excelModel.costToPlay * 10000).toLocaleString(undefined, {minimumFractionDigits: 0, maximumFractionDigits: 0})}`;
    
    // Theoretical drop rate displays in the stats table
    const tableTheoLegendary = document.getElementById("table-theo-prob-legendary");
    const tableTheoRare = document.getElementById("table-theo-prob-rare");
    const tableTheoCommon = document.getElementById("table-theo-prob-common");
    
    if (tableTheoLegendary) tableTheoLegendary.textContent = `${(excelModel.items[0].probability * 100).toFixed(1)}%`;
    if (tableTheoRare) tableTheoRare.textContent = `${(excelModel.items[1].probability * 100).toFixed(1)}%`;
    if (tableTheoCommon) tableTheoCommon.textContent = `${(excelModel.items[2].probability * 100).toFixed(1)}%`;

    // Probability warnings validation
    const validationWarning = document.getElementById("prob-validation-warning");
    const probSumDisplay = document.getElementById("prob-sum-display");
    const statusBar = document.getElementById("excel-status-bar");
    
    const sumPct = Math.round(probSum * 100);
    if (statusBar) {
      statusBar.textContent = `Ready. Probability Total: ${sumPct}%`;
    }

    if (Math.abs(probSum - 1.0) > 0.0001) {
      if (validationWarning && probSumDisplay) {
        validationWarning.classList.remove("hidden");
        probSumDisplay.textContent = `${sumPct}%`;
      }
    } else {
      if (validationWarning) {
        validationWarning.classList.add("hidden");
      }
    }

    // Refresh formula bar display if there is a selected cell
    if (selectedExcelCell) {
      updateFormulaBar(selectedExcelCell);
    }
  }

  // Sync cell data edit from user keyboard input
  function updateCellData(cellId, rawText) {
    let parsedVal = parseFloat(rawText.replace(/[^0-9.-]/g, ""));
    if (isNaN(parsedVal)) parsedVal = 0;
    
    if (cellId === "cell-f8") {
      excelModel.costToPlay = Math.max(0, parsedVal);
    } 
    else if (cellId === "cell-d11") {
      excelModel.items[0].value = parsedVal;
    } 
    else if (cellId === "cell-d12") {
      excelModel.items[1].value = parsedVal;
    } 
    else if (cellId === "cell-d13") {
      excelModel.items[2].value = parsedVal;
    } 
    else if (cellId === "cell-e11" || cellId === "cell-e12") {
      // Probability editing. Check if user typed "%"
      let isPct = rawText.includes("%") || (rawText.includes("0.") === false && parsedVal > 1);
      let finalProb = isPct ? parsedVal / 100 : parsedVal;
      finalProb = Math.max(0, Math.min(1, finalProb)); // Clamp between 0% and 100%
      
      // Validate that Legendary + Rare doesn't exceed 1.0 (100%)
      let proposedLegendary = (cellId === "cell-e11") ? finalProb : excelModel.items[0].probability;
      let proposedRare = (cellId === "cell-e12") ? finalProb : excelModel.items[1].probability;
      
      if (proposedLegendary + proposedRare > 1.0) {
        alert("Probability Error: The sum of Legendary Skin and Rare Weapon probabilities cannot exceed 100%!");
        syncModelToDOM();
        return;
      }
      
      if (cellId === "cell-e11") excelModel.items[0].probability = finalProb;
      if (cellId === "cell-e12") excelModel.items[1].probability = finalProb;
    }
    
    // Refresh GUI cell displays
    syncModelToDOM();
    recalculateModel();
  }

  // Update DOM cell values based on model variables, except for the cell currently being edited
  function syncModelToDOMExcept(activeCellId) {
    if (activeCellId !== "cell-f8") {
      const cell = document.getElementById("cell-f8");
      if (cell && document.activeElement !== cell) {
        cell.textContent = excelModel.costToPlay.toFixed(0);
      }
    }
    if (activeCellId !== "cell-d11") {
      const cell = document.getElementById("cell-d11");
      if (cell && document.activeElement !== cell) {
        cell.textContent = excelModel.items[0].value.toFixed(0);
      }
    }
    if (activeCellId !== "cell-e11") {
      const cell = document.getElementById("cell-e11");
      if (cell && document.activeElement !== cell) {
        cell.textContent = `${(excelModel.items[0].probability * 100).toFixed(1)}%`;
      }
    }
    if (activeCellId !== "cell-d12") {
      const cell = document.getElementById("cell-d12");
      if (cell && document.activeElement !== cell) {
        cell.textContent = excelModel.items[1].value.toFixed(0);
      }
    }
    if (activeCellId !== "cell-e12") {
      const cell = document.getElementById("cell-e12");
      if (cell && document.activeElement !== cell) {
        cell.textContent = `${(excelModel.items[1].probability * 100).toFixed(1)}%`;
      }
    }
    if (activeCellId !== "cell-d13") {
      const cell = document.getElementById("cell-d13");
      if (cell && document.activeElement !== cell) {
        cell.textContent = excelModel.items[2].value.toFixed(0);
      }
    }
    
    // Cell E13 is a formula cell (never edited directly), so always update it
    const cellE13 = document.getElementById("cell-e13");
    if (cellE13) {
      cellE13.textContent = `${(excelModel.items[2].probability * 100).toFixed(1)}%`;
    }
  }

  // Update DOM cell values based on model variables
  function syncModelToDOM() {
    syncModelToDOMExcept(null);
  }

  // Live sync cell data edit from user keyboard input (without resetting active input cursor)
  function updateCellDataLive(cellId, rawText) {
    let parsedVal = parseFloat(rawText.replace(/[^0-9.-]/g, ""));
    if (isNaN(parsedVal)) parsedVal = 0;
    
    if (cellId === "cell-f8") {
      excelModel.costToPlay = Math.max(0, parsedVal);
    } 
    else if (cellId === "cell-d11") {
      excelModel.items[0].value = parsedVal;
    } 
    else if (cellId === "cell-d12") {
      excelModel.items[1].value = parsedVal;
    } 
    else if (cellId === "cell-d13") {
      excelModel.items[2].value = parsedVal;
    } 
    else if (cellId === "cell-e11" || cellId === "cell-e12") {
      // Probability editing. Check if user typed "%"
      let isPct = rawText.includes("%") || (rawText.includes("0.") === false && parsedVal > 1);
      let finalProb = isPct ? parsedVal / 100 : parsedVal;
      finalProb = Math.max(0, Math.min(1, finalProb)); // Clamp between 0% and 100%
      
      // Let's only update if the sum is <= 1.0 to avoid negative E13 in intermediate live states
      let proposedLegendary = (cellId === "cell-e11") ? finalProb : excelModel.items[0].probability;
      let proposedRare = (cellId === "cell-e12") ? finalProb : excelModel.items[1].probability;
      
      if (proposedLegendary + proposedRare <= 1.0) {
        if (cellId === "cell-e11") excelModel.items[0].probability = finalProb;
        if (cellId === "cell-e12") excelModel.items[1].probability = finalProb;
      }
    }
    
    recalculateModel();
  }

  // ==========================================================================
  // 5. EXCEL INTERACTIVE CELLS SETUP
  // ==========================================================================
  const editableCells = document.querySelectorAll(".editable-cell");
  const formulaCells = document.querySelectorAll(".formula-cell");
  const cellAddressBox = document.getElementById("fx-cell-address");
  const formulaInput = document.getElementById("fx-formula-input");

  function selectCell(element) {
    // Clear previous selections
    document.querySelectorAll(".excel-table td").forEach(c => c.classList.remove("selected-cell"));
    
    selectedExcelCell = element;
    element.classList.add("selected-cell");
    
    updateFormulaBar(element);
    playSynthSound("click");
  }

  function updateFormulaBar(element) {
    const cellName = element.getAttribute("data-cell");
    cellAddressBox.textContent = cellName;
    
    const isFormula = element.classList.contains("formula-cell");
    if (isFormula) {
      formulaInput.value = element.getAttribute("data-formula") || "";
    } else {
      formulaInput.value = element.textContent.trim();
    }
  }

  // Setup click listeners for all excel grid cells (even non-editable ones)
  document.querySelectorAll(".excel-table td[data-cell]").forEach(cell => {
    cell.addEventListener("click", () => selectCell(cell));
  });

  // Make editable cells receive double clicks and inputs
  editableCells.forEach(cell => {
    cell.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        cell.blur(); // Trigger blur to save
      }
      if (e.key === "Escape") {
        // Restore from model and blur
        syncModelToDOM();
        cell.blur();
      }
    });

    cell.addEventListener("input", () => {
      updateCellDataLive(cell.id, cell.textContent.trim());
    });

    cell.addEventListener("blur", () => {
      updateCellData(cell.id, cell.textContent.trim());
    });

    // Make cell editable by clicking/focusing
    cell.addEventListener("focus", () => {
      selectCell(cell);
      // Temporary toggle contentEditable to true
      cell.contentEditable = "true";
    });
    
    cell.addEventListener("blur", () => {
      cell.contentEditable = "false";
    });
  });

  // Button: Reset Excel defaults
  document.getElementById("btn-reset-excel-model").addEventListener("click", () => {
    excelModel.costToPlay = 100.0;
    excelModel.items[0].value = 500.0;
    excelModel.items[0].probability = 0.10;
    excelModel.items[1].value = 150.0;
    excelModel.items[1].probability = 0.30;
    excelModel.items[2].value = 20.0;
    excelModel.items[2].probability = 0.60;
    
    syncModelToDOM();
    recalculateModel();
    playSynthSound("goal_seek_done");
  });

  // Quick edit button from Simulator view
  document.getElementById("btn-goto-excel-settings").addEventListener("click", () => {
    document.getElementById("tab-btn-excel").click();
    setTimeout(() => {
      document.getElementById("cell-f8").focus();
    }, 150);
  });

  // ==========================================================================
  // 6. GACHA SIMULATOR GAME LOGIC
  // ==========================================================================
  const chestClosed = document.getElementById("chest-closed");
  const chestOpen = document.getElementById("chest-open");
  const rewardCard = document.getElementById("reward-card");
  const chestContainer = document.getElementById("chest-container");
  
  const rewardRarity = document.getElementById("reward-rarity");
  const rewardIcon = document.getElementById("reward-icon");
  const rewardName = document.getElementById("reward-name");
  const rewardValue = document.getElementById("reward-value");

  // Selection logic: selects an item based on cumulative probabilities
  function rollChest() {
    // 1. Calculate sum of probabilities in case model is currently not 100%
    const probSum = excelModel.items.reduce((sum, item) => sum + item.probability, 0);
    
    // Normalize selection random roll if sum is not 1.0
    const roll = Math.random() * probSum;
    
    let cumulativeProb = 0;
    for (let i = 0; i < excelModel.items.length; i++) {
      cumulativeProb += excelModel.items[i].probability;
      if (roll <= cumulativeProb) {
        return excelModel.items[i];
      }
    }
    return excelModel.items[excelModel.items.length - 1]; // fallback to common
  }

  // Animation for opening 1 box
  function triggerSingleOpen() {
    if (autoOpenIntervalId) stopAutoOpen();

    playSynthSound("click");
    
    // Reset visual classes
    chestClosed.classList.remove("hidden");
    chestOpen.classList.add("hidden");
    rewardCard.classList.add("hidden");
    
    // Trigger chest shake
    chestContainer.classList.add("shake-animation");
    playSynthSound("shake");
    
    setTimeout(() => {
      chestContainer.classList.remove("shake-animation");
      chestContainer.classList.add("open-animation");
      
      // Perform math roll
      const drop = rollChest();
      tallySimulationResult(drop);
      
      // Trigger particles
      createParticles(drop.color);

      // Toggle chest visuals
      chestClosed.classList.add("hidden");
      chestOpen.classList.remove("hidden");
      
      // Show reward card
      rewardRarity.textContent = drop.rarity.toUpperCase();
      rewardIcon.textContent = drop.icon;
      rewardName.textContent = drop.name;
      rewardValue.textContent = `Value: $${drop.value.toFixed(0)}`;
      
      rewardCard.className = `reward-card ${drop.rarity}-theme`;
      rewardCard.classList.remove("hidden");
      
      // Play reward chime
      if (drop.rarity === "legendary") {
        playSynthSound("flip_legendary");
      } else if (drop.rarity === "rare") {
        playSynthSound("flip_rare");
      } else {
        playSynthSound("flip_common");
      }
      
      // Log console message
      writeConsoleLog(`Pulled a ${drop.icon} ${drop.name} (Value: $${drop.value})!`);
      
      // Refresh DOM counters and render charts
      updateStatsDOM();
      drawCharts();
      
      setTimeout(() => {
        chestContainer.classList.remove("open-animation");
      }, 600);
      
    }, 450);
  }

  // Batch opening (instant math runs, no animations to avoid lag)
  function triggerMultipleOpens(count) {
    if (autoOpenIntervalId) stopAutoOpen();
    
    playSynthSound("click");
    
    // Instantly generate rolls in loop
    for (let i = 0; i < count; i++) {
      const drop = rollChest();
      tallySimulationResult(drop);
    }
    
    writeConsoleLog(`Instantly opened ${count} chest boxes! Total opens: ${simStats.openedCount}.`);
    playSynthSound("goal_seek_done");
    
    updateStatsDOM();
    drawCharts();
    
    // Visual shortcut: show last reward drawn
    const lastRoll = rollChest(); // placeholder
    chestClosed.classList.add("hidden");
    chestOpen.classList.remove("hidden");
    rewardRarity.textContent = "BATCH RUN";
    rewardIcon.textContent = "📦";
    rewardName.textContent = `${count} Chests Opened`;
    rewardValue.textContent = `See stats panel`;
    rewardCard.className = `reward-card common-theme`;
    rewardCard.classList.remove("hidden");
  }

  // Continuous Auto-Open Function
  const autoBtn = document.getElementById("btn-sim-auto");
  const autoBtnSub = document.getElementById("auto-btn-sub");
  
  function toggleAutoOpen() {
    if (autoOpenIntervalId) {
      stopAutoOpen();
    } else {
      playSynthSound("click");
      autoBtn.classList.add("active-running");
      autoBtn.innerHTML = `🛑 Stop Auto <span class="btn-subtext" id="auto-btn-sub">Running...</span>`;
      writeConsoleLog("Starting high-speed Auto-Open loop...");
      
      autoOpenIntervalId = setInterval(() => {
        // Roll 10 boxes per tick to speed up but keep UI updated
        for (let idx = 0; idx < 5; idx++) {
          const drop = rollChest();
          tallySimulationResult(drop);
        }
        playSynthSound("tick");
        updateStatsDOM();
        drawCharts();
      }, 100);
    }
  }

  function stopAutoOpen() {
    if (autoOpenIntervalId) {
      clearInterval(autoOpenIntervalId);
      autoOpenIntervalId = null;
      autoBtn.classList.remove("active-running");
      autoBtn.innerHTML = `♾️ Auto-Open <span class="btn-subtext" id="auto-btn-sub">Open continuously</span>`;
      writeConsoleLog("Auto-Open loop stopped.");
      playSynthSound("goal_seek_done");
    }
  }

  // Tally and compute cumulative financials
  function tallySimulationResult(drop) {
    simStats.openedCount++;
    simStats.moneySpent += excelModel.costToPlay;
    simStats.valueWon += drop.value;
    
    simStats.netReturns = simStats.valueWon - simStats.moneySpent;
    simStats.roiPct = simStats.moneySpent > 0 ? (simStats.valueWon / simStats.moneySpent) * 100 : 0;
    
    simStats.tallies[drop.rarity]++;
    
    // Save history slice for charts (throttle saving for very large numbers to avoid crash)
    let shouldSaveHistory = false;
    const n = simStats.openedCount;
    if (n <= 100) {
      shouldSaveHistory = true;
    } else if (n <= 1000 && n % 10 === 0) {
      shouldSaveHistory = true;
    } else if (n <= 10000 && n % 100 === 0) {
      shouldSaveHistory = true;
    } else if (n % 1000 === 0) {
      shouldSaveHistory = true;
    }
    
    if (shouldSaveHistory) {
      simStats.history.opened.push(n);
      simStats.history.legendaryRate.push((simStats.tallies.legendary / n) * 100);
      simStats.history.netReturns.push(simStats.netReturns);
    }
  }

  // Reset simulator statistics
  function resetSimulatorStats() {
    simStats.openedCount = 0;
    simStats.moneySpent = 0;
    simStats.valueWon = 0;
    simStats.netReturns = 0;
    simStats.roiPct = 0;
    simStats.tallies.legendary = 0;
    simStats.tallies.rare = 0;
    simStats.tallies.common = 0;
    
    simStats.history.opened = [];
    simStats.history.legendaryRate = [];
    simStats.history.netReturns = [];
    
    // Reset chest visual
    chestClosed.classList.remove("hidden");
    chestOpen.classList.add("hidden");
    rewardCard.classList.add("hidden");
    
    writeConsoleLog("Simulator statistics reset to zero.");
    playSynthSound("goal_seek_done");
    
    updateStatsDOM();
    drawCharts();
  }

  // Update simulator statistics labels in DOM
  function updateStatsDOM() {
    document.getElementById("stat-opened-count").textContent = simStats.openedCount;
    document.getElementById("stat-money-spent").textContent = `$${simStats.moneySpent.toLocaleString()}`;
    document.getElementById("stat-value-won").textContent = `$${simStats.valueWon.toLocaleString()}`;
    
    const netRet = document.getElementById("stat-net-returns");
    netRet.textContent = `${simStats.netReturns >= 0 ? "+" : ""}$${simStats.netReturns.toLocaleString()}`;
    
    const tile = document.getElementById("net-returns-tile");
    if (simStats.netReturns > 0) {
      netRet.className = "tile-val color-green";
      tile.style.borderLeft = "4px solid var(--color-green)";
    } else if (simStats.netReturns < 0) {
      netRet.className = "tile-val color-red";
      tile.style.borderLeft = "4px solid var(--color-red)";
    } else {
      netRet.className = "tile-val";
      tile.style.borderLeft = "1px solid var(--border-color)";
    }

    // ROI Display
    const roiLbl = document.getElementById("stat-roi-pct");
    const roiBar = document.getElementById("stat-roi-bar");
    roiLbl.textContent = `${simStats.roiPct.toFixed(1)}%`;
    
    // Bar width and color
    roiBar.style.width = `${Math.min(100, Math.max(0, simStats.roiPct))}%`;
    if (simStats.roiPct >= 100) {
      roiBar.style.backgroundColor = "var(--color-green)";
      roiLbl.style.color = "var(--color-green)";
    } else if (simStats.roiPct >= 80) {
      roiBar.style.backgroundColor = "var(--accent-gold)";
      roiLbl.style.color = "var(--accent-gold)";
    } else {
      roiBar.style.backgroundColor = "var(--color-red)";
      roiLbl.style.color = "var(--color-red)";
    }

    // Update actual numbers in the comparison table
    const actLegCount = document.getElementById("table-act-count-legendary");
    const actLegRate = document.getElementById("table-act-rate-legendary");
    const actRareCount = document.getElementById("table-act-count-rare");
    const actRareRate = document.getElementById("table-act-rate-rare");
    const actCommonCount = document.getElementById("table-act-count-common");
    const actCommonRate = document.getElementById("table-act-rate-common");
    
    const n = simStats.openedCount;
    actLegCount.textContent = simStats.tallies.legendary;
    actLegRate.textContent = n > 0 ? `${((simStats.tallies.legendary / n) * 100).toFixed(1)}%` : "0.0%";
    
    actRareCount.textContent = simStats.tallies.rare;
    actRareRate.textContent = n > 0 ? `${((simStats.tallies.rare / n) * 100).toFixed(1)}%` : "0.0%";
    
    actCommonCount.textContent = simStats.tallies.common;
    actCommonRate.textContent = n > 0 ? `${((simStats.tallies.common / n) * 100).toFixed(1)}%` : "0.0%";
  }

  // Console feedback printer
  const consoleLogBox = document.getElementById("log-console");
  function writeConsoleLog(msg) {
    const p = document.createElement("p");
    p.textContent = `> ${msg}`;
    consoleLogBox.appendChild(p);
    
    // Scroll to bottom
    consoleLogBox.scrollTop = consoleLogBox.scrollHeight;
    
    // Limit console capacity to 15 entries
    while (consoleLogBox.childNodes.length > 15) {
      consoleLogBox.removeChild(consoleLogBox.firstChild);
    }
  }

  // Particles generator
  function createParticles(color) {
    const emitter = document.getElementById("particle-emitter");
    emitter.innerHTML = "";
    
    const count = 30;
    for (let i = 0; i < count; i++) {
      const p = document.createElement("div");
      p.className = "particle";
      p.style.backgroundColor = color;
      p.style.boxShadow = `0 0 8px ${color}`;
      
      // Random directions
      const angle = Math.random() * Math.PI * 2;
      const distance = Math.random() * 80 + 30;
      const duration = Math.random() * 0.4 + 0.3;
      
      const x = Math.cos(angle) * distance;
      const y = Math.sin(angle) * distance;
      
      p.animate([
        { transform: "translate(-50%, -50%) scale(1)", opacity: 1 },
        { transform: `translate(calc(-50% + ${x}px), calc(-50% + ${y}px)) scale(0)`, opacity: 0 }
      ], {
        duration: duration * 1000,
        easing: "cubic-bezier(0.25, 0.46, 0.45, 0.94)",
        fill: "forwards"
      });
      
      emitter.appendChild(p);
    }
  }

  // Hook simulator listeners
  document.getElementById("btn-sim-open-1").addEventListener("click", triggerSingleOpen);
  document.getElementById("btn-sim-open-100").addEventListener("click", () => triggerMultipleOpens(100));
  document.getElementById("btn-sim-open-10000").addEventListener("click", () => triggerMultipleOpens(10000));
  document.getElementById("btn-sim-auto").addEventListener("click", toggleAutoOpen);
  document.getElementById("btn-reset-stats").addEventListener("click", resetSimulatorStats);
  
  // ==========================================================================
  // 7. CANVAS CHART RENDERING ENGINE (CUSTOM CANVAS PAINTER)
  // ==========================================================================
  const canvas = document.getElementById("analytics-canvas");
  const chartTabConvergence = document.getElementById("chart-tab-convergence");
  const chartTabLedger = document.getElementById("chart-tab-ledger");
  const chartCaption = document.getElementById("chart-caption-text");

  chartTabConvergence.addEventListener("click", () => {
    chartTabConvergence.classList.add("active");
    chartTabLedger.classList.remove("active");
    activeChartTab = "chart-tab-convergence";
    chartCaption.textContent = `Showing empirical drop rate of Legendary skins (${(excelModel.items[0].probability * 100).toFixed(1)}% target). Note how it fluctuates wildly at first and stabilizes over time.`;
    playSynthSound("click");
    drawCharts();
  });

  chartTabLedger.addEventListener("click", () => {
    chartTabLedger.classList.add("active");
    chartTabConvergence.classList.remove("active");
    activeChartTab = "chart-tab-ledger";
    chartCaption.textContent = `Showing cumulative financial path ($ returns). With Net EV of $${excelModel.netExpectedValue.toFixed(0)}, this graph maps your bankroll. If Net EV is negative, this will consistently slope down.`;
    playSynthSound("click");
    drawCharts();
  });

  // Self-contained chart drawing function
  function drawCharts() {
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    const width = canvas.width;
    const height = canvas.height;
    
    // Clear canvas
    ctx.clearRect(0, 0, width, height);

    // Grid details
    const paddingLeft = 45;
    const paddingRight = 15;
    const paddingTop = 15;
    const paddingBottom = 20;
    
    const chartWidth = width - paddingLeft - paddingRight;
    const chartHeight = height - paddingTop - paddingBottom;
    
    // Draw background grid lines
    ctx.strokeStyle = "rgba(255, 255, 255, 0.05)";
    ctx.lineWidth = 1;
    
    // 4 horizontal grid lines
    for (let i = 0; i <= 4; i++) {
      const y = paddingTop + (chartHeight * (i / 4));
      ctx.beginPath();
      ctx.moveTo(paddingLeft, y);
      ctx.lineTo(width - paddingRight, y);
      ctx.stroke();
    }
    
    // Label texts font
    ctx.font = "9px 'Plus Jakarta Sans', sans-serif";
    ctx.fillStyle = "var(--color-text-secondary)";

    const dataLength = simStats.history.opened.length;

    // Check if there is data to display
    if (dataLength === 0) {
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("Waiting for simulation data to start plotting...", paddingLeft + chartWidth / 2, paddingTop + chartHeight / 2);
      return;
    }

    if (activeChartTab === "chart-tab-convergence") {
      // -------------------------------------------------------------
      // PLOT 1: RATE CONVERGENCE (LAW OF LARGE NUMBERS)
      // -------------------------------------------------------------
      const targetRate = excelModel.items[0].probability * 100;
      
      // Determine Y scale. Normal range 0 to 50% or maximum of historical rates
      let maxRate = 40;
      simStats.history.legendaryRate.forEach(r => {
        if (r > maxRate) maxRate = Math.min(100, r + 5);
      });

      // Draw theoretical target horizontal line (dotted gold)
      const targetY = paddingTop + chartHeight * (1 - targetRate / maxRate);
      ctx.strokeStyle = "rgba(241, 196, 15, 0.5)";
      ctx.lineWidth = 1.5;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(paddingLeft, targetY);
      ctx.lineTo(width - paddingRight, targetY);
      ctx.stroke();
      ctx.setLineDash([]); // clear dash
      
      // Draw target rate label next to it
      ctx.fillStyle = "var(--accent-gold)";
      ctx.textAlign = "right";
      ctx.fillText(`${targetRate.toFixed(1)}% target`, width - paddingRight, targetY - 4);
      
      // Draw Y-axis labels
      ctx.fillStyle = "var(--color-text-secondary)";
      ctx.textAlign = "right";
      ctx.textBaseline = "middle";
      ctx.fillText(`${maxRate.toFixed(0)}%`, paddingLeft - 8, paddingTop);
      ctx.fillText(`${(maxRate / 2).toFixed(0)}%`, paddingLeft - 8, paddingTop + chartHeight / 2);
      ctx.fillText(`0%`, paddingLeft - 8, paddingTop + chartHeight);

      // Plot historical line
      ctx.strokeStyle = "var(--accent-cyan)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      
      for (let i = 0; i < dataLength; i++) {
        const rate = simStats.history.legendaryRate[i];
        const x = paddingLeft + (chartWidth * (i / (dataLength - 1)));
        const y = paddingTop + chartHeight * (1 - rate / maxRate);
        if (i === 0) {
          ctx.moveTo(x, y);
        } else {
          ctx.lineTo(x, y);
        }
      }
      ctx.stroke();

      // Area fill underneath the curve
      const gradient = ctx.createLinearGradient(0, paddingTop, 0, paddingTop + chartHeight);
      gradient.addColorStop(0, "rgba(0, 242, 254, 0.15)");
      gradient.addColorStop(1, "rgba(0, 242, 254, 0.0)");
      
      ctx.fillStyle = gradient;
      ctx.beginPath();
      ctx.moveTo(paddingLeft, paddingTop + chartHeight);
      
      for (let i = 0; i < dataLength; i++) {
        const rate = simStats.history.legendaryRate[i];
        const x = paddingLeft + (chartWidth * (i / (dataLength - 1)));
        const y = paddingTop + chartHeight * (1 - rate / maxRate);
        ctx.lineTo(x, y);
      }
      ctx.lineTo(paddingLeft + chartWidth, paddingTop + chartHeight);
      ctx.closePath();
      ctx.fill();

    } else {
      // -------------------------------------------------------------
      // PLOT 2: FINANCIAL RETURNS LEDGER
      // -------------------------------------------------------------
      let minRet = 0;
      let maxRet = 1000;
      
      simStats.history.netReturns.forEach(val => {
        if (val < minRet) minRet = val;
        if (val > maxRet) maxRet = val;
      });
      
      // Make it symmetric or add padding
      const absMax = Math.max(Math.abs(minRet), Math.abs(maxRet), 200);
      const yMax = absMax;
      const yMin = -absMax;

      // Draw zero baseline
      const zeroY = paddingTop + chartHeight * (yMax / (yMax - yMin));
      ctx.strokeStyle = "rgba(255, 255, 255, 0.15)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(paddingLeft, zeroY);
      ctx.lineTo(width - paddingRight, zeroY);
      ctx.stroke();
      
      // Draw Y labels
      ctx.fillStyle = "var(--color-text-secondary)";
      ctx.textAlign = "right";
      ctx.textBaseline = "middle";
      ctx.fillText(`+$${yMax.toLocaleString()}`, paddingLeft - 8, paddingTop);
      ctx.fillText(`$0`, paddingLeft - 8, zeroY);
      ctx.fillText(`-$${Math.abs(yMin).toLocaleString()}`, paddingLeft - 8, paddingTop + chartHeight);

      // Plot line
      ctx.strokeStyle = simStats.netReturns >= 0 ? "var(--color-green)" : "var(--color-red)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      
      for (let i = 0; i < dataLength; i++) {
        const val = simStats.history.netReturns[i];
        const x = paddingLeft + (chartWidth * (i / (dataLength - 1)));
        const y = paddingTop + chartHeight * (1 - (val - yMin) / (yMax - yMin));
        if (i === 0) {
          ctx.moveTo(x, y);
        } else {
          ctx.lineTo(x, y);
        }
      }
      ctx.stroke();

      // Area fill underneath
      const gradient = ctx.createLinearGradient(0, paddingTop, 0, paddingTop + chartHeight);
      if (simStats.netReturns >= 0) {
        gradient.addColorStop(0, "rgba(0, 230, 118, 0.12)");
        gradient.addColorStop(1, "rgba(0, 230, 118, 0.0)");
      } else {
        gradient.addColorStop(0, "rgba(255, 56, 56, 0.0)");
        gradient.addColorStop(1, "rgba(255, 56, 56, 0.12)");
      }
      
      ctx.fillStyle = gradient;
      ctx.beginPath();
      ctx.moveTo(paddingLeft, zeroY);
      for (let i = 0; i < dataLength; i++) {
        const val = simStats.history.netReturns[i];
        const x = paddingLeft + (chartWidth * (i / (dataLength - 1)));
        const y = paddingTop + chartHeight * (1 - (val - yMin) / (yMax - yMin));
        ctx.lineTo(x, y);
      }
      ctx.lineTo(paddingLeft + chartWidth, zeroY);
      ctx.closePath();
      ctx.fill();
    }

    // Draw X-axis label (Chests opened)
    ctx.fillStyle = "var(--color-text-secondary)";
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    ctx.fillText(`${simStats.openedCount.toLocaleString()} chests opened`, paddingLeft + chartWidth / 2, height - 12);
  }

  // Redraw charts on resize
  window.addEventListener("resize", drawCharts);

  // ==========================================================================
  // 8. GOAL SEEK ITERATIVE SOLVER (EXCEL REPLICA)
  // ==========================================================================
  const gsModal = document.getElementById("goal-seek-modal");
  const gsFormView = document.getElementById("gs-form-view");
  const gsSolvingView = document.getElementById("gs-solving-view");
  const gsSuccessView = document.getElementById("gs-success-view");

  const gsToValueInput = document.getElementById("gs-to-value");
  const gsChangeCellSelect = document.getElementById("gs-change-cell");

  const gsStatusTarget = document.getElementById("gs-status-target");
  const gsStatusToVal = document.getElementById("gs-status-to-val");
  const gsStatusCurrentVal = document.getElementById("gs-status-current-val");
  const gsStatusIter = document.getElementById("gs-status-iter");
  const gsProgressFill = document.getElementById("gs-progress-fill");

  const gsSuccessTarget = document.getElementById("gs-success-target");
  const gsSuccessTargetVal = document.getElementById("gs-success-target-val");
  const gsSuccessCurrentVal = document.getElementById("gs-success-current-val");

  // Reset Goal Seek Dialog and Open Modal
  document.getElementById("btn-trigger-goal-seek").addEventListener("click", () => {
    if (goalSeekRunning) return;
    
    initAudio();
    playSynthSound("click");
    
    // Create backup of model in case they click cancel later
    originalModelBackup = JSON.parse(JSON.stringify(excelModel));
    
    // Reset view visibility
    gsModal.classList.remove("hidden");
    gsFormView.classList.remove("hidden");
    gsSolvingView.classList.add("hidden");
    gsSuccessView.classList.add("hidden");
  });

  // Cancel Goal Seek form
  document.getElementById("btn-close-gs-modal").addEventListener("click", closeGoalSeekModal);
  document.getElementById("btn-gs-cancel").addEventListener("click", closeGoalSeekModal);
  document.getElementById("btn-gs-cancel-solver").addEventListener("click", cancelSolver);
  
  // Revert changes on reject
  document.getElementById("btn-gs-success-reject").addEventListener("click", () => {
    if (originalModelBackup) {
      Object.assign(excelModel, JSON.parse(JSON.stringify(originalModelBackup)));
      syncModelToDOM();
      recalculateModel();
    }
    closeGoalSeekModal();
  });

  // Accept changes on accept
  document.getElementById("btn-gs-success-accept").addEventListener("click", closeGoalSeekModal);

  function closeGoalSeekModal() {
    gsModal.classList.add("hidden");
    originalModelBackup = null;
    playSynthSound("click");
  }

  function cancelSolver() {
    if (goalSeekSolverTimer) {
      clearInterval(goalSeekSolverTimer);
    }
    goalSeekRunning = false;
    
    // Revert to backup before solver started
    if (originalModelBackup) {
      Object.assign(excelModel, JSON.parse(JSON.stringify(originalModelBackup)));
      syncModelToDOM();
      recalculateModel();
    }
    
    gsSolvingView.classList.add("hidden");
    gsFormView.classList.remove("hidden");
    playSynthSound("click");
  }

  // Trigger Excel-style Solver algorithm on OK press
  document.getElementById("btn-gs-ok").addEventListener("click", () => {
    const targetVal = parseFloat(gsToValueInput.value);
    const changeCellId = gsChangeCellSelect.value;
    
    if (isNaN(targetVal)) return;
    
    initAudio();
    playSynthSound("click");
    
    // Shift views
    gsFormView.classList.add("hidden");
    gsSolvingView.classList.remove("hidden");
    
    gsStatusTarget.textContent = "F17";
    gsStatusToVal.textContent = targetVal.toFixed(2);
    gsStatusCurrentVal.textContent = excelModel.netExpectedValue.toFixed(2);
    gsStatusIter.textContent = "0";
    
    goalSeekRunning = true;
    runSolverIterative(targetVal, changeCellId);
  });

  // Iterative solver displaying the search process in real-time
  function runSolverIterative(targetVal, changeCellId) {
    let iterations = 0;
    const maxIterations = 50;
    const tolerance = 0.0001;
    
    // Let's implement the Secant Method for roots:
    // x_n = x_(n-1) - f(x_(n-1)) * (x_(n-1) - x_(n-2)) / (f(x_(n-1)) - f(x_(n-2)))
    
    let x0 = 0; // first guess
    let x1 = 0; // second guess
    
    // Establish initial bounds/guesses based on what cell we are changing
    if (changeCellId === "F8") {
      x0 = excelModel.costToPlay;
      x1 = x0 + 10;
    } else if (changeCellId === "D11") {
      x0 = excelModel.items[0].value;
      x1 = x0 + 50;
    } else if (changeCellId === "D12") {
      x0 = excelModel.items[1].value;
      x1 = x0 + 50;
    } else if (changeCellId === "D13") {
      x0 = excelModel.items[2].value;
      x1 = x0 + 10;
    } else if (changeCellId === "E11") {
      x0 = excelModel.items[0].probability;
      x1 = x0 + 0.05;
    }

    // Helper to evaluate function f(x) = Net Expected Value - Target
    function evaluateModelDiff(val) {
      if (changeCellId === "F8") {
        excelModel.costToPlay = val;
      } else if (changeCellId === "D11") {
        excelModel.items[0].value = val;
      } else if (changeCellId === "D12") {
        excelModel.items[1].value = val;
      } else if (changeCellId === "D13") {
        excelModel.items[2].value = val;
      } else if (changeCellId === "E11") {
        // Legendary Skin Drop Rate is changing.
        // We clamp it to [0, 1 - E12] so that E13 (Common Emote) doesn't become negative.
        const maxLegendary = Math.max(0, 1.0 - excelModel.items[1].probability);
        const clampedVal = Math.max(0, Math.min(maxLegendary, val));
        excelModel.items[0].probability = clampedVal;
      }
      
      // Calculate EV and return diff
      recalculateModel();
      return excelModel.netExpectedValue - targetVal;
    }

    let f0 = evaluateModelDiff(x0);
    let f1 = evaluateModelDiff(x1);
    
    // Start interval loop so the user watches Excel "solving" step-by-step
    goalSeekSolverTimer = setInterval(() => {
      iterations++;
      
      // Safety divide-by-zero check
      if (Math.abs(f1 - f0) < 0.000001) {
        // Fallback simple step solver
        x1 = x1 + (targetVal - excelModel.netExpectedValue) * 2;
        f1 = evaluateModelDiff(x1);
      }
      
      // Secant step
      const xNext = x1 - f1 * (x1 - x0) / (f1 - f0);
      x0 = x1;
      f0 = f1;
      
      x1 = xNext;
      f1 = evaluateModelDiff(x1);
      
      // Update dialogue status
      gsStatusCurrentVal.textContent = excelModel.netExpectedValue.toFixed(4);
      gsStatusIter.textContent = iterations;
      syncModelToDOM();
      
      // Play a quick solver processing tick sound
      playSynthSound("tick");

      // Check convergence/termination criteria
      if (Math.abs(f1) <= tolerance || iterations >= maxIterations) {
        clearInterval(goalSeekSolverTimer);
        goalSeekRunning = false;
        
        // Finalize value to clean output
        if (changeCellId !== "E11") {
          // Round standard fields
          evaluateModelDiff(Math.round(x1 * 100) / 100);
        } else {
          // Round probability fields
          evaluateModelDiff(Math.round(x1 * 1000) / 1000);
        }
        
        // Sync one last time
        syncModelToDOM();
        recalculateModel();
        
        // Transition to success screen
        setTimeout(() => {
          gsSolvingView.classList.add("hidden");
          gsSuccessView.classList.remove("hidden");
          
          gsSuccessTarget.textContent = "F17";
          gsSuccessTargetVal.textContent = targetVal.toFixed(2);
          gsSuccessCurrentVal.textContent = excelModel.netExpectedValue.toFixed(2);
          
          playSynthSound("goal_seek_done");
          writeConsoleLog(`Excel Goal Seek solved successfully in ${iterations} iterations! F17 = ${excelModel.netExpectedValue.toFixed(2)}`);
        }, 300);
      }
      
    }, 120); // 120ms tick delay to give a cool animated retro calculation experience
  }

  // ==========================================================================
  // 9. INITIAL SETUP RUNS
  // ==========================================================================
  // Run on page load
  recalculateModel();
  drawCharts();
  
  // Clear modal on background overlay clicks
  gsModal.addEventListener("click", (e) => {
    if (e.target === gsModal) {
      if (goalSeekRunning) {
        cancelSolver();
      } else {
        closeGoalSeekModal();
      }
    }
  });

});
