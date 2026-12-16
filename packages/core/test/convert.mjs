import test from "node:test";
import assert from "node:assert/strict";
import { convert, inspect, targets, handleRequest } from "../dist/index.js";
import sample from "../../../apps/web/public/agents/sample.json" with { type: "json" };
for (const target of targets)
  test(target, async () => {
    const result = await convert(
      { nodes: { "1:1": { document: sample } } },
      { target },
    );
    assert.match(result.code, /Available/);
    assert.deepEqual(result.tokens.spacing, [8]);
    assert.equal(result.layers.length, 3);
    assert.deepEqual(result, await convert([sample], { target }));
  });
test("mixed styles and hidden nodes", async () => {
  const design = structuredClone(sample);
  design.children[0].visible = false;
  Object.assign(design.children[1], {
    characterStyleOverrides: [1, 1],
    styleOverrideTable: { 1: { fontWeight: 700 } },
  });
  const result = await convert(design);
  assert.equal(result.layers.length, 2);
  assert.match(result.code, /font-bold/);
  assert.match(result.code, /ailable/);
});
test("limits and invalid input", async () => {
  assert.throws(() => inspect(Array(4001).fill(sample.children[0])), /4,000/);
  assert.throws(() => inspect({ nodes: { missing: null } }));
  await assert.rejects(convert(sample, { target: "invalid" }));
});
test("HTTP contract", async () => {
  const post = (body) =>
    handleRequest(
      new Request("http://localhost/api/v1/convert", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body,
      }),
    );
  assert.equal((await post("{")).status, 400);
  assert.equal((await post("x".repeat(2100000))).status, 413);
  assert.deepEqual(
    await (await post(JSON.stringify({ nodes: sample }))).json(),
    JSON.parse(JSON.stringify(await convert(sample))),
  );
});
test("REST grid templates preserve fixed and flexible columns", async () => {
  const { code } = await convert(
    {
      ...sample,
      layoutMode: "GRID",
      gridColumnsSizing: "12px minmax(0, 1fr)",
      gridRowsSizing: "auto",
    },
    { target: "html" },
  );
  assert.match(code, /grid-template-columns:\s*12px minmax\(0,1fr\)/);
});

test("counts repeated instances without conflating component IDs", () => {
  const items = ["a", "a", "b"].map((componentId, i) => ({
    ...sample.children[0],
    type: "INSTANCE",
    id: String(i),
    componentId,
    children: [],
  }));
  assert.deepEqual(
    inspect(items).components.map((c) => c.instanceCount),
    [2, 1],
  );
});
