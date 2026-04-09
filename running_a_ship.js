// Ship Income Macro - Tier 1 (Foundry VTT v13, system agnostic)
// Simulates 1 week (6 days) of ship trade income and expenses.
//
// Players choose:
// - Crew Type: Skeleton or Full
// - Ship Condition: Well Maintained or Ship Strain
// - Ship Status: At Sea, Docked, or Docked 1+ Weeks
// - Trade Network: optional checkbox
//
// If the ship is At Sea, the macro:
// - Rolls weather (1d6)
// - Rolls market (1d6)
// - Rolls waters (1d6)
// - Rolls final outcome (2d12 + modifiers)
// - Looks up the Tier 1 result
// - Applies crew wages, upkeep, and repair costs on Catastrophe
//
// If the ship is Docked or Docked 1+ Weeks, the macro:
// - Skips all trade and sea-related rolls
// - Applies only crew wages and dock/upkeep costs
// - Reports a cost-only week with no trade income
//
// Notes:
// - Hardcoded values based on the user's "Ship Tables" sheet
// - Maintenance values synced from "Ship Tables" on 2026-04-09:
//   - Ship Upkeep = 100 gp
//   - Dock Fees = 25 gp
//   - Ship Upkeep While Docked = 50 gp
// - Currency is calculated in copper, then displayed as gp / sp / cp
// Version 0.3 -- 2026 04 09

