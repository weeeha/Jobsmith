import { describe, expect, it } from "vitest";
import { columnFor } from "@/lib/packs/vocabulary";
import { defaultStages } from "@/lib/pipeline/rules";
import { productDesignPack } from "@/lib/packs/builtin";
import { extractPosting } from "@/lib/ai/extract-posting";
import { scoreFit, scorePrompt } from "@/lib/ai/score-fit";
import { createFakeDriver } from "@/lib/ai/fake";
import { scoreInput } from "../fixtures/pack-baseline/score-input";
import { productDesignVocab } from "../helpers/packs";

// Taken before the pack refactor. The snapshot file is never edited afterwards.
describe("product design baseline", () => {
  it("stage kinds, labels and column titles", () => {
    const vocab = productDesignVocab();
    expect(vocab.stages.map((k) => [k.kind, k.label, k.column])).toMatchSnapshot();
    expect(vocab.stages.map((k) => columnFor(vocab, k.kind))).toMatchSnapshot();
  });

  it("default stages", () => {
    expect(defaultStages(productDesignVocab())).toMatchSnapshot();
  });

  it("seniority list", () => {
    expect(productDesignPack().seniority).toMatchSnapshot();
  });

  it("EXTRACT_INSTRUCTIONS and the extraction prompt", async () => {
    const driver = createFakeDriver();
    await extractPosting(driver, "Company: Northwind Traders\nRole: Product Designer", "plain", { userId: "u" });
    const call = driver.calls[0];
    expect(call.instructions).toMatchSnapshot();
    expect(call.prompt).toMatchSnapshot();
  });

  it("SCORE_INSTRUCTIONS and scorePrompt on the fixture", async () => {
    const driver = createFakeDriver({
      score_fit: () => ({ score: 72, summary: "Fits.", pros: ["a"], cons: ["b"] }),
    });
    await scoreFit(driver, scoreInput, { userId: "u" });
    expect(driver.calls[0].instructions).toMatchSnapshot();
    expect(scorePrompt(scoreInput)).toMatchSnapshot();
  });
});
