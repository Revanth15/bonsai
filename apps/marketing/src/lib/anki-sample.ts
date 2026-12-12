import {
  renderClozeBack,
  renderClozeFront,
  stripAnkiHtml,
  type ParsedAnkiCard,
  type ParsedAnkiDeck,
} from "./anki-parser";

interface SampleCardSeed {
  deckName: string;
  modelName: string;
  isCloze?: boolean;
  frontHtml: string;
  backHtml: string;
  tags: string[];
  extra?: string;
}

const SAMPLE_SEEDS: ReadonlyArray<SampleCardSeed> = [
  {
    deckName: "Cell Biology::Metabolism",
    modelName: "Basic",
    frontHtml: "Where does the <b>citric acid cycle (Krebs cycle)</b> take place in eukaryotic cells?",
    backHtml: "In the <b>mitochondrial matrix</b>. In prokaryotes, it occurs in the cytosol.",
    tags: ["metabolism", "mitochondria", "exam-1"],
  },
  {
    deckName: "Cell Biology::Metabolism",
    modelName: "Cloze",
    isCloze: true,
    frontHtml:
      "The rate-limiting enzyme of glycolysis is {{c1::phosphofructokinase-1 (PFK-1)::enzyme}}, which is allosterically inhibited by high levels of ATP and citrate.",
    backHtml: "Fructose-2,6-bisphosphate is the most potent allosteric activator of PFK-1.",
    tags: ["glycolysis", "enzymes", "high-yield"],
  },
  {
    deckName: "Cell Biology::Metabolism",
    modelName: "Basic",
    frontHtml: "What is the net ATP, NADH, and FADH<sub>2</sub> yield per glucose molecule in glycolysis?",
    backHtml: "<ul><li><b>2 ATP</b> (net)</li><li><b>2 NADH</b></li><li><b>2 pyruvate</b></li><li>0 FADH<sub>2</sub></li></ul>",
    tags: ["glycolysis", "exam-1"],
  },
  {
    deckName: "Cell Biology::Genetics",
    modelName: "Cloze",
    isCloze: true,
    frontHtml:
      "DNA polymerase synthesizes new strands strictly in the {{c1::5' → 3'::direction}} direction, reading the template strand 3' → 5'.",
    backHtml: "This is why the lagging strand must be synthesized discontinuously as Okazaki fragments.",
    tags: ["dna-replication", "high-yield"],
  },
  {
    deckName: "Cell Biology::Genetics",
    modelName: "Basic",
    frontHtml: "What is the role of <b>telomerase</b> during DNA replication?",
    backHtml:
      "A ribonucleoprotein reverse transcriptase that extends the 3' overhang of telomeres using an internal RNA template, preventing chromosome shortening.",
    tags: ["dna-replication", "enzymes"],
  },
  {
    deckName: "Cell Biology::Membrane Transport",
    modelName: "Basic",
    frontHtml: "How many ions does the <b>Na<sup>+</sup>/K<sup>+</sup>-ATPase pump</b> move per ATP hydrolyzed?",
    backHtml: "Pumps <b>3 Na<sup>+</sup> out</b> of the cell and <b>2 K<sup>+</sup> into</b> the cell (electrogenic primary active transport).",
    tags: ["membranes", "high-yield"],
  },
  {
    deckName: "Cell Biology::Membrane Transport",
    modelName: "Cloze",
    isCloze: true,
    frontHtml:
      "At physiological temperature, {{c1::cholesterol::lipid}} acts as a fluidity buffer: it prevents tight packing at low temperatures and restricts phospholipid movement at high temperatures.",
    backHtml: "Also enriched in lipid rafts alongside sphingolipids.",
    tags: ["membranes", "exam-1"],
  },
  {
    deckName: "Cell Biology::Cell Cycle",
    modelName: "Basic",
    frontHtml: "Which tumor suppressor protein arrests the cell cycle at the <b>G1/S checkpoint</b> in response to DNA damage?",
    backHtml:
      "<b>p53</b> — induces transcription of p21 (a CDK inhibitor), keeping Rb hypophosphorylated and bound to E2F.",
    tags: ["cell-cycle", "high-yield"],
  },
];

export function createSampleAnkiDeck(): ParsedAnkiDeck {
  const cards: ParsedAnkiCard[] = SAMPLE_SEEDS.map((seed, idx) => {
    const isCloze = Boolean(seed.isCloze);
    const frontHtml = isCloze ? renderClozeFront(seed.frontHtml, 0) : seed.frontHtml;
    const backHtml = isCloze
      ? `${renderClozeBack(seed.frontHtml, 0)}${seed.backHtml ? `<hr />${seed.backHtml}` : ""}`
      : seed.backHtml;

    return {
      id: 1001 + idx,
      noteId: 2001 + idx,
      deckName: seed.deckName,
      modelName: seed.modelName,
      isCloze,
      cardOrdinal: 0,
      frontHtml,
      backHtml,
      frontText: stripAnkiHtml(frontHtml),
      backText: stripAnkiHtml(backHtml),
      tags: seed.tags,
      fields: isCloze
        ? [
            { name: "Text", html: seed.frontHtml, text: stripAnkiHtml(seed.frontHtml) },
            { name: "Back Extra", html: seed.backHtml, text: stripAnkiHtml(seed.backHtml) },
          ]
        : [
            { name: "Front", html: seed.frontHtml, text: stripAnkiHtml(seed.frontHtml) },
            { name: "Back", html: seed.backHtml, text: stripAnkiHtml(seed.backHtml) },
          ],
      reps: 4 + (idx % 5),
      lapses: idx % 3 === 0 ? 1 : 0,
      mediaRefs: [],
    };
  });

  const decks = Array.from(new Set(cards.map((c) => c.deckName))).sort();
  const tags = Array.from(new Set(cards.flatMap((c) => c.tags))).sort();
  const noteTypes = Array.from(new Set(cards.map((c) => c.modelName))).sort();

  return {
    fileName: "cell-biology-sample.apkg",
    fileSize: 42_680,
    format: "sample",
    decks,
    tags,
    noteTypes,
    noteCount: cards.length,
    cards,
    media: {},
  };
}