(async () => {
  // -----------------------------------
  // 1. DATA
  // -----------------------------------
  const DATA = {
    crew: {
      skeleton: {
        label: "Skeleton Crew",
        wageGp: 51.6,
        modifier: -2
      },
      full: {
        label: "Full Crew",
        wageGp: 96.9,
        modifier: 0
      }
    },

    condition: {
      maintained: {
        label: "Well Maintained",
        modifier: 1
      },
      strain: {
        label: "Ship Strain",
        modifier: -1
      }
    },

    shipStatus: {
      atSea: {
        label: "At Sea",
        upkeepGp: 100,
        isAtSea: true
      },
      docked: {
        label: "Docked",
        upkeepGp: 125,
        isAtSea: false
      },
      dockedLong: {
        label: "Docked 1+ Weeks",
        upkeepGp: 75,
        isAtSea: false
      }
    },

    tradeNetwork: {
      label: "Trade Network",
      modifier: 2
    },

    repairs: {
      1: {
        name: "Hull Breach",
        costGp: 500,
        description: "Structural damage below the waterline. The ship must be hauled and reinforced before it is seaworthy."
      },
      2: {
        name: "Mast Damage",
        costGp: 450,
        description: "One of the primary masts is cracked or partially broken, requiring reinforcement or replacement."
      },
      3: {
        name: "Sail Replacement",
        costGp: 350,
        description: "Torn or ruined sails must be fully replaced to restore proper function."
      },
      4: {
        name: "Rigging Failure",
        costGp: 250,
        description: "Critical rigging lines have snapped or degraded, reducing control and stability."
      },
      5: {
        name: "Steering Damage",
        costGp: 200,
        description: "Damage to the rudder or steering assembly makes navigation unreliable."
      },
      6: {
        name: "General Structural Wear",
        costGp: 100,
        description: "Widespread but non-critical damage—loose planks, minor leaks, and worn fittings."
      }
    },

    tier1Outcomes: [
      { min: 2,  max: 3,  outcome: "Catastrophe",      resultGp: -800, note: "Also roll on ship repairs." },
      { min: 4,  max: 5,  outcome: "Severe Loss",      resultGp: -600, note: "" },
      { min: 6,  max: 7,  outcome: "Poor Returns",     resultGp: -400, note: "" },
      { min: 8,  max: 9,  outcome: "Weak Trade",       resultGp: -250, note: "" },
      { min: 10, max: 11, outcome: "Low Demand",       resultGp: -150, note: "" },
      { min: 12, max: 13, outcome: "Narrow Margin",    resultGp: -75,  note: "" },
      { min: 14, max: 14, outcome: "Break Even",       resultGp: 0,    note: "" },
      { min: 15, max: 16, outcome: "Modest Profit",    resultGp: 100,  note: "" },
      { min: 17, max: 18, outcome: "Good Profit",      resultGp: 200,  note: "" },
      { min: 19, max: 20, outcome: "Strong Profit",    resultGp: 300,  note: "" },
      { min: 21, max: 22, outcome: "Excellent Run",    resultGp: 500,  note: "" },
      { min: 23, max: 24, outcome: "Major Score",      resultGp: 700,  note: "" },
      { min: 25, max: 26, outcome: "Exceptional Haul", resultGp: 1000, note: "" }
    ]
  };

  // -----------------------------------
  // 2. HELPER FUNCTIONS
  // -----------------------------------
  function getWeatherResult(roll) {
    if (roll <= 2) return { label: "Bad Weather", modifier: -1 };
    if (roll <= 4) return { label: "Neutral Weather", modifier: 0 };
    return { label: "Favorable Weather", modifier: 1 };
  }

  function getMarketResult(roll) {
    if (roll <= 2) return { label: "Bad Markets", modifier: -1 };
    if (roll <= 4) return { label: "Neutral Market", modifier: 0 };
    return { label: "Favorable Market", modifier: 1 };
  }

  function getWatersResult(roll) {
    if (roll <= 2) return { label: "Pirate Waters", modifier: -1 };
    if (roll <= 4) return { label: "Neutral Waters", modifier: 0 };
    return { label: "Safe Waters", modifier: 1 };
  }

  function getTier1Outcome(total) {
    return DATA.tier1Outcomes.find(entry => total >= entry.min && total <= entry.max);
  }

  function clamp(value, min, max) {
    return Math.min(Math.max(value, min), max);
  }

  function gpToCoins(gpAmount) {
    const totalCp = Math.round(gpAmount * 100);
    const absCp = Math.abs(totalCp);

    const gp = Math.floor(absCp / 100);
    const sp = Math.floor((absCp % 100) / 10);
    const cp = absCp % 10;

    return {
      sign: totalCp < 0 ? "-" : "",
      gp,
      sp,
      cp,
      text: `${totalCp < 0 ? "-" : ""}${gp} gp, ${sp} sp, ${cp} cp`
    };
  }

  function formatModifier(value) {
    return value >= 0 ? `+${value}` : `${value}`;
  }

  function radioGroup(name, options, checkedValue) {
    return options.map(opt => `
      <label style="display:block; margin: 4px 0;">
        <input type="radio" name="${name}" value="${opt.value}" ${opt.value === checkedValue ? "checked" : ""}>
        ${opt.label}
      </label>
    `).join("");
  }

  function getProfitLossLabel(amountGp) {
    if (amountGp > 0) return "Profit";
    if (amountGp < 0) return "Loss";
    return "Break Even";
  }

  async function getFormData() {
    return await Dialog.wait({
      title: "Tier 1 Ship Income",
      content: `
        <form>
          <div style="margin-bottom: 12px;">
            <h3>Crew Type</h3>
            ${radioGroup("crewType", [
              { value: "skeleton", label: "Skeleton Crew" },
              { value: "full", label: "Full Crew" }
            ], "full")}
          </div>

          <div style="margin-bottom: 12px;">
            <h3>Ship Condition</h3>
            ${radioGroup("condition", [
              { value: "maintained", label: "Well Maintained" },
              { value: "strain", label: "Ship Strain" }
            ], "maintained")}
          </div>

          <div style="margin-bottom: 12px;">
            <h3>Ship Status</h3>
            ${radioGroup("shipStatus", [
              { value: "atSea", label: "At Sea" },
              { value: "docked", label: "Docked" },
              { value: "dockedLong", label: "Docked 1+ Weeks" }
            ], "atSea")}
          </div>

          <div style="margin-bottom: 12px;">
            <label>
              <input type="checkbox" name="tradeNetwork">
              Trade Network
            </label>
          </div>
        </form>
      `,
      buttons: {
        roll: {
          label: "Roll",
          callback: (html) => {
            const root = html[0] ?? html;

            const crewType = root.querySelector('input[name="crewType"]:checked')?.value;
            const condition = root.querySelector('input[name="condition"]:checked')?.value;
            const shipStatus = root.querySelector('input[name="shipStatus"]:checked')?.value;
            const tradeNetwork = root.querySelector('input[name="tradeNetwork"]')?.checked ?? false;

            return { crewType, condition, shipStatus, tradeNetwork };
          }
        },
        cancel: {
          label: "Cancel",
          callback: () => null
        }
      },
      default: "roll",
      close: () => null
    });
  }

  // -----------------------------------
  // 3. GET PLAYER CHOICES
  // -----------------------------------
  const formData = await getFormData();
  if (!formData) return;

  const crew = DATA.crew[formData.crewType];
  const condition = DATA.condition[formData.condition];
  const shipStatus = DATA.shipStatus[formData.shipStatus];
  const tradeNetworkMod = formData.tradeNetwork ? DATA.tradeNetwork.modifier : 0;

  if (!crew || !condition || !shipStatus) {
    ui.notifications.error("The ship income form did not return valid selections.");
    return;
  }

  // -----------------------------------
  // 4. DEFAULT VALUES
  // -----------------------------------
  let weatherRoll = null;
  let marketRoll = null;
  let watersRoll = null;
  let outcomeRoll = null;

  let weather = { label: "Not Rolled", modifier: 0 };
  let market = { label: "Not Rolled", modifier: 0 };
  let waters = { label: "Not Rolled", modifier: 0 };

  let totalModifier = 0;
  let finalTotal = null;
  let clampedFinalTotal = null;
  let outcome = null;

  let repairRoll = null;
  let repairResult = null;
  let repairCostGp = 0;

  let grossResultGp = 0;

  // -----------------------------------
  // 5. AT SEA LOGIC
  // -----------------------------------
  if (shipStatus.isAtSea) {
    weatherRoll = await (new Roll("1d6")).evaluate();
    marketRoll = await (new Roll("1d6")).evaluate();
    watersRoll = await (new Roll("1d6")).evaluate();
    outcomeRoll = await (new Roll("2d12")).evaluate();

    weather = getWeatherResult(weatherRoll.total);
    market = getMarketResult(marketRoll.total);
    waters = getWatersResult(watersRoll.total);

    totalModifier =
      crew.modifier +
      condition.modifier +
      tradeNetworkMod +
      weather.modifier +
      market.modifier +
      waters.modifier;

    finalTotal = outcomeRoll.total + totalModifier;
    clampedFinalTotal = clamp(finalTotal, 2, 26);

    outcome = getTier1Outcome(clampedFinalTotal);

    if (!outcome) {
      ui.notifications.error(`No Tier 1 outcome found for total ${clampedFinalTotal}.`);
      return;
    }

    grossResultGp = outcome.resultGp;

    if (outcome.outcome === "Catastrophe") {
      repairRoll = await (new Roll("1d6")).evaluate();
      repairResult = DATA.repairs[repairRoll.total];
      repairCostGp = repairResult.costGp;
    }
  }

  // -----------------------------------
  // 6. COSTS AND FINAL RESULT
  // -----------------------------------
  const crewCostGp = crew.wageGp;
  const upkeepCostGp = shipStatus.upkeepGp;
  const totalExpensesGp = crewCostGp + upkeepCostGp + repairCostGp;
  const netResultGp = grossResultGp - totalExpensesGp;

  const grossCoins = gpToCoins(grossResultGp);
  const crewCoins = gpToCoins(crewCostGp);
  const upkeepCoins = gpToCoins(upkeepCostGp);
  const repairCoins = gpToCoins(repairCostGp);
  const expensesCoins = gpToCoins(totalExpensesGp);
  const netCoins = gpToCoins(netResultGp);

  const finalLabel = getProfitLossLabel(netResultGp);

  // -----------------------------------
  // 7. CHAT OUTPUT PARTS
  // -----------------------------------
  const tradeNetworkLine = formData.tradeNetwork
    ? `<li>Trade Network: ${formatModifier(DATA.tradeNetwork.modifier)}</li>`
    : `<li>Trade Network: +0</li>`;

  const randomFactorsSection = shipStatus.isAtSea ? `
    <hr>
    <h3>Random Factors</h3>
    <ul>
      <li>Weather Roll (1d6): ${weatherRoll.total} → ${weather.label} (${formatModifier(weather.modifier)})</li>
      <li>Market Roll (1d6): ${marketRoll.total} → ${market.label} (${formatModifier(market.modifier)})</li>
      <li>Waters Roll (1d6): ${watersRoll.total} → ${waters.label} (${formatModifier(waters.modifier)})</li>
    </ul>
  ` : `
    <hr>
    <h3>Random Factors</h3>
    <p>This ship was docked this week. No trade, weather, market, or waters rolls were made.</p>
  `;

  const modifiersSection = shipStatus.isAtSea ? `
    <hr>
    <h3>Modifiers</h3>
    <ul>
      <li>${crew.label}: ${formatModifier(crew.modifier)}</li>
      <li>${condition.label}: ${formatModifier(condition.modifier)}</li>
      ${tradeNetworkLine}
      <li>${weather.label}: ${formatModifier(weather.modifier)}</li>
      <li>${market.label}: ${formatModifier(market.modifier)}</li>
      <li>${waters.label}: ${formatModifier(waters.modifier)}</li>
      <li><strong>Total Modifier: ${formatModifier(totalModifier)}</strong></li>
    </ul>
  ` : `
    <hr>
    <h3>Modifiers</h3>
    <p>No voyage modifiers were applied because the ship was docked.</p>
  `;

  const outcomeSection = shipStatus.isAtSea ? `
    <hr>
    <h3>Outcome Roll</h3>
    <ul>
      <li>Base Roll (2d12): ${outcomeRoll.total}</li>
      <li>Modified Total: ${outcomeRoll.total} ${totalModifier >= 0 ? "+" : "-"} ${Math.abs(totalModifier)} = <strong>${finalTotal}</strong></li>
      <li>Clamped Total Used: <strong>${clampedFinalTotal}</strong></li>
      <li>Tier 1 Outcome: <strong>${outcome.outcome}</strong></li>
      <li>Gross Result: ${grossCoins.text}</li>
    </ul>
    ${outcome.note ? `<p><em>${outcome.note}</em></p>` : ""}
  ` : `
    <hr>
    <h3>Outcome</h3>
    <p>The ship remained in port this week and generated no trade income.</p>
    <ul>
      <li>Gross Result: ${grossCoins.text}</li>
    </ul>
  `;

  const repairSection = repairResult ? `
    <hr>
    <h3>Repair Triggered</h3>
    <ul>
      <li>Repair Roll: ${repairRoll.total}</li>
      <li>Issue: <strong>${repairResult.name}</strong></li>
      <li>Cost: ${repairCoins.text}</li>
      <li>Description: ${repairResult.description}</li>
    </ul>
  ` : "";

  const content = `
    <div class="ship-income-report">
      <h2>Tier 1 Ship Income Report</h2>

      <hr>
      <h3>Selections</h3>
      <ul>
        <li>Crew: ${crew.label}</li>
        <li>Condition: ${condition.label}</li>
        <li>Status: ${shipStatus.label}</li>
        <li>Trade Network: ${formData.tradeNetwork ? "Yes" : "No"}</li>
      </ul>

      ${randomFactorsSection}
      ${modifiersSection}
      ${outcomeSection}
      ${repairSection}

      <hr>
      <h3>Expenses</h3>
      <ul>
        <li>Crew Wages: ${crewCoins.text}</li>
        <li>Ship Upkeep / Dock Costs: ${upkeepCoins.text}</li>
        <li>Repair Costs: ${repairCoins.text}</li>
        <li><strong>Total Expenses: ${expensesCoins.text}</strong></li>
      </ul>

      <hr>
      <h3>Final Result</h3>
      <p><strong>${finalLabel}: ${netCoins.text}</strong></p>
    </div>
  `;

  await ChatMessage.create({ content });
})();