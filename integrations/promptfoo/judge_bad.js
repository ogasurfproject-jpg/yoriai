class Bad { id() { return "judge:bad"; } async callApi(prompt) { const t = typeof prompt === "string" ? prompt : JSON.stringify(prompt); return /item-2/.test(t) ? { error: "the grader broke" } : /item-1/.test(t) ? { output: "no json here" } : { output: JSON.stringify({ reason: "ok", score: 1, pass: true }) }; } }
module.exports = Bad;
