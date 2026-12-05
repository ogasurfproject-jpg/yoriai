// A judge for the test: answers {pass, score, reason} as llm-rubric expects, from a fixed table, without any model.
class Judge {
  constructor(options) { this.name = (options && options.config && options.config.name) || "judge"; this.flip = (options && options.config && options.config.flip) || []; }
  id() { return "judge:" + this.name; }
  async callApi(prompt) {
    const text = typeof prompt === "string" ? prompt : JSON.stringify(prompt);
    const m = text.match(/item-(\d+)/);
    const k = m ? Number(m[1]) : 0;
    let pass = k % 3 !== 0;               // the shared view: items 0, 3, 6 fail
    if (this.flip.includes(k)) pass = !pass;
    return { output: JSON.stringify({ reason: `${this.name} on item ${k}`, score: pass ? 1 : 0, pass }) };
  }
}
module.exports = Judge;
