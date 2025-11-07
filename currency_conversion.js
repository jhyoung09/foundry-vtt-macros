// D&D5e Currency Converter (v11+ friendly)
// Converts one denomination to another using copper as base.
// Modes:
// - Exact: converts and drops any remainder into copper
// - Strict: only converts if perfectly divisible (no remainder)
// Version 0.0 -- 2025 11 07

(async () => {
  // ---- Helpers ----
  const getActor = () => {
    const a = canvas?.tokens?.controlled?.[0]?.actor ?? game.user.character;
    if (!a)
      ui.notifications.error(
        "Select a token or assign a character to your user."
      );
    return a;
  };

  const getPurse = (actor) => {
    // dnd5e v10+ uses actor.system.currency; older used data.data.currency
    return (
      foundry.utils.getProperty(actor, "system.currency") ??
      foundry.utils.getProperty(actor, "data.data.currency")
    );
  };

  const setPath = (denom) => {
    // always write to system.currency.* (v10+)
    return `system.currency.${denom}`;
  };

  const RATES = { cp: 1, sp: 10, ep: 50, gp: 100, pp: 1000 }; // to copper
  const DENOMS = ["cp", "sp", "ep", "gp", "pp"];

  const actor = getActor();
  if (!actor) return;

  const purse = getPurse(actor);
  if (!purse)
    return ui.notifications.error(
      "This actor doesn’t appear to have a D&D5e currency pouch."
    );

  // ---- Dialog UI ----
  const content = `
  <form>
    <div class="form-group">
      <label>Amount</label>
      <input type="number" name="amount" value="1" min="1" step="1"/>
    </div>
    <div class="form-group">
      <label>From</label>
      <select name="from">
        ${DENOMS.map(
          (d) => `<option value="${d}">${d.toUpperCase()}</option>`
        ).join("")}
      </select>
    </div>
    <div class="form-group">
      <label>To</label>
      <select name="to">
        ${DENOMS.map(
          (d) => `<option value="${d}">${d.toUpperCase()}</option>`
        ).join("")}
      </select>
    </div>
    <div class="form-group">
      <label>Mode</label>
      <select name="mode">
        <option value="exact">Exact (remainder becomes CP)</option>
        <option value="strict">Strict (must be divisible)</option>
      </select>
    </div>
  </form>`;

  new Dialog({
    title: "Currency Converter",
    content,
    buttons: {
      convert: {
        label: "Convert",
        callback: async (html) => {
          const amount = Math.max(
            1,
            parseInt(html.find('[name="amount"]').val(), 10)
          );
          const from = html.find('[name="from"]').val();
          const to = html.find('[name="to"]').val();
          const mode = html.find('[name="mode"]').val();

          if (from === to)
            return ui.notifications.warn("Choose two different denominations.");

          const have = Number(purse[from] ?? 0);
          if (have < amount) {
            return ui.notifications.error(
              `Not enough ${from.toUpperCase()}. You have ${have}.`
            );
          }

          const totalCopper = amount * RATES[from];
          const targetUnits = Math.floor(totalCopper / RATES[to]);
          const remainder = totalCopper % RATES[to];

          if (mode === "strict" && remainder !== 0) {
            return ui.notifications.warn(
              `Strict mode: ${amount} ${from.toUpperCase()} (${totalCopper} cp) is not divisible into ${to.toUpperCase()} (rate ${
                RATES[to]
              } cp).`
            );
          }

          const updates = {};
          // deduct source
          updates[setPath(from)] = have - amount;
          // add target
          updates[setPath(to)] = Number(purse[to] ?? 0) + targetUnits;

          // handle remainder into CP in Exact mode
          if (mode === "exact" && remainder > 0) {
            updates[setPath("cp")] = Number(purse.cp ?? 0) + remainder;
          }

          await actor.update(updates);

          const msgParts = [];
          msgParts.push(
            `<b>${
              actor.name
            }</b> converts <b>${amount} ${from.toUpperCase()}</b> → <b>${targetUnits} ${to.toUpperCase()}</b>.`
          );
          if (mode === "exact" && remainder > 0) {
            msgParts.push(`Remainder: <b>${remainder} CP</b> added.`);
          }
          ChatMessage.create({
            user: game.user.id,
            speaker: ChatMessage.getSpeaker({ actor }),
            content: msgParts.join(" "),
          });
        },
      },
      cancel: { label: "Cancel" },
    },
    default: "convert",
    render: (html) => {
      // Tiny quality-of-life: set sensible default conversions (SP->CP)
      html.find('[name="from"]').val("sp");
      html.find('[name="to"]').val("cp");
    },
  }).render(true);
})();
